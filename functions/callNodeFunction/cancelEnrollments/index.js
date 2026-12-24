import Stripe from 'stripe';

import {
  CANCEL_FROM,
  DECLINE_FROM,
  GET_ENROLLMENTS_FOR_REFUND,
  callerOf,
  endEnrollments,
  isOwedLater,
  isUnpaidApplication,
  issueMissingCreditNotes,
  organizerRefusal,
  refundAwaitingCreditNote,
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
 * the usual ENROLLMENT_CANCELLED or rejection mail through the enrollment status trigger, or for an
 * undecided paid application the one that announces its refund (#2374).
 *
 * Paid Tickets are then refunded one by one (lib/ticketRefunds.js): a cancellation when the
 * organizer chose to refund - in full, or the amount the organizer entered per Ticket
 * (`refundAmounts`, 0 to the Ticket's amount; 0 refunds nothing) - and a decline always, in full.
 * An application nobody has accepted yet is refunded in full too when it is cancelled (#2364). The
 * unfinished checkout of an application with payment is left alone: it can still be paid.
 * Each refund gets a credit note once Stripe reports it succeeded. A registration already
 * cancelled or declined is not changed again, but its refund (or its credit note) is issued when
 * it has none yet. A refund Stripe did not accept is tried again that way too, or with retryRefund. Free Tickets and registrations without a Ticket never reach Stripe.
 *
 * The status change carries the organizer's user id as a session variable, so the enrollment
 * event says who cancelled (the buyer notice leaves out cancellations by the buyer). A second one
 * lets the write pass course_enrollment_guard_paid_application, which refuses to end a paid
 * application any other way.
 *
 * A refund needs the payment to be in. While a direct debit is still being collected, an application
 * nobody accepted ends at once all the same, and its refund is recorded as owed: it follows by itself
 * when the money arrives (#2365). For an accepted person nothing changes then: the organizer cancels
 * without a refund or waits.
 *
 * The action queries with the admin secret, so authorization lives here.
 */

const FROM_BY_STATUS = { CANCELLED: CANCEL_FROM, REJECTED: DECLINE_FROM };

/**
 * Cancels or declines registrations of a course and refunds what is due, as an organizer does it
 * by hand. The caller has checked who may do this; `userId` is who does it (null for EduHub's daily
 * job, settleUndecidedApplications). Throws when the database cannot be read or written.
 *
 * @returns {Promise<object>} the action's answer: success or the refusal
 */
export async function endRegistrations({ client, stripe: providedStripe = null, logger, courseId, enrollmentIds, status, refund, refundAmounts = null, userId = null }) {
  const from = FROM_BY_STATUS[status];
  const chosenAmounts = new Map((refundAmounts ?? []).map((entry) => [entry.enrollmentId, entry.amount]));
  // An amount of 0 keeps the whole Ticket price: nothing goes to Stripe for it.
  const keepsAll = (enrollmentId) => chosenAmounts.get(enrollmentId) === 0;

  const { CourseEnrollment: found } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds });
  const rows = found.filter((row) => !isUnpaidApplication(row));
  const toChange = rows.filter((row) => from.includes(row.status));
  // Already cancelled or declined: only a missing refund is issued.
  const candidates = [...toChange, ...rows.filter((row) => row.status === status)];
  const candidatePlans = new Map(candidates.map((row) => [row.id, refundPlanOf(row)]));
  // Whoever was not accepted gets their money back in full, whatever `refund` says (AGB § 4).
  const toRefund = candidates.filter((row) => refund || candidatePlans.get(row.id).fullRefundOnly);
  const plans = new Map(toRefund.map((row) => [row.id, candidatePlans.get(row.id)]));
  const lowered = (plan) => chosenAmounts.has(plan.enrollmentId) && chosenAmounts.get(plan.enrollmentId) < plan.amount;
  if ([...plans.values()].some((plan) => plan.fullRefundOnly && lowered(plan))) {
    return refuse('UNDECIDED_REFUNDS_IN_FULL', 'An application that was not accepted is refunded in full');
  }
  if ([...plans.values()].some((plan) => plan.reason === 'NOT_COLLECTED' && !isOwedLater(plan) && !keepsAll(plan.enrollmentId))) {
    return refuse('NOT_COLLECTED', 'A payment to refund has not been collected yet');
  }
  // The server, not the dialog, keeps a refund within what the Ticket cost.
  const overpaid = [...plans.values()].find((plan) => (chosenAmounts.get(plan.enrollmentId) ?? 0) > plan.amount);
  if (overpaid) return refuse('REFUND_TOO_HIGH', `Enrollment ${overpaid.enrollmentId} cost ${overpaid.amount} cents`);

  let stripe = providedStripe ?? null;
  const needsStripe =
    [...plans.values()].some((plan) => plan.refundable) ||
    rows.some((row) => refundAwaitingCreditNote(row) !== null);
  if (needsStripe && !stripe) {
    const stripeSecretKey = config.stripeSecretKey();
    if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
    // The action is synchronous: Hasura gives up after 30 s.
    stripe = new Stripe(stripeSecretKey, { timeout: 10000 });
  }

  // Admin secret plus the organizer, if any, as the session user: the mail trigger sees who it was.
  const { changedIds, ...owed } = await endEnrollments({
    client,
    logger,
    courseId,
    enrollmentIds: toChange.map((row) => row.id),
    from,
    status,
    due: toChange
      .filter((row) => plans.get(row.id)?.refundable && !keepsAll(row.id))
      .map((row) => ({ enrollment: row, amount: chosenAmounts.get(row.id) ?? plans.get(row.id).amount })),
    owing: toRefund.filter((row) => isOwedLater(plans.get(row.id))),
    userId,
  });

  // A row that moved on between reading and writing is not refunded.
  const settled = new Set([...changedIds, ...rows.filter((row) => row.status === status).map((row) => row.id)]);
  const refundable = toRefund.filter((row) => settled.has(row.id) && plans.get(row.id)?.refundable && !keepsAll(row.id));
  const refunds = refundable.length
    ? await refundTickets({ client, stripe, logger, enrollments: refundable, createdById: userId, amounts: chosenAmounts })
    : { refundedCount: 0, refundTotal: 0, failedRefundCount: 0 };
  const outcome = { ...refunds, ...owed };
  if (stripe) {
    const earlier = rows.filter((row) => settled.has(row.id) && !refundable.includes(row));
    await issueMissingCreditNotes({ client, stripe, logger, enrollments: earlier });
  }

  logger.info('Registrations cancelled or declined', { courseId, status, userId, changed: changedIds.length, ...outcome });
  return {
    success: true,
    changedCount: changedIds.length,
    ...outcome,
    messageKey: outcome.failedRefundCount > 0 ? 'REFUND_FAILED' : null,
  };
}

const isRefundAmount = (entry) =>
  Number.isInteger(entry?.enrollmentId) && Number.isInteger(entry?.amount) && entry.amount >= 0;

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function cancelEnrollments(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const caller = callerOf(req);
  const { courseId, enrollmentIds, status, refund, refundAmounts = null } = req.body?.input ?? {};

  const from = FROM_BY_STATUS[status];
  if (
    !Number.isInteger(courseId) ||
    !Array.isArray(enrollmentIds) ||
    enrollmentIds.length === 0 ||
    !enrollmentIds.every(Number.isInteger) ||
    !from ||
    typeof refund !== 'boolean' ||
    !(refundAmounts == null || (Array.isArray(refundAmounts) && refundAmounts.every(isRefundAmount)))
  ) {
    return refuse('INVALID_INPUT', 'courseId, enrollmentIds, status (CANCELLED or REJECTED) and refund are required');
  }
  try {
    const client = providedClient ?? createHasuraClient();
    const refusal = await organizerRefusal(client, caller, courseId);
    if (refusal) return refusal;
    return await endRegistrations({
      client,
      stripe: providedStripe,
      logger,
      courseId,
      enrollmentIds,
      status,
      refund,
      refundAmounts,
      userId: caller.userId,
    });
  } catch (error) {
    logger.error('Error cancelling registrations', { courseId, error: error.message, stack: error.stack });
    return refuse('CANCELLATION_ERROR', 'The registrations could not be cancelled');
  }
}
