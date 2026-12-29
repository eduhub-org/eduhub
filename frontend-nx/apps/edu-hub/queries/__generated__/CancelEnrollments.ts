/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { EnrollmentCancellationStatus, RefundAmountInput } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: CancelEnrollments
// ====================================================

export interface CancelEnrollments_cancelEnrollments {
  __typename: "CancelEnrollmentsResult";
  success: boolean;
  /**
   * Registrations whose status changed.
   */
  changedCount: number | null;
  /**
   * Tickets refunded now, and their gross total in cents.
   */
  refundedCount: number | null;
  refundTotal: number | null;
  /**
   * Tickets cancelled whose refund Stripe did not accept.
   */
  failedRefundCount: number | null;
  /**
   * Refunds that follow by themselves once the direct debit is collected, and their
   * gross total in cents.
   */
  owedRefundCount: number | null;
  owedRefundTotal: number | null;
  error: string | null;
  messageKey: string | null;
}

export interface CancelEnrollments {
  /**
   * An organizer cancels or declines registrations (issue 2338). Paid Tickets are refunded through Stripe as a partial refund of their Order's payment and recorded on the Order's invoice. Authorization is in the handler (admins, the course's instructors, org admins whose grant covers the program type), because it queries with the admin secret.
   */
  cancelEnrollments: CancelEnrollments_cancelEnrollments;
}

export interface CancelEnrollmentsVariables {
  courseId: number;
  enrollmentIds: number[];
  status: EnrollmentCancellationStatus;
  refund: boolean;
  refundAmounts?: RefundAmountInput[] | null;
}
