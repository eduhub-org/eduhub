/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { OrderStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: TicketOrder
// ====================================================

export interface TicketOrder_Order_by_pk {
  __typename: "Order";
  id: number;
  status: OrderStatus_enum;
  /**
   * Where the buyer came from, kept only when its origin is on the Program's allowedReturnOrigins.
   */
  returnUrl: string | null;
}

export interface TicketOrder {
  /**
   * fetch data from the table: "Order" using primary key columns
   */
  Order_by_pk: TicketOrder_Order_by_pk | null;
}

export interface TicketOrderVariables {
  orderId: number;
}
