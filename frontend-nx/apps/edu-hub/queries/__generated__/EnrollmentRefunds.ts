/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { RefundBlockReason } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: EnrollmentRefunds
// ====================================================

export interface EnrollmentRefunds_enrollmentRefunds_refunds {
  __typename: "EnrollmentRefund";
  enrollmentId: number;
  /**
   * The Ticket's amount in cents, 0 when nothing was paid.
   */
  amount: number;
  refundable: boolean;
  /**
   * Why not, when it is not refundable.
   */
  reason: RefundBlockReason | null;
  /**
   * The application was paid and never accepted: it is refunded in full, whatever
   * the organizer chooses.
   */
  fullRefundOnly: boolean;
}

export interface EnrollmentRefunds_enrollmentRefunds {
  __typename: "EnrollmentRefundsResult";
  success: boolean;
  error: string | null;
  messageKey: string | null;
  refunds: EnrollmentRefunds_enrollmentRefunds_refunds[] | null;
}

export interface EnrollmentRefunds {
  /**
   * What cancelling or declining registrations would refund (issue 2338), for the confirmation dialog. Authorization as cancelEnrollments.
   */
  enrollmentRefunds: EnrollmentRefunds_enrollmentRefunds;
}

export interface EnrollmentRefundsVariables {
  courseId: number;
  enrollmentIds: number[];
}
