/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: RetryRefund
// ====================================================

export interface RetryRefund_retryRefund {
  __typename: "RetryRefundResult";
  success: boolean;
  /**
   * Refunds made now, and their gross total in cents.
   */
  refundedCount: number | null;
  refundTotal: number | null;
  /**
   * Refunds that failed again; the organizers are mailed again.
   */
  failedRefundCount: number | null;
  error: string | null;
  /**
   * NOTHING_TO_RETRY when none failed, e.g. another organizer was faster; REFUND_FAILED when one failed again.
   */
  messageKey: string | null;
}

export interface RetryRefund {
  /**
   * An organizer tries the failed refunds of a registration again, each with the amount and Order recorded for it (issue 2368). Authorization as cancelEnrollments.
   */
  retryRefund: RetryRefund_retryRefund;
}

export interface RetryRefundVariables {
  courseId: number;
  enrollmentId: number;
}
