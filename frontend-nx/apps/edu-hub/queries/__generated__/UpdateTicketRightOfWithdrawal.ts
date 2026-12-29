/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateTicketRightOfWithdrawal
// ====================================================

export interface UpdateTicketRightOfWithdrawal_update_Ticket_by_pk {
  __typename: "Ticket";
  id: number;
  /**
   * Whether consumers who buy this Ticket can withdraw within 14 days. NULL = not chosen: the right applies to courses and degrees, and a paid event cannot be published or sold before it is chosen.
   */
  rightOfWithdrawal: boolean | null;
}

export interface UpdateTicketRightOfWithdrawal {
  /**
   * update single row of the table: "Ticket"
   */
  update_Ticket_by_pk: UpdateTicketRightOfWithdrawal_update_Ticket_by_pk | null;
}

export interface UpdateTicketRightOfWithdrawalVariables {
  id: number;
  rightOfWithdrawal: boolean;
}
