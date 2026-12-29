/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOption_updates } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: ReorderTicketOptions
// ====================================================

export interface ReorderTicketOptions_update_TicketOption_many {
  __typename: "TicketOption_mutation_response";
  /**
   * number of rows affected by the mutation
   */
  affected_rows: number;
}

export interface ReorderTicketOptions {
  /**
   * update multiples rows of table: "TicketOption"
   */
  update_TicketOption_many: (ReorderTicketOptions_update_TicketOption_many | null)[] | null;
}

export interface ReorderTicketOptionsVariables {
  updates: TicketOption_updates[];
}
