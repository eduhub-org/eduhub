import { gql } from '@apollo/client';

/**
 * An applicant withdraws their own undecided application with payment (issue #2366) and gets the
 * full amount back: now, or once a direct debit still on its way is collected.
 */
export const WITHDRAW_APPLICATION = gql`
  mutation WithdrawApplication($enrollmentId: Int!) {
    withdrawApplication(enrollmentId: $enrollmentId) {
      success
      refundTotal
      owedRefundTotal
      error
      messageKey
    }
  }
`;
