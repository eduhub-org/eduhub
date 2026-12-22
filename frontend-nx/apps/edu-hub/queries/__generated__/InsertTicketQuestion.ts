/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketQuestionType_enum, TicketQuestion_insert_input } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: InsertTicketQuestion
// ====================================================

export interface InsertTicketQuestion_insert_TicketQuestion_one {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  type: TicketQuestionType_enum;
  choices: any;
  required: boolean;
  onlyWith: any;
  sortOrder: number;
}

export interface InsertTicketQuestion {
  /**
   * insert a single row into the table: "TicketQuestion"
   */
  insert_TicketQuestion_one: InsertTicketQuestion_insert_TicketQuestion_one | null;
}

export interface InsertTicketQuestionVariables {
  question: TicketQuestion_insert_input;
}
