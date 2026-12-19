/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketQuestionType_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL fragment: TicketQuestionFragment
// ====================================================

export interface TicketQuestionFragment {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  type: TicketQuestionType_enum;
  choices: any;
  required: boolean;
  onlyWith: any;
  sortOrder: number;
}
