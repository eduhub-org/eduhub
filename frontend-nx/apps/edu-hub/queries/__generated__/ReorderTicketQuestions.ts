/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketQuestion_updates } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: ReorderTicketQuestions
// ====================================================

export interface ReorderTicketQuestions_update_TicketQuestion_many {
  __typename: "TicketQuestion_mutation_response";
  /**
   * number of rows affected by the mutation
   */
  affected_rows: number;
}

export interface ReorderTicketQuestions {
  /**
   * update multiples rows of table: "TicketQuestion"
   */
  update_TicketQuestion_many: (ReorderTicketQuestions_update_TicketQuestion_many | null)[] | null;
}

export interface ReorderTicketQuestionsVariables {
  updates: TicketQuestion_updates[];
}
