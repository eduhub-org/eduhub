/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: RevokeOrder
// ====================================================

export interface RevokeOrder_revokeOrder {
  __typename: "RevokeOrderResult";
  success: boolean;
  /**
   * When the withdrawal arrived; the first time, when it is sent again.
   */
  revokedAt: any | null;
  error: string | null;
  /**
   * NOT_REVOCABLE when there is no right of withdrawal, or not any more.
   */
  messageKey: string | null;
}

export interface RevokeOrder {
  /**
   * A buyer withdraws from the contract of their own Order (Widerruf, § 356a BGB, issue 2358). Only records it; the order_revoked event trigger does the rest. Authorization is in the handler, which takes the buyer from the session, because it queries with the admin secret.
   */
  revokeOrder: RevokeOrder_revokeOrder;
}

export interface RevokeOrderVariables {
  orderId: number;
}
