/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { CourseRegistrationType_enum, TicketOptionKind_enum, TicketQuestionType_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: TicketPurchase
// ====================================================

export interface TicketPurchase_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  registrationType: CourseRegistrationType_enum | null;
  /**
   * Participant limit; NULL means no limit (0 or less is stored as NULL)
   */
  maxParticipants: number | null;
  /**
   * A computed field, executes function "course_active_participant_count"
   */
  activeParticipantCount: any | null;
  /**
   * People on the waitlist of a course (preview enrollments excluded). Free places are reserved for them: new registrations need maxParticipants > active participants + this count.
   */
  waitlistCount: any | null;
}

export interface TicketPurchase_Ticket_TicketOptions {
  __typename: "TicketOption";
  id: number;
  kind: TicketOptionKind_enum;
  name: string;
  description: string;
  price: number;
  capacity: number | null;
  vat: string;
  hidden: boolean;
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

export interface TicketPurchase_Ticket_TicketQuestions {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  type: TicketQuestionType_enum;
  choices: any;
  required: boolean;
  onlyWith: any;
  sortOrder: number;
}

export interface TicketPurchase_Ticket {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
  /**
   * An array relationship
   */
  TicketOptions: TicketPurchase_Ticket_TicketOptions[];
  /**
   * An array relationship
   */
  TicketQuestions: TicketPurchase_Ticket_TicketQuestions[];
}

export interface TicketPurchase {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: TicketPurchase_Course_by_pk | null;
  /**
   * fetch data from the table: "Ticket"
   */
  Ticket: TicketPurchase_Ticket[];
}

export interface TicketPurchaseVariables {
  courseId: number;
}
