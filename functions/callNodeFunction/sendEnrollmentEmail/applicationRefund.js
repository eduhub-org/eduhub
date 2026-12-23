import { gql } from 'graphql-request';

import { DECLINE_FROM, formatRefundAmount, isApplicationOrder } from '../lib/ticketRefunds.js';

/**
 * Issue #2374: someone whose paid application ends before the organizers accepted it gets the full
 * amount back (ADR 0015), and learns so from the mail about the end itself.
 *
 * What goes back is read from the Refund row, which is written in the same transaction as the
 * status (endEnrollments in lib/ticketRefunds.js), under the Order the event names: by the time the
 * mail is written, the person may have applied again and the enrollment belong to another Order.
 */
const GET_REFUND = gql`
  query GetRefundOfEndedApplication($enrollmentId: Int!, $orderId: Int!) {
    Refund(where: { courseEnrollmentId: { _eq: $enrollmentId }, orderId: { _eq: $orderId } }) {
      amount
      currency
      status
      stripeCreditNoteId
      created_at
      Order {
        status
        Course {
          registrationType
        }
      }
    }
  }
`;

/** Paid back before the status changed: the person was put back on the list and has ended again. */
const isEarlierRefund = (refund, endedAt) =>
  new Date(refund.created_at) < new Date(endedAt) &&
  (['PENDING', 'SUCCEEDED'].includes(refund.status) || !!refund.stripeCreditNoteId);

/**
 * The mail for an enrollment event that ended an undecided paid application, or null when the
 * event is something else, or nothing goes back (a free ticket type, an application without payment).
 *
 * An organizer cancelling an undecided application comes to the same as declining it.
 *
 * @param {{ op: string, data: { old?: object, new: object } }} event of the CourseEnrollment trigger
 * @param {{ request: Function }} client
 * @returns {Promise<{ templateType: string, refund: { amount: string, afterDebit: boolean } } | null>}
 */
export async function endedPaidApplication({ op, data }, client) {
  const { old: before, new: now } = data;
  if (op !== 'UPDATE' || !DECLINE_FROM.includes(before?.status)) return null;
  if (!['REJECTED', 'CANCELLED'].includes(now.status) || now.orderId == null) return null;

  const { Refund: [refund] } = await client.request(GET_REFUND, { enrollmentId: now.id, orderId: now.orderId });
  if (!refund || refund.Order.status !== 'COMPLETED' || !isApplicationOrder(refund.Order)) return null;
  if (isEarlierRefund(refund, now.updated_at)) return null;

  return {
    templateType: now.withdrawnAt ? 'APPLICATION_WITHDRAWN_PAID' : 'APPLICATION_DECLINED_PAID',
    refund: {
      amount: formatRefundAmount(refund.amount, refund.currency),
      afterDebit: refund.status === 'OWED',
    },
  };
}
