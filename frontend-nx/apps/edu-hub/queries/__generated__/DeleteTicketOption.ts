/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: DeleteTicketOption
// ====================================================

export interface DeleteTicketOption_delete_TicketOption_by_pk {
  __typename: "TicketOption";
  id: number;
}

export interface DeleteTicketOption {
  /**
   * delete single row from the table: "TicketOption"
   */
  delete_TicketOption_by_pk: DeleteTicketOption_delete_TicketOption_by_pk | null;
}

export interface DeleteTicketOptionVariables {
  id: number;
}
