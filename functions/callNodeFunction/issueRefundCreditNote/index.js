import Stripe from 'stripe';
import { gql } from 'graphql-request';

import { issueCreditNote } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import { mailOrganizersAboutRefund } from '../sendRefundFailedEmail/index.js';
import * as config from '../lib/config.js';

/**
 * Event trigger refund_succeeded_credit_note on Refund (UPDATE of status), issue #2338.
 *
 * A Ticket refund is SUCCEEDED - Stripe answered so when cancelEnrollments made it, or reported it
 * later through refund.updated: its credit note is issued on the Order's Stripe invoice and mailed
 * to the buyer (lib/ticketRefunds.js). Not before, so a refund that fails never leaves a credit
 * note behind. A released Order's refund (no Ticket) has no invoice to credit.
 *
 * A credit note that could not be issued is `retryable`: Hasura delivers the event again every
 * hour for a day (retry_conf). Safe to repeat, as a note made before is found by its metadata and
 * mailed once. When the last delivery fails too, the organizers get CREDIT_NOTE_FAILED_ORGANIZER.
 */

// Everything from the refund's own Order: the person may have applied again since, and then the
// enrollment holds another one.
const GET_REFUND_TICKET = gql`
  query GetRefundTicket($refundId: Int!) {
    Refund_by_pk(id: $refundId) {
      id
      amount
      status
      stripeRefundId
      stripeCreditNoteId
      ticketParts
      CourseEnrollment {
        id
        User {
          firstName
          lastName
        }
      }
      Order {
        id
        # The buyer, who gets the credit note.
        User {
          id
          firstName
          lastName
          email
          status
        }
        Course {
          id
          title
        }
        Invoices(order_by: { created_at: desc }, limit: 1) {
          id
          stripeInvoiceId
        }
      }
    }
  }
`;

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function issueRefundCreditNote(req, logger, { client: providedClient, stripe } = {}) {
  const result = await tryToIssue(req, logger, { client: providedClient, stripe });
  const { current_retry: retry = 0, max_retries: maxRetries = 0 } = req.body?.delivery_info ?? {};
  if (!result.retryable || retry < maxRetries) return result;

  const refundId = req.body.event.data.new.id;
  try {
    const client = providedClient ?? createHasuraClient();
    await mailOrganizersAboutRefund({ client, logger, refundId, templateType: 'CREDIT_NOTE_FAILED_ORGANIZER' });
  } catch (error) {
    logger.error(`Could not mail the organizers about a missing credit note: ${error.message}`, { refundId });
  }
  return result;
}

async function tryToIssue(req, logger, { client: providedClient, stripe: providedStripe }) {
  const { op, data } = req.body?.event ?? {};
  const succeededNow = op === 'UPDATE' && data?.new?.status === 'SUCCEEDED' && data?.old?.status !== 'SUCCEEDED';
  if (!succeededNow || data.new.courseEnrollmentId == null) {
    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Not a Ticket refund that just succeeded' };
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const { Refund_by_pk: refund } = await client.request(GET_REFUND_TICKET, { refundId: data.new.id });
    if (!refund?.Order) return { success: false, messageKey: 'REFUND_NOT_FOUND', error: `Refund ${data.new.id} not found` };

    const awaiting = refund.CourseEnrollment && refund.status === 'SUCCEEDED' && refund.stripeRefundId && !refund.stripeCreditNoteId;
    if (!awaiting) {
      return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The refund has its credit note already' };
    }

    let stripe = providedStripe ?? null;
    if (!stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return { success: false, retryable: true, messageKey: 'STRIPE_NOT_CONFIGURED', error: 'Stripe secret key not configured' };
      stripe = new Stripe(stripeSecretKey, { timeout: 20000 });
    }

    const enrollment = { ...refund.CourseEnrollment, Order: refund.Order };
    const issued = await issueCreditNote({ client, stripe, logger, enrollment, refund });
    return issued
      ? { success: true, messageKey: 'CREDIT_NOTE_ISSUED' }
      : { success: false, retryable: true, messageKey: 'CREDIT_NOTE_FAILED', error: 'The credit note could not be issued; see the log' };
  } catch (error) {
    logger.error(`Could not issue the credit note of a refund: ${error.message}`, { refundId: data.new.id });
    return { success: false, retryable: true, messageKey: 'CREDIT_NOTE_FAILED', error: error.message };
  }
}
