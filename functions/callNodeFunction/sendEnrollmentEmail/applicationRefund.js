import { gql } from 'graphql-request';

import { DECLINE_FROM, formatRefundAmount } from '../lib/ticketRefunds.js';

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
    Refund(where: { courseEnrollmentId: { _eq: $enrollmentId }, orderId: { _eq: $orderId }, isRemainder: { _eq: false } }) {
      amount
      ticketParts
      currency
      status
      stripeCreditNoteId
      updated_at
      Order {
        status
      }
    }
  }
`;

/**
 * Paid back before the status changed: the person was put back on the list and has ended again. By
 * `updated_at`, since a refund that failed back then is made now on the same row.
 */
const isEarlierRefund = (refund, endedAt) =>
  new Date(refund.updated_at) < new Date(endedAt) &&
  (['PENDING', 'SUCCEEDED'].includes(refund.status) || !!refund.stripeCreditNoteId);

/**
 * What the Ticket cost. Before a decision all of it goes back; the row's own amount can still be the
 * smaller one of an earlier refund that failed, until refundTickets gets to it.
 */
const fullAmount = ({ ticketParts, amount }) => ticketParts?.reduce((sum, part) => sum + part.price, 0) || amount;

/**
 * The mail for an enrollment event that ended an undecided paid application, or null when the
 * event is something else, or nothing goes back (a free ticket type, an application without payment).
 *
 * An organizer cancelling an undecided application comes to the same as declining it. Whether the
 * course still takes applications doesn't matter: before a decision the full amount goes back either
 * way (refundPlanOf).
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
  if (!refund || refund.Order.status !== 'COMPLETED') return null;
  if (isEarlierRefund(refund, now.updated_at)) return null;

  return {
    templateType: now.withdrawnAt ? 'APPLICATION_WITHDRAWN_PAID' : 'APPLICATION_DECLINED_PAID',
    refund: {
      amount: formatRefundAmount(fullAmount(refund), refund.currency),
      afterDebit: refund.status === 'OWED',
    },
  };
}
