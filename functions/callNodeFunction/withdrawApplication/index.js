import Stripe from 'stripe';
import { gql } from 'graphql-request';

import {
  DECLINE_FROM,
  GET_ENROLLMENTS_FOR_REFUND,
  callerOf,
  endEnrollments,
  isOwedLater,
  isUndecidedApplication,
  refundPlanOf,
  refundTickets,
  refuse,
} from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * An applicant withdraws their own application with payment (issue #2366). Until the organizers
 * accept someone there is no contract (AGB § 3), so the full amount goes back, through the same code
 * as a decline (lib/ticketRefunds.js): at once, or, while a direct debit is still being collected,
 * once the money arrives. They can apply again while applications are open.
 *
 * Only an undecided application ends here. The write names the statuses it may leave, so when an
 * organizer accepts at the same moment, one of the two finds nothing to change: whoever was accepted
 * is not refunded, and whoever withdrew is not confirmed.
 *
 * The action queries with the admin secret, so authorization lives here: whose application it is
 * comes from the session, never from the input.
 */

const GET_OWN_APPLICATION = gql`
  query GetOwnApplication($enrollmentId: Int!, $userId: uuid!) {
    CourseEnrollment(where: { id: { _eq: $enrollmentId }, userId: { _eq: $userId }, isTest: { _eq: false } }) {
      courseId
    }
  }
`;

const notWithdrawable = () => refuse('NOT_WITHDRAWABLE', 'Only an undecided application can be withdrawn');

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function withdrawApplication(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const { userId } = callerOf(req);
  const { enrollmentId } = req.body?.input ?? {};
  if (!userId) return refuse('UNAUTHORIZED', 'Missing authenticated session user');
  if (!Number.isInteger(enrollmentId)) return refuse('INVALID_INPUT', 'enrollmentId is required');

  try {
    const client = providedClient ?? createHasuraClient();
    const { CourseEnrollment: own } = await client.request(GET_OWN_APPLICATION, { enrollmentId, userId });
    // Someone else's is answered like one that does not exist.
    if (own.length === 0) return refuse('APPLICATION_NOT_FOUND', 'Application not found');
    const { courseId } = own[0];

    const { CourseEnrollment: rows } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds: [enrollmentId] });
    const application = rows.find(isUndecidedApplication);
    if (!application) return notWithdrawable();
    const plan = refundPlanOf(application);

    let stripe = providedStripe ?? null;
    if (plan.refundable && !stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
      // A synchronous action: Hasura gives up after 30 s.
      stripe = new Stripe(stripeSecretKey, { timeout: 10000 });
    }

    const { changedIds, owedRefundTotal } = await endEnrollments({
      client,
      logger,
      courseId,
      enrollmentIds: [enrollmentId],
      from: DECLINE_FROM,
      status: 'CANCELLED',
      due: plan.refundable ? [{ enrollment: application, amount: plan.amount }] : [],
      owing: isOwedLater(plan) ? [application] : [],
      userId,
      withdrawn: true,
    });
    // Decided between reading and writing.
    if (changedIds.length === 0) return notWithdrawable();

    const { refundTotal, failedRefundCount } = plan.refundable
      ? await refundTickets({ client, stripe, logger, enrollments: [application], createdById: userId })
      : { refundTotal: 0, failedRefundCount: 0 };

    logger.info('Application withdrawn', { courseId, enrollmentId, refundTotal, owedRefundTotal, failedRefundCount });
    return { success: true, refundTotal, owedRefundTotal, messageKey: failedRefundCount > 0 ? 'REFUND_FAILED' : null };
  } catch (error) {
    logger.error('Error withdrawing an application', { enrollmentId, error: error.message, stack: error.stack });
    return refuse('WITHDRAWAL_ERROR', 'The application could not be withdrawn');
  }
}
