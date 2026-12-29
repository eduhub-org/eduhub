/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: DeleteTicketQuestion
// ====================================================

export interface DeleteTicketQuestion_delete_TicketQuestion_by_pk {
  __typename: "TicketQuestion";
  id: number;
}

export interface DeleteTicketQuestion {
  /**
   * delete single row from the table: "TicketQuestion"
   */
  delete_TicketQuestion_by_pk: DeleteTicketQuestion_delete_TicketQuestion_by_pk | null;
}

export interface DeleteTicketQuestionVariables {
  id: number;
}
