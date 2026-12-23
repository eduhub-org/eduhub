/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: WithdrawApplication
// ====================================================

export interface WithdrawApplication_withdrawApplication {
  __typename: "WithdrawApplicationResult";
  success: boolean;
  /**
   * Refunded now, gross cents.
   */
  refundTotal: number | null;
  /**
   * Refunded once the direct debit is collected, gross cents.
   */
  owedRefundTotal: number | null;
  error: string | null;
  /**
   * NOT_WITHDRAWABLE when it was decided meanwhile; REFUND_FAILED when it is
   * withdrawn but its refund could not be made.
   */
  messageKey: string | null;
}

export interface WithdrawApplication {
  /**
   * An applicant withdraws their own undecided application with payment and is refunded in full (issue 2366). Authorization is in the handler, which takes the applicant from the session, because it queries with the admin secret.
   */
  withdrawApplication: WithdrawApplication_withdrawApplication;
}

export interface WithdrawApplicationVariables {
  enrollmentId: number;
}
