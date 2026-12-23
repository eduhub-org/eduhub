import { gql } from 'graphql-request';

import { notifyOrganizersOfErasedTickets } from './erasedTicketNotice.js';
import {
  APPLICATION_ORDER,
  DECLINE_FROM,
  GET_ENROLLMENTS_FOR_REFUND,
  UNDECIDED_APPLICATION,
  endEnrollments,
  refundPlanOf,
  settleOwedRefunds,
} from './ticketRefunds.js';

/**
 * The Tickets of a person whose data is deleted, by themselves, by an admin or behind a guest's
 * manage link (issue #2367). An application with payment nobody has decided on is refunded in full,
 * as if they had withdrawn it (ADR 0015); the organizers are not mailed. Any other paid Ticket is
 * cancelled without a refund, and the organizers are mailed and decide.
 *
 * The deletion itself first releases the unfinished checkouts of applications (openCheckoutsOf), then
 * cancels everything except the undecided applications (undecidedApplicationsOf), in one transaction,
 * and then calls settleErasedTickets. In that order the mails, the credit note and whatever else a
 * refund sets off find no personal data any more. If it stops in between, the application is still
 * there: running the deletion again picks it up, and until then the organizers can decline it.
 *
 * No Stripe call here: accounts are deleted in the `identity` unit, which has no Stripe key
 * (ADR 0002). Every refund is recorded as OWED. One whose money is in becomes REQUESTED right away,
 * and the refund_owed_ticket event trigger makes it, with its own retries; one whose direct debit is
 * still being collected waits for the webhook.
 */

/** Which enrollments of the person a deletion must leave to settleErasedTickets: a Hasura condition. */
export const undecidedApplicationsOf = (userId) => ({ userId: { _eq: userId }, isTest: { _eq: false }, ...UNDECIDED_APPLICATION });

/**
 * The person's unfinished checkouts of applications, as a Hasura condition on Order. The deletion sets
 * them to FAILED: when a payment still arrives, the Stripe webhook refunds it as that of a released
 * Order. Without that it would complete the Order of a cancelled enrollment, and nobody would notice.
 * Such an Order holds nobody else's Ticket: on these courses everyone applies for themselves.
 */
export const openCheckoutsOf = (userId) => ({ userId: { _eq: userId }, status: { _in: ['OPEN', 'EXPIRED'] }, ...APPLICATION_ORDER });

const GET_UNDECIDED_APPLICATIONS = gql`
  query GetUndecidedApplicationsOfErased($undecided: CourseEnrollment_bool_exp!) {
    CourseEnrollment(where: $undecided) {
      id
      courseId
    }
  }
`;

const CANCEL_ENROLLMENTS = gql`
  mutation CancelErasedEnrollments($enrollmentIds: [Int!]!) {
    update_CourseEnrollment(
      where: { id: { _in: $enrollmentIds }, status: { _nin: [CANCELLED, REJECTED, ABORTED, COMPLETED] } }
      _set: { status: CANCELLED }
    ) {
      returning {
        id
      }
    }
  }
`;

const GET_OWED_REFUNDS = gql`
  query GetOwedRefundsOfErased($userId: uuid!) {
    Refund(where: { CourseEnrollment: { userId: { _eq: $userId } }, status: { _eq: OWED } }) {
      orderId
    }
  }
`;

/**
 * Ends the undecided applications of one course and records their refunds.
 * @returns {Promise<number[]>} the enrollments that were cancelled without a refund
 */
async function endApplications({ client, logger, courseId, enrollmentIds }) {
  const { CourseEnrollment: applications } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds });
  const plans = new Map(applications.map((row) => [row.id, refundPlanOf(row)]));
  // A free ticket type is cancelled, not withdrawn: nothing was paid.
  const paid = applications.filter((row) => plans.get(row.id).amount > 0);
  const { changedIds } = await endEnrollments({
    client,
    logger,
    courseId,
    enrollmentIds: paid.map((row) => row.id),
    from: DECLINE_FROM,
    status: 'CANCELLED',
    owing: paid.filter((row) => plans.get(row.id).reason !== 'ALREADY_REFUNDED'),
    withdrawn: true,
  });
  logger.info('Undecided applications of a deleted person ended with their refund', { courseId, enrollmentIds: changedIds });

  // The free ones, and one an organizer accepted at this very moment.
  const left = enrollmentIds.filter((id) => !changedIds.includes(id));
  if (left.length === 0) return [];
  const { update_CourseEnrollment } = await client.request(CANCEL_ENROLLMENTS, { enrollmentIds: left });
  return update_CourseEnrollment.returning.map((row) => row.id);
}

/**
 * Refunds the undecided applications of a person whose data was just deleted, and mails the
 * organizers of the paid Tickets it took away otherwise.
 *
 * Safe to repeat. Throws when an application could not be ended or its refund not be passed on, so
 * that the deletion is reported as unfinished and run again.
 *
 * @param {object} client
 * @param {object} logger
 * @param {string} userId
 * @param {{ held: object[], cancelledIds: number[] }} deletion `held`: paidTicketsHeld, read before
 *   the deletion; `cancelledIds`: the enrollments the deletion cancelled
 */
export async function settleErasedTickets(client, logger, userId, { held, cancelledIds }) {
  const notify = (ids) => notifyOrganizersOfErasedTickets(client, logger, userId, held.filter((ticket) => ids.includes(ticket.id)));
  // First: a deletion that stops later finds these cancelled already when it is repeated.
  await notify(cancelledIds);

  const errors = [];
  try {
    const { CourseEnrollment: undecided = [] } = await client.request(GET_UNDECIDED_APPLICATIONS, { undecided: undecidedApplicationsOf(userId) });
    for (const courseId of new Set(undecided.map((row) => row.courseId))) {
      const enrollmentIds = undecided.filter((row) => row.courseId === courseId).map((row) => row.id);
      try {
        await notify(await endApplications({ client, logger, courseId, enrollmentIds }));
      } catch (error) {
        errors.push(error);
      }
    }
    // Also those a deletion that stopped halfway recorded, but did not pass on.
    const { Refund: owed = [] } = await client.request(GET_OWED_REFUNDS, { userId });
    if (owed.length > 0) await settleOwedRefunds(client, [...new Set(owed.map((row) => row.orderId))]);
  } catch (error) {
    errors.push(error);
  }

  if (errors.length === 0) return;
  logger.error('Could not refund the undecided applications of a deleted person', { userId, errors: errors.map((error) => error.message) });
  throw errors[0];
}
