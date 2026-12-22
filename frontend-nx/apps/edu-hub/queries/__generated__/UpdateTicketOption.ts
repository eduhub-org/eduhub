/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOption_set_input, TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: UpdateTicketOption
// ====================================================

export interface UpdateTicketOption_update_TicketOption_by_pk {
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

export interface UpdateTicketOption {
  /**
   * update single row of the table: "TicketOption"
   */
  update_TicketOption_by_pk: UpdateTicketOption_update_TicketOption_by_pk | null;
}

export interface UpdateTicketOptionVariables {
  id: number;
  changes: TicketOption_set_input;
}
