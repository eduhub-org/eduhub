import Stripe from 'stripe';
import { gql } from 'graphql-request';

import { GET_ENROLLMENTS_FOR_REFUND, issueCreditNote, refundAwaitingCreditNote } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * Event trigger refund_succeeded_credit_note on Refund (UPDATE of status), issue #2338.
 *
 * A Ticket refund is SUCCEEDED - Stripe answered so when cancelEnrollments made it, or reported it
 * later through refund.updated: its credit note is issued on the Order's Stripe invoice and mailed
 * to the buyer (lib/ticketRefunds.js). Not before, so a refund that fails never leaves a credit
 * note behind. A released Order's refund (no Ticket) has no invoice to credit.
 */

const GET_REFUND_TICKET = gql`
  query GetRefundTicket($refundId: Int!) {
    Refund_by_pk(id: $refundId) {
      id
      courseEnrollmentId
      Order {
        courseId
      }
    }
  }
`;

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function issueRefundCreditNote(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const { op, data } = req.body?.event ?? {};
  const succeededNow = op === 'UPDATE' && data?.new?.status === 'SUCCEEDED' && data?.old?.status !== 'SUCCEEDED';
  if (!succeededNow || data.new.courseEnrollmentId == null) {
    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Not a Ticket refund that just succeeded' };
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const { Refund_by_pk: refund } = await client.request(GET_REFUND_TICKET, { refundId: data.new.id });
    if (!refund?.Order) return { success: false, messageKey: 'REFUND_NOT_FOUND', error: `Refund ${data.new.id} not found` };

    const { CourseEnrollment: [enrollment] = [] } = await client.request(GET_ENROLLMENTS_FOR_REFUND, {
      courseId: refund.Order.courseId,
      enrollmentIds: [refund.courseEnrollmentId],
    });
    const awaiting = enrollment ? refundAwaitingCreditNote(enrollment) : null;
    if (!awaiting || awaiting.id !== refund.id) {
      return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The refund has its credit note already' };
    }

    let stripe = providedStripe ?? null;
    if (!stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return { success: false, messageKey: 'STRIPE_NOT_CONFIGURED', error: 'Stripe secret key not configured' };
      stripe = new Stripe(stripeSecretKey, { timeout: 20000 });
    }

    const issued = await issueCreditNote({ client, stripe, logger, enrollment, refund: awaiting });
    return issued
      ? { success: true, messageKey: 'CREDIT_NOTE_ISSUED' }
      : { success: false, messageKey: 'CREDIT_NOTE_FAILED', error: 'The credit note could not be issued; see the log' };
  } catch (error) {
    logger.error(`Could not issue the credit note of a refund: ${error.message}`, { refundId: data.new.id });
    return { success: false, messageKey: 'CREDIT_NOTE_FAILED', error: error.message };
  }
}
