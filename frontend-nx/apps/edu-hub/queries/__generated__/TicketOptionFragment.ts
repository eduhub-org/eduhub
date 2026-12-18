/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL fragment: TicketOptionFragment
// ====================================================

export interface TicketOptionFragment {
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
}
