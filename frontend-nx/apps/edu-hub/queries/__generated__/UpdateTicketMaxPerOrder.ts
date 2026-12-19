/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateTicketMaxPerOrder
// ====================================================

export interface UpdateTicketMaxPerOrder_update_Ticket_by_pk {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
}

export interface UpdateTicketMaxPerOrder {
  /**
   * update single row of the table: "Ticket"
   */
  update_Ticket_by_pk: UpdateTicketMaxPerOrder_update_Ticket_by_pk | null;
}

export interface UpdateTicketMaxPerOrderVariables {
  id: number;
  maxPerOrder: number;
}
