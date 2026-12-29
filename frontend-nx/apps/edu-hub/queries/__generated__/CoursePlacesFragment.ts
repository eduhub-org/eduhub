/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL fragment: CoursePlacesFragment
// ====================================================

export interface CoursePlacesFragment_TakenPlaces_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface CoursePlacesFragment_TakenPlaces {
  __typename: "CourseEnrollment_aggregate";
  aggregate: CoursePlacesFragment_TakenPlaces_aggregate | null;
}

export interface CoursePlacesFragment_Ticket_TicketOptions {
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

export interface CoursePlacesFragment_Ticket {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
  /**
   * An array relationship
   */
  TicketOptions: CoursePlacesFragment_Ticket_TicketOptions[];
}

export interface CoursePlacesFragment {
  __typename: "Course";
  id: number;
  /**
   * Participant limit; NULL means no limit (0 or less is stored as NULL)
   */
  maxParticipants: number | null;
  /**
   * An aggregate relationship
   */
  TakenPlaces: CoursePlacesFragment_TakenPlaces;
  /**
   * An object relationship
   */
  Ticket: CoursePlacesFragment_Ticket | null;
}
