/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { CourseEnrollmentStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: ManagedCourseParticipantExport
// ====================================================

export interface ManagedCourseParticipantExport_Course_by_pk_Ticket_TicketOptions {
  __typename: "TicketOption";
  id: number;
  name: string;
}

export interface ManagedCourseParticipantExport_Course_by_pk_Ticket_TicketQuestions {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  sortOrder: number;
}

export interface ManagedCourseParticipantExport_Course_by_pk_Ticket {
  __typename: "Ticket";
  id: number;
  /**
   * An array relationship
   */
  TicketOptions: ManagedCourseParticipantExport_Course_by_pk_Ticket_TicketOptions[];
  /**
   * An array relationship
   */
  TicketQuestions: ManagedCourseParticipantExport_Course_by_pk_Ticket_TicketQuestions[];
}

export interface ManagedCourseParticipantExport_Course_by_pk_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
}

export interface ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments_User_Organization {
  __typename: "Organization";
  id: number;
  name: string;
}

export interface ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments_User {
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
  /**
   * The user's email address
   */
  email: string;
  /**
   * Free-text organization the user belongs to, e.g. entered during guest registration. Used when no organizationId is set.
   */
  organizationName: string | null;
  /**
   * An object relationship
   */
  Organization: ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments_User_Organization | null;
}

export interface ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * The users current enrollment status to this course
   */
  status: CourseEnrollmentStatus_enum;
  /**
   * The Ticket Tier chosen.
   */
  ticketOptionId: number | null;
  /**
   * Answers to the Ticket Questions by question id: text, a choice, a list of choices or true (ADR 0015).
   */
  ticketAnswers: any;
  /**
   * Name of whoever bought this Ticket, when it is not the participant
   */
  buyerName: string | null;
  /**
   * Email of whoever bought this Ticket, when it is not the participant
   */
  buyerEmail: string | null;
  /**
   * An object relationship
   */
  User: ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments_User;
}

export interface ManagedCourseParticipantExport_Course_by_pk_CourseInstructors_User {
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

export interface ManagedCourseParticipantExport_Course_by_pk_CourseInstructors {
  __typename: "CourseInstructor";
  id: number;
  /**
   * An object relationship
   */
  User: ManagedCourseParticipantExport_Course_by_pk_CourseInstructors_User;
}

export interface ManagedCourseParticipantExport_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * An object relationship
   */
  Ticket: ManagedCourseParticipantExport_Course_by_pk_Ticket | null;
  /**
   * An array relationship
   */
  Sessions: ManagedCourseParticipantExport_Course_by_pk_Sessions[];
  /**
   * An array relationship
   */
  CourseEnrollments: ManagedCourseParticipantExport_Course_by_pk_CourseEnrollments[];
  /**
   * An array relationship
   */
  CourseInstructors: ManagedCourseParticipantExport_Course_by_pk_CourseInstructors[];
}

export interface ManagedCourseParticipantExport {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: ManagedCourseParticipantExport_Course_by_pk | null;
}

export interface ManagedCourseParticipantExportVariables {
  id: number;
}
