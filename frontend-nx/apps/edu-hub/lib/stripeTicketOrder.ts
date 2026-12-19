import { GraphQLClient, gql } from 'graphql-request';
import type Stripe from 'stripe';

import { generateInvoiceNumber, resolveStripeInvoice } from './stripeInvoice';

/**
 * The Stripe webhook's part for Ticket Orders (ADR 0010, issue #2334). buyTicket puts the Order id
 * into the checkout's metadata; these handlers move the Order and its enrollments along:
 *
 * Every status write names the status it leaves, so a late or repeated event never undoes a later
 * one.
 *
 * - completed: the Order is COMPLETED, its enrollments CONFIRMED, and one invoice is written for
 *   the Order. A direct debit gets its place now and its invoice ISSUED until the money arrives
 *   (async_payment_succeeded -> PAID), as for registrations without a Ticket.
 * - expired: an OPEN Order is EXPIRED, which releases its places. The enrollment stays APPLIED,
 *   so the buyer can buy again and no cancellation mail goes out.
 * - async_payment_failed: the debit bounced; the Order FAILED, its enrollments ABORTED and its
 *   invoice CANCELLED, as for registrations without a Ticket.
 *
 * Every handler can run twice for one event: Stripe retries deliveries.
 */

const GET_TICKET_ORDER_FOR_WEBHOOK = gql`
  query GetTicketOrderForWebhook($orderId: Int!, $sessionId: String!) {
    Order_by_pk(id: $orderId) {
      id
      status
      userId
      Course {
        Program {
          organizationId
          Organization {
            invoiceNumberPrefix
          }
        }
      }
      CourseEnrollments {
        id
        userId
        status
      }
    }
    Invoice(where: { stripeCheckoutSessionId: { _eq: $sessionId } }, limit: 1) {
      id
    }
  }
`;

type TicketOrderForWebhook = {
  Order_by_pk: {
    id: number;
    status: string;
    userId: string;
    Course: {
      Program: { organizationId: number | null; Organization: { invoiceNumberPrefix: string | null } | null } | null;
    } | null;
    CourseEnrollments: Array<{ id: number; userId: string; status: string }>;
  } | null;
  Invoice: Array<{ id: number }>;
};

const COMPLETE_TICKET_ORDER = gql`
  mutation CompleteTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _in: [OPEN, EXPIRED] } }, _set: { status: COMPLETED }) {
      affected_rows
    }
    update_CourseEnrollment(where: { orderId: { _eq: $orderId }, status: { _eq: APPLIED } }, _set: { status: CONFIRMED }) {
      affected_rows
    }
  }
`;

const INSERT_TICKET_ORDER_INVOICE = gql`
  mutation InsertTicketOrderInvoice(
    $orderId: Int!
    $organizationId: Int!
    $userId: uuid!
    $courseEnrollmentId: Int
    $invoiceNumber: String!
    $status: InvoiceStatus_enum!
    $netTotal: Int!
    $vatTotal: Int!
    $grossTotal: Int!
    $currency: String!
    $stripeCheckoutSessionId: String!
    $stripePaymentIntentId: String
    $stripeInvoiceId: String
    $stripeInvoiceNumber: String
    $stripeHostedInvoiceUrl: String
    $stripeInvoicePdfUrl: String
  ) {
    insert_Invoice_one(
      object: {
        orderId: $orderId
        organizationId: $organizationId
        userId: $userId
        courseEnrollmentId: $courseEnrollmentId
        invoiceNumber: $invoiceNumber
        status: $status
        netTotal: $netTotal
        vatTotal: $vatTotal
        grossTotal: $grossTotal
        currency: $currency
        stripeCheckoutSessionId: $stripeCheckoutSessionId
        stripePaymentIntentId: $stripePaymentIntentId
        stripeInvoiceId: $stripeInvoiceId
        stripeInvoiceNumber: $stripeInvoiceNumber
        stripeHostedInvoiceUrl: $stripeHostedInvoiceUrl
        stripeInvoicePdfUrl: $stripeInvoicePdfUrl
      }
    ) {
      id
    }
  }
`;

const EXPIRE_TICKET_ORDER = gql`
  mutation ExpireTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: OPEN } }, _set: { status: EXPIRED }) {
      affected_rows
    }
  }
`;

const SET_TICKET_ORDER_INVOICE_STATUS = gql`
  mutation SetTicketOrderInvoiceStatus($sessionId: String!, $status: InvoiceStatus_enum!) {
    update_Invoice(where: { stripeCheckoutSessionId: { _eq: $sessionId } }, _set: { status: $status }) {
      affected_rows
    }
  }
`;

