/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOptionKind_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: RatedApplications
// ====================================================

export interface RatedApplications_Course_by_pk_TakenPlaces_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface RatedApplications_Course_by_pk_TakenPlaces {
  __typename: "CourseEnrollment_aggregate";
  aggregate: RatedApplications_Course_by_pk_TakenPlaces_aggregate | null;
}

export interface RatedApplications_Course_by_pk_Ticket_TicketOptions {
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

export interface RatedApplications_Course_by_pk_Ticket {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
  /**
   * An array relationship
   */
  TicketOptions: RatedApplications_Course_by_pk_Ticket_TicketOptions[];
}

export interface RatedApplications_Course_by_pk_ToAccept_TicketAddons {
  __typename: "CourseEnrollmentTicketAddon";
  id: number;
  orderId: number;
  ticketOptionId: number;
}

export interface RatedApplications_Course_by_pk_ToAccept_User {
  __typename: "User";
  id: any;
  /**
   * The user's first name
   */
  firstName: string;
  /**
   * The user's last name
   */
  lastName: string;
}

export interface RatedApplications_Course_by_pk_ToAccept {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * The Order this Ticket was last bought through (ADR 0015).
   */
  orderId: number | null;
  /**
   * The Ticket Tier chosen.
   */
  ticketOptionId: number | null;
  /**
   * An array relationship
   */
  TicketAddons: RatedApplications_Course_by_pk_ToAccept_TicketAddons[];
  /**
   * An object relationship
   */
  User: RatedApplications_Course_by_pk_ToAccept_User;
}

export interface RatedApplications_Course_by_pk_ToDecline {
  __typename: "CourseEnrollment";
  id: number;
}

export interface RatedApplications_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * Participant limit; NULL means no limit (0 or less is stored as NULL)
   */
  maxParticipants: number | null;
  /**
   * An aggregate relationship
   */
  TakenPlaces: RatedApplications_Course_by_pk_TakenPlaces;
  /**
   * An object relationship
   */
  Ticket: RatedApplications_Course_by_pk_Ticket | null;
  /**
   * An array relationship
   */
  ToAccept: RatedApplications_Course_by_pk_ToAccept[];
  /**
   * An array relationship
   */
  ToDecline: RatedApplications_Course_by_pk_ToDecline[];
}

export interface RatedApplications {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: RatedApplications_Course_by_pk | null;
}

export interface RatedApplicationsVariables {
  courseId: number;
}
