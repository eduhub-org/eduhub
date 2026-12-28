import type { NextApiRequest, NextApiResponse } from 'next';
import { GraphQLClient } from 'graphql-request';
import Stripe from 'stripe';
import getRawBody from 'raw-body';

import {
  handleJobPostingCheckoutCompleted,
  handleJobPostingAsyncPaymentSucceeded,
  handleJobPostingAsyncPaymentFailed,
  handleJobPostingCheckoutExpired,
  parseJobPostingId,
  handleJobPostingInvoiceFinalized,
  handleJobPostingInvoiceStatusEvent,
} from '../../../lib/stripeJobPosting';
import {
  handleTicketOrderAsyncPaymentFailed,
  handleTicketOrderAsyncPaymentSucceeded,
  handleTicketOrderCompleted,
  handleTicketOrderExpired,
  handleRefundUpdated,
  parseOrderId,
  refundReleasedTicketOrder,
} from '../../../lib/stripeTicketOrder';

// Disable body parsing - we need raw body for signature verification
export const config = {
  api: {
    bodyParser: false,
  },
};

/**
 * Re-reads a Checkout Session from the API before its amounts are recorded.
 *
 * The delivered payload is shaped by the API version pinned to the webhook
 * endpoint, which is fixed when the endpoint is created and can sit years
 * away from the version this SDK is built against. Outgoing SDK calls always
 * use the SDK's own version, so reading the amounts off a fresh response
 * keeps the invoice figures independent of how the endpoint is configured.
 *
 * This matters because the fallbacks below are silent: on a payload without
 * `amount_total` the invoice would be stored as 0,00 € with no error anywhere.
 *
 * Falls back to the delivered payload if the read fails — a Stripe outage
 * must not turn a completed payment into a failed webhook, and the payload is
 * still the authoritative record of what Stripe sent.
 */
export const refreshSession = async (
  stripe: Stripe,
  session: Stripe.Checkout.Session
): Promise<Stripe.Checkout.Session> => {
  try {
    return await stripe.checkout.sessions.retrieve(session.id);
  } catch (err) {
    console.warn(
      `Could not re-read Checkout Session ${session.id}; falling back to the delivered payload:`,
      err
    );
    return session;
  }
};

/**
 * Returns a Checkout Session's gross total, refusing to proceed without one.
 *
 * A completed payment-mode session always carries `amount_total`, so an absent
 * value means the data cannot be trusted — typically a failed re-read landing
 * on a payload whose API version does not expose the field. The invoice paths
 * downstream fall back to `?? 0`, which would record 0,00 € for money that
 * actually moved. Throwing instead surfaces as a 500 and makes Stripe retry
 * the delivery, so the payment is reconciled rather than silently mis-booked.
 *
 * Checked with `== null` rather than a falsy test: a genuine 0 — a fully
 * discounted session — is a valid amount and must still be recorded.
 */
export const requireAmountTotal = (session: Stripe.Checkout.Session): number => {
  if (session.amount_total == null) {
    throw new Error(
      `Checkout Session ${session.id} has no amount_total; refusing to record a zero-value invoice`
    );
  }
  return session.amount_total;
};

