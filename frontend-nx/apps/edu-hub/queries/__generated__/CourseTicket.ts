/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: CourseTicket
// ====================================================

export interface CourseTicket_Ticket_TicketOptions {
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
   * Tickets of this option in completed Orders that still hold their place
   */
  soldCount: number | null;
  /**
   * Tickets of this option in Orders whose checkout is still open
   */
  inCheckoutCount: number | null;
}

export interface CourseTicket_Ticket {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
  /**
   * An array relationship
   */
  TicketOptions: CourseTicket_Ticket_TicketOptions[];
}

export interface CourseTicket {
  /**
   * fetch data from the table: "Ticket"
   */
  Ticket: CourseTicket_Ticket[];
}

export interface CourseTicketVariables {
  courseId: number;
}
