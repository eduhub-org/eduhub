/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: OwnTicketCheckouts
// ====================================================

export interface OwnTicketCheckouts_Order {
  __typename: "Order";
  id: number;
  /**
   * When the Stripe checkout ends: an OPEN Order holds its places only until then, even if the expiry event never arrives.
   */
  expiresAt: any;
  /**
   * Ticket options this Order holds a place of, one entry per place
   */
  heldOptionIds: any | null;
}

export interface OwnTicketCheckouts {
  /**
   * fetch data from the table: "Order"
   */
  Order: OwnTicketCheckouts_Order[];
}

export interface OwnTicketCheckoutsVariables {
  courseId: number;
}