const handleStripeWebhook = async (
  req: NextApiRequest,
  res: NextApiResponse
) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecretKey || !webhookSecret) {
    console.error('Stripe configuration missing');
    return res.status(500).json({ error: 'Stripe not configured' });
  }

  const hasuraAdminSecret = process.env.HASURA_ADMIN_SECRET;
  if (!hasuraAdminSecret || hasuraAdminSecret.trim() === '') {
    console.error('HASURA_ADMIN_SECRET is missing or empty');
    return res.status(500).json({ error: 'Hasura configuration missing' });
  }

  const stripe = new Stripe(stripeSecretKey);
  const sig = req.headers['stripe-signature'];

  if (!sig) {
    return res.status(400).json({ error: 'Missing Stripe signature' });
  }

  let event: Stripe.Event;

  try {
    // getRawBody with an encoding returns the raw payload as a string, which
    // constructEvent accepts directly (WebhookPayload = string | Uint8Array).
    // The previous Buffer.from() round-trip re-encoded it for no benefit and
    // no longer typechecks, since Buffer is not assignable to Uint8Array under
    // current @types/node.
    const rawBody = await getRawBody(req as any, {
      limit: '10mb',
      encoding: 'utf8',
    });
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  const client = new GraphQLClient(
    process.env.GRAPHQL_URI || 'http://hasura:8080/v1/graphql',
    {
      headers: {
        'x-hasura-admin-secret': hasuraAdminSecret,
      },
    }
  );

  /**
   * A direct debit has been collected: Stripe raises the Checkout invoice now
   * rather than at checkout, so link it to our row and, for a job posting,
   * send its PDF. invoice.finalized does the same and covers the case where
   * the document does not exist yet at this point; both are idempotent.
   */
  const recordCollectedInvoice = async (session: Stripe.Checkout.Session) => {
    const fresh = await refreshSession(stripe, session);
    if (!fresh.invoice) return;
    try {
      const invoiceDoc =
        typeof fresh.invoice === 'string'
          ? await stripe.invoices.retrieve(fresh.invoice)
          : fresh.invoice;
      if (invoiceDoc.status !== 'draft') {
        await handleJobPostingInvoiceFinalized(client, invoiceDoc);
      }
    } catch (err) {
      // invoice.finalized remains the path for the document; the payment
      // itself is already recorded.
      console.warn('Could not record the invoice of a collected direct debit', {
        sessionId: session.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        // The handlers below record monetary amounts, so read them from a
        // fresh response rather than the endpoint-versioned payload.
        const session = await refreshSession(
          stripe,
          event.data.object as Stripe.Checkout.Session
        );
        requireAmountTotal(session);
        // StuJo job posting checkout (metadata set by publishJobPosting)
        const jobPostingId = parseJobPostingId(session.metadata?.jobPostingId);
        if (jobPostingId !== null) {
          await handleJobPostingCheckoutCompleted(client, stripe, session, jobPostingId);
          return res.status(200).json({ received: true });
        }

        // Ticket Order checkout (metadata set by buyTicket)
        const orderId = parseOrderId(session.metadata?.orderId);
        if (orderId !== null) {
          await handleTicketOrderCompleted(client, stripe, session, orderId);
          return res.status(200).json({ received: true });
        }

        console.error('Checkout Session of neither a job posting nor a Ticket Order', { sessionId: session.id });
        return res.status(400).json({ error: 'Unknown checkout' });
      }

      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (parseJobPostingId(session.metadata?.jobPostingId) !== null) {
          await handleJobPostingAsyncPaymentSucceeded(client, session);
          await recordCollectedInvoice(session);
          return res.status(200).json({ received: true });
        }
        const paidOrderId = parseOrderId(session.metadata?.orderId);
        if (paidOrderId !== null) {
          await handleTicketOrderAsyncPaymentSucceeded(client, session, paidOrderId);
          await refundReleasedTicketOrder(client, stripe, session, paidOrderId);
          await recordCollectedInvoice(session);
          return res.status(200).json({ received: true });
        }
        return res.status(200).json({ received: true });
      }

      case 'checkout.session.async_payment_failed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const failedJobPostingId = parseJobPostingId(session.metadata?.jobPostingId);
        if (failedJobPostingId !== null) {
          await handleJobPostingAsyncPaymentFailed(client, session, failedJobPostingId);
          return res.status(200).json({ received: true });
        }
        const failedOrderId = parseOrderId(session.metadata?.orderId);
        if (failedOrderId !== null) {
          await handleTicketOrderAsyncPaymentFailed(client, session, failedOrderId);
          return res.status(200).json({ received: true });
        }
        return res.status(200).json({ received: true });
      }

      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;

        // StuJo job posting: abandoned checkout goes back to DRAFT
        const expiredJobPostingId = parseJobPostingId(session.metadata?.jobPostingId);
        if (expiredJobPostingId !== null) {
          await handleJobPostingCheckoutExpired(client, expiredJobPostingId);
          return res.status(200).json({ received: true });
        }

        // Ticket Order: an unpaid checkout releases its places
        const expiredOrderId = parseOrderId(session.metadata?.orderId);
        if (expiredOrderId !== null) {
          await handleTicketOrderExpired(client, expiredOrderId);
          return res.status(200).json({ received: true });
        }

        return res.status(200).json({ received: true });
      }

      // Stripe finalizes invoice_creation invoices asynchronously, so this is
      // where the document number and the PDF first exist. For job postings it
      // is also what releases the confirmation mail, which carries the PDF.
      //
      // NOTE: this event must be enabled on the endpoint in the Stripe
      // Dashboard (sandbox and live) -- see docs/STRIPE_INTEGRATION.md. Without
      // it the mail falls through to the sendPendingJobPostingMails sweep.
      case 'invoice.finalized': {
        await handleJobPostingInvoiceFinalized(client, event.data.object as Stripe.Invoice);
        return res.status(200).json({ received: true });
      }

      // "Kauf auf Rechnung": Stripe reconciles the bank transfer to the
      // customer's virtual IBAN and reports the result here. Only acts on
      // invoices publishJobPosting issued with metadata.paymentMethod INVOICE.
      //
      // NOTE: these events must be enabled on the endpoint in the Stripe
      // Dashboard (sandbox and live) -- see docs/STRIPE_INTEGRATION.md.
      case 'invoice.paid':
      case 'invoice.overdue':
      case 'invoice.voided': {
        await handleJobPostingInvoiceStatusEvent(
          client,
          event.type,
          event.data.object as Stripe.Invoice
        );
        return res.status(200).json({ received: true });
      }

      // A Ticket refund finished or failed (issue #2338). A refund that fails
      // after it succeeded is reported by refund.failed only. NOTE: both events
      // must be enabled on the endpoint in the Stripe Dashboard (sandbox and
      // live) -- see docs/STRIPE_INTEGRATION.md.
      case 'refund.updated':
      case 'refund.failed': {
        await handleRefundUpdated(client, event.data.object as Stripe.Refund);
        return res.status(200).json({ received: true });
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
        return res.status(200).json({ received: true });
    }
  } catch (error: any) {
    console.error('Error processing webhook:', error);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
};

export default handleStripeWebhook;
