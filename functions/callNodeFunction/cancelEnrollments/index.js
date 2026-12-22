import Stripe from 'stripe';
import { gql } from 'graphql-request';

import {
  CANCEL_FROM,
  DECLINE_FROM,
  GET_ENROLLMENTS_FOR_REFUND,
  callerOf,
  organizerRefusal,
  refundPlanOf,
  refundTickets,
  refuse,
} from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * An organizer cancels or declines registrations of a course (issue #2338).
 *
 * The status change is guarded: only rows still holding or
 * waiting for a place move, so a page left open cannot overwrite what changed meanwhile. It sends
 * the usual ENROLLMENT_CANCELLED or rejection mail through the enrollment status trigger.
 *
 * Paid Tickets are then refunded one by one (lib/ticketRefunds.js): a cancellation when the
 * organizer chose to refund, a decline always. A registration already cancelled or declined is
 * not changed again, but its refund is issued when it has none yet - that is how a refund Stripe
 * did not accept is tried again. Free Tickets and registrations without a Ticket never reach
 * Stripe.
 *
 * A refund needs the payment to be in: when a direct debit is still being collected, nothing
 * changes and the organizer can cancel without a refund or wait.
 *
 * The action queries with the admin secret, so authorization lives here.
 */

const FROM_BY_STATUS = { CANCELLED: CANCEL_FROM, REJECTED: DECLINE_FROM };

const SET_ENROLLMENT_STATUS = gql`
  mutation CancelEnrollmentsWithRefund(
    $courseId: Int!
    $enrollmentIds: [Int!]!
    $from: [CourseEnrollmentStatus_enum!]!
    $status: CourseEnrollmentStatus_enum!
  ) {
    update_CourseEnrollment(
      where: { id: { _in: $enrollmentIds }, courseId: { _eq: $courseId }, status: { _in: $from } }
      _set: { status: $status }
    ) {
      returning {
        id
      }
    }
  }
`;

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function cancelEnrollments(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const caller = callerOf(req);
  const { courseId, enrollmentIds, status, refund } = req.body?.input ?? {};

  const from = FROM_BY_STATUS[status];
  if (
    !Number.isInteger(courseId) ||
    !Array.isArray(enrollmentIds) ||
    enrollmentIds.length === 0 ||
    !enrollmentIds.every(Number.isInteger) ||
    !from ||
    typeof refund !== 'boolean'
  ) {
    return refuse('INVALID_INPUT', 'courseId, enrollmentIds, status (CANCELLED or REJECTED) and refund are required');
  }
  // AGB § 4: an application that is not accepted gets its money back in full.
  const wantsRefund = status === 'REJECTED' || refund;

  try {
    const client = providedClient ?? createHasuraClient();
    const refusal = await organizerRefusal(client, caller, courseId);
    if (refusal) return refusal;

    const { CourseEnrollment: rows } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds });
    const toChange = rows.filter((row) => from.includes(row.status));
    // Already cancelled or declined: only a missing refund is issued.
    const toRefund = wantsRefund ? [...toChange, ...rows.filter((row) => row.status === status)] : [];
    const plans = new Map(toRefund.map((row) => [row.id, refundPlanOf(row)]));
    if ([...plans.values()].some((plan) => plan.reason === 'NOT_COLLECTED')) {
      return refuse('NOT_COLLECTED', 'A payment to refund has not been collected yet');
    }

    let stripe = providedStripe ?? null;
    if ([...plans.values()].some((plan) => plan.refundable) && !stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
      // A synchronous action: Hasura gives up after 30 s.
      stripe = new Stripe(stripeSecretKey, { timeout: 10000 });
    }

    let changedIds = [];
    if (toChange.length > 0) {
      const { update_CourseEnrollment } = await client.request(SET_ENROLLMENT_STATUS, {
        courseId,
        enrollmentIds: toChange.map((row) => row.id),
        from,
        status,
      });
      changedIds = (update_CourseEnrollment?.returning ?? []).map((row) => row.id);
    }

    // A row that moved on between reading and writing is not refunded.
    const settled = new Set([...changedIds, ...rows.filter((row) => row.status === status).map((row) => row.id)]);
    const refundable = toRefund.filter((row) => settled.has(row.id) && plans.get(row.id)?.refundable);
    const refunds = refundable.length
      ? await refundTickets({ client, stripe, logger, enrollments: refundable, createdById: caller.userId })
      : { refundedCount: 0, refundTotal: 0, failedRefundCount: 0 };

    logger.info('Registrations cancelled by an organizer', { courseId, status, changed: changedIds.length, ...refunds });
    return {
      success: true,
      changedCount: changedIds.length,
      ...refunds,
      messageKey: refunds.failedRefundCount > 0 ? 'REFUND_FAILED' : null,
    };
  } catch (error) {
    logger.error('Error cancelling registrations', { courseId, error: error.message, stack: error.stack });
    return refuse('CANCELLATION_ERROR', 'The registrations could not be cancelled');
  }
}
