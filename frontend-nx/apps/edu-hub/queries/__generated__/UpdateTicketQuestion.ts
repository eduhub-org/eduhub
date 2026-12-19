/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketQuestionType_enum, TicketQuestion_set_input } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: UpdateTicketQuestion
// ====================================================

export interface UpdateTicketQuestion_update_TicketQuestion_by_pk {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  type: TicketQuestionType_enum;
  choices: any;
  required: boolean;
  onlyWith: any;
  sortOrder: number;
}

export interface UpdateTicketQuestion {
  /**
   * update single row of the table: "TicketQuestion"
   */
  update_TicketQuestion_by_pk: UpdateTicketQuestion_update_TicketQuestion_by_pk | null;
}

export interface UpdateTicketQuestionVariables {
  id: number;
  changes: TicketQuestion_set_input;
}
