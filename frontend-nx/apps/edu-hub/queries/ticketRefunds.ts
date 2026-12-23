import { gql } from '@apollo/client';

/**
 * An organizer cancels or declines registrations (issue #2338). Paid Tickets are refunded through
 * Stripe, each as a partial refund of its Order's payment; an application nobody accepted is always
 * refunded in full, once its direct debit is collected if it was paid that way.
 */
export const CANCEL_ENROLLMENTS = gql`
  mutation CancelEnrollments(
    $courseId: Int!
    $enrollmentIds: [Int!]!
    $status: EnrollmentCancellationStatus!
    $refund: Boolean!
    $refundAmounts: [RefundAmountInput!]
  ) {
    cancelEnrollments(
      courseId: $courseId
      enrollmentIds: $enrollmentIds
      status: $status
      refund: $refund
      refundAmounts: $refundAmounts
    ) {
      success
      changedCount
      refundedCount
      refundTotal
      failedRefundCount
      owedRefundCount
      owedRefundTotal
      error
      messageKey
    }
  }
`;

/** An organizer tries the failed refunds of a registration again (issue #2368). */
export const RETRY_REFUND = gql`
  mutation RetryRefund($courseId: Int!, $enrollmentId: Int!) {
    retryRefund(courseId: $courseId, enrollmentId: $enrollmentId) {
      success
      refundedCount
      refundTotal
      failedRefundCount
      error
      messageKey
    }
  }
`;

/** What cancelling or declining these registrations would refund, for the confirmation dialog. */
export const ENROLLMENT_REFUNDS = gql`
  query EnrollmentRefunds($courseId: Int!, $enrollmentIds: [Int!]!) {
    enrollmentRefunds(courseId: $courseId, enrollmentIds: $enrollmentIds) {
      success
      error
      messageKey
      refunds {
        enrollmentId
        amount
        refundable
        reason
        fullRefundOnly
      }
    }
  }
`;