const FAIL_TICKET_ORDER = gql`
  mutation FailTicketOrder($orderId: Int!, $sessionId: String!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: COMPLETED } }, _set: { status: FAILED }) {
      affected_rows
    }
    update_CourseEnrollment(where: { orderId: { _eq: $orderId }, status: { _eq: CONFIRMED } }, _set: { status: ABORTED }) {
      affected_rows
    }
    update_Invoice(where: { stripeCheckoutSessionId: { _eq: $sessionId } }, _set: { status: CANCELLED }) {
      affected_rows
    }
  }
`;

/** The Order id buyTicket put into a checkout's metadata, or null when there is none. */
export function parseOrderId(value: string | undefined | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const paymentIntentIdOf = (session: Stripe.Checkout.Session): string | null =>
  typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;

/**
 * A completed checkout. `session` must be re-read from the API with `amount_total` checked
 * (refreshSession, requireAmountTotal in the webhook), as for every recorded amount.
 */
export async function handleTicketOrderCompleted(
  client: GraphQLClient,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  const { Order_by_pk: order, Invoice: existingInvoices } = await client.request<TicketOrderForWebhook>(
    GET_TICKET_ORDER_FOR_WEBHOOK,
    { orderId, sessionId: session.id }
  );
  if (!order) throw new Error(`Order ${orderId} of checkout ${session.id} not found`);
  const organizationId = order.Course?.Program?.organizationId;
  if (organizationId == null) throw new Error(`Order ${orderId} has no organization (Program.organizationId is null)`);
  // buyTicket released this Order (its places may be sold again) but its checkout was paid all
  // the same. Confirming it could overbook, so it is left to a person to sort out with a refund.
  if (order.status === 'FAILED') {
    console.error('A released Ticket Order was paid; refund or confirm it by hand', { orderId, sessionId: session.id });
    return;
  }

  await client.request(COMPLETE_TICKET_ORDER, { orderId });
  if (existingInvoices.length > 0) return;

  // Course prices are gross (inclusive tax rates): amount_total is the gross total,
  // total_details.amount_tax the VAT it contains.
  const grossTotal = session.amount_total ?? 0;
  const vatTotal = session.total_details?.amount_tax ?? 0;
  const stripeInvoice = await resolveStripeInvoice(stripe, session.invoice as string | Stripe.Invoice | null);
  const buyerEnrollment = order.CourseEnrollments.find((e) => e.userId === order.userId) ?? null;
  const prefix = order.Course?.Program?.Organization?.invoiceNumberPrefix ?? 'EDU';

  await client.request(INSERT_TICKET_ORDER_INVOICE, {
    orderId,
    organizationId,
    userId: order.userId,
    courseEnrollmentId: buyerEnrollment?.id ?? null,
    invoiceNumber: generateInvoiceNumber(prefix, session.id, paymentIntentIdOf(session)),
    // A direct debit settles later: ISSUED until async_payment_succeeded.
    status: session.payment_status === 'paid' ? 'PAID' : 'ISSUED',
    netTotal: grossTotal - vatTotal,
    vatTotal,
    grossTotal,
    currency: (session.currency || 'eur').toUpperCase(),
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: paymentIntentIdOf(session),
    stripeInvoiceId: stripeInvoice.id,
    stripeInvoiceNumber: stripeInvoice.number,
    stripeHostedInvoiceUrl: stripeInvoice.hostedUrl,
    stripeInvoicePdfUrl: stripeInvoice.pdfUrl,
  });
}

/** A direct debit of an Order was collected. */
export async function handleTicketOrderAsyncPaymentSucceeded(
  client: GraphQLClient,
  session: Stripe.Checkout.Session
): Promise<void> {
  await client.request(SET_TICKET_ORDER_INVOICE_STATUS, { sessionId: session.id, status: 'PAID' });
}

/** A direct debit of an Order bounced after its place was granted. */
export async function handleTicketOrderAsyncPaymentFailed(
  client: GraphQLClient,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  await client.request(FAIL_TICKET_ORDER, { orderId, sessionId: session.id });
}

/** An Order's checkout expired unpaid: its places go back. */
export async function handleTicketOrderExpired(client: GraphQLClient, orderId: number): Promise<void> {
  await client.request(EXPIRE_TICKET_ORDER, { orderId });
}
