/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOption_insert_input, TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: InsertTicketOption
// ====================================================

export interface InsertTicketOption_insert_TicketOption_one {
  __typename: "TicketOption";
  id: number;
  kind: TicketOptionKind_enum;
  name: string;
  description: string;
  price: number;
  capacity: number | null;
  vat: string;
  hidden: boolean;
  freeConfirmed: boolean;
  onlyWith: any;
  sortOrder: number;
  /**
   * Tickets of this option in completed Orders that still hold their place (not of undecided applications)
   */
  soldCount: number | null;
  /**
   * Tickets of this option in Orders whose checkout is still open (none for applications)
   */
  inCheckoutCount: number | null;
}

export interface InsertTicketOption {
  /**
   * insert a single row into the table: "TicketOption"
   */
  insert_TicketOption_one: InsertTicketOption_insert_TicketOption_one | null;
}

export interface InsertTicketOptionVariables {
  option: TicketOption_insert_input;
}
