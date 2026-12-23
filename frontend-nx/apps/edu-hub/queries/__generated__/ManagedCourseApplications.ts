/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { CourseEnrollment_bool_exp, CourseEnrollment_order_by, CourseRegistrationType_enum, TicketOptionKind_enum, CourseEnrollmentStatus_enum, InvoiceStatus_enum, MotivationRating_enum, UserStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: ManagedCourseApplications
// ====================================================

export interface ManagedCourseApplications_Course_by_pk_Ticket_TicketOptions {
  __typename: "TicketOption";
  id: number;
  kind: TicketOptionKind_enum;
  name: string;
}

export interface ManagedCourseApplications_Course_by_pk_Ticket_TicketQuestions {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  sortOrder: number;
}

export interface ManagedCourseApplications_Course_by_pk_Ticket {
  __typename: "Ticket";
  id: number;
  /**
   * An array relationship
   */
  TicketOptions: ManagedCourseApplications_Course_by_pk_Ticket_TicketOptions[];
  /**
   * An array relationship
   */
  TicketQuestions: ManagedCourseApplications_Course_by_pk_Ticket_TicketQuestions[];
}

export interface ManagedCourseApplications_Course_by_pk_TakenPlaces_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_TakenPlaces {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_TakenPlaces_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_WaitlistOrder {
  __typename: "CourseEnrollment";
  id: number;
}

export interface ManagedCourseApplications_Course_by_pk_Program {
  __typename: "Program";
  id: number;
  /**
   * Default Formbricks survey URL for course enrollments/applications. Courses can override this with their own formbricksEnrollmentSurveyUrl.
   */
  defaultFormbricksEnrollmentSurveyUrl: string | null;
}

export interface ManagedCourseApplications_Course_by_pk_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_Invoices {
  __typename: "Invoice";
  id: number;
  /**
   * Invoice lifecycle status. Synced from Stripe webhooks
   */
  status: InvoiceStatus_enum;
  /**
   * Stripe-hosted invoice page URL
   */
  stripeHostedInvoiceUrl: string | null;
  /**
   * Stripe-hosted PDF download URL
   */
  stripeInvoicePdfUrl: string | null;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_TicketAddons {
  __typename: "CourseEnrollmentTicketAddon";
  id: number;
  orderId: number;
  ticketOptionId: number;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_Organization {
  __typename: "Organization";
  id: number;
  name: string;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * The title of the program
   */
  title: string;
  /**
   * The 6 letter short title for the program.
   */
  shortTitle: string | null;
  /**
   * The first day a course lecture can possibly be in this program.
   */
  lectureStart: any | null;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * The number of ECTS of the course (only editable by an admin user))
   */
  ects: string;
  /**
   * An object relationship
   */
  Program: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_Course_Program;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_AttendanceStats {
  __typename: "CourseEnrollmentAttendanceStats";
  attendedSessions: number | null;
  totalSessions: number | null;
  pastSessions: number | null;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * The users current enrollment status to this course
   */
  status: CourseEnrollmentStatus_enum;
  /**
   * The ID of the course of this enrollment from the given user
   */
  courseId: number;
  created_at: any | null;
  /**
   * URL to the file containing the user's achievement certificate (if he obtained one)
   */
  achievementCertificateURL: string | null;
  /**
   * An object relationship
   */
  Course: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_Course;
  /**
   * An object relationship
   */
  AttendanceStats: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments_AttendanceStats | null;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_User {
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
   * The user's profile picture
   */
  picture: string | null;
  /**
   * A link to an external profile, for example in LinkedIn or Xing
   */
  externalProfile: string | null;
  /**
   * The user's postal/zip code
   */
  zipCode: string | null;
  /**
   * The user's country of residence
   */
  country: string | null;
  /**
   * An object relationship
   */
  Organization: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_Organization | null;
  /**
   * An array relationship
   */
  CourseEnrollments: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User_CourseEnrollments[];
  /**
   * Current user status
   */
  status: UserStatus_enum;
  /**
   * Free-text organization the user belongs to, e.g. entered during guest registration. Used when no organizationId is set.
   */
  organizationName: string | null;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments {
  __typename: "CourseEnrollment";
  /**
   * The ID of the user that enrolled for the given course
   */
  userId: any;
  /**
   * The ID of the course of this enrollment from the given user
   */
  courseId: number;
  /**
   * The last day a user can confirm his/her invitation to the given course
   */
  invitationExpirationDate: any | null;
  id: number;
  created_at: any | null;
  /**
   * The users current enrollment status to this course
   */
  status: CourseEnrollmentStatus_enum;
  /**
   * Preview enrollment an instructor or admin created on their own course to see the participant view. Never counted, listed, exported, certified or mailed about.
   */
  isTest: boolean;
  /**
   * Organization paying for this enrollment (B2B). NULL means the enrolling user pays personally (B2C)
   */
  billingOrganizationId: number | null;
  /**
   * URL to the file containing the user's achievement certificate (if he obtained one)
   */
  achievementCertificateURL: string | null;
  /**
   * URL to the file containing the user's attendance certificate (if he obtained one)
   */
  attendanceCertificateURL: string | null;
  /**
   * An array relationship
   */
  Invoices: ManagedCourseApplications_Course_by_pk_CourseEnrollments_Invoices[];
  /**
   * The text of the user's motivation letter
   */
  motivationLetter: string;
  /**
   * Rating that the user's motivation letter received from the course instructor
   */
  motivationRating: MotivationRating_enum;
  /**
   * When the participant asked the organizer to cancel this paid enrollment. Set once, server time; cleared when they register again.
   */
  cancellationRequestedAt: any | null;
  /**
   * Optional reason the participant gave with their cancellation request.
   */
  cancellationRequestReason: string | null;
  /**
   * Stored application questionnaire response. The "provider" key names the questionnaire tool (currently "formbricks"), "formatVersion" the JSON layout. Filled on demand from the applications tab and nightly by the sync_formbricks_responses cron. NULL = not fetched yet.
   */
  questionnaireResponse: any | null;
  /**
   * When the applicant withdrew their application with payment themselves. Null when an organizer cancelled, and once the status is no longer CANCELLED. Written by the node functions only.
   */
  withdrawnAt: any | null;
  /**
   * Whether this is an unfinished checkout of an application with payment
   */
  isUnpaidApplication: boolean | null;
  /**
   * Gross cents of this registration's failed refunds; null when none failed
   */
  failedRefundAmount: number | null;
  /**
   * The part of failedRefundAmount that can be tried again (retryRefund); null when none can
   */
  refundToRetryAmount: number | null;
  /**
   * The Order this Ticket was last bought through (ADR 0015).
   */
  orderId: number | null;
  /**
   * The Ticket Tier chosen.
   */
  ticketOptionId: number | null;
  /**
   * Answers to the Ticket Questions by question id: text, a choice, a list of choices or true (ADR 0015).
   */
  ticketAnswers: any;
  /**
   * An array relationship
   */
  TicketAddons: ManagedCourseApplications_Course_by_pk_CourseEnrollments_TicketAddons[];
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
  User: ManagedCourseApplications_Course_by_pk_CourseEnrollments_User;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_aggregate_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_CourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_CourseEnrollments_aggregate_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_TotalCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_TotalCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_TotalCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_ApprovedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_ApprovedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_ApprovedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_InvitedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_InvitedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_InvitedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_ConfirmedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_ConfirmedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_ConfirmedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_RejectedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_RejectedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_RejectedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_ExpiredCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_ExpiredCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_ExpiredCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_AbortedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_AbortedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_AbortedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_GuestCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_GuestCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_GuestCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_PendingCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_PendingCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_PendingCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_WaitlistedCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_WaitlistedCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_WaitlistedCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk_CancelledCourseEnrollments_aggregate {
  __typename: "CourseEnrollment_aggregate_fields";
  count: number;
}

export interface ManagedCourseApplications_Course_by_pk_CancelledCourseEnrollments {
  __typename: "CourseEnrollment_aggregate";
  aggregate: ManagedCourseApplications_Course_by_pk_CancelledCourseEnrollments_aggregate | null;
}

export interface ManagedCourseApplications_Course_by_pk {
  __typename: "Course";
  id: number;
  registrationType: CourseRegistrationType_enum | null;
  /**
   * Whether visitors without an account may register for this course/event with just name and email. Only honoured for courses in a Program of type EVENTS with a direct registration type.
   */
  guestRegistrationEnabled: boolean;
  matrixRoomId: string | null;
  /**
   * Participant limit; NULL means no limit (0 or less is stored as NULL)
   */
  maxParticipants: number | null;
  /**
   * An object relationship
   */
  Ticket: ManagedCourseApplications_Course_by_pk_Ticket | null;
  /**
   * An aggregate relationship
   */
  TakenPlaces: ManagedCourseApplications_Course_by_pk_TakenPlaces;
  /**
   * An array relationship
   */
  WaitlistOrder: ManagedCourseApplications_Course_by_pk_WaitlistOrder[];
  /**
   * Full URL to the Formbricks survey for course enrollment/application (for iframe embedding). Overrides program default if set.
   */
  formbricksEnrollmentSurveyUrl: string | null;
  /**
   * An object relationship
   */
  Program: ManagedCourseApplications_Course_by_pk_Program;
  /**
   * An array relationship
   */
  Sessions: ManagedCourseApplications_Course_by_pk_Sessions[];
  /**
   * An array relationship
   */
  CourseEnrollments: ManagedCourseApplications_Course_by_pk_CourseEnrollments[];
  /**
   * An aggregate relationship
   */
  CourseEnrollments_aggregate: ManagedCourseApplications_Course_by_pk_CourseEnrollments_aggregate;
  /**
   * An aggregate relationship
   */
  TotalCourseEnrollments: ManagedCourseApplications_Course_by_pk_TotalCourseEnrollments;
  /**
   * An aggregate relationship
   */
  ApprovedCourseEnrollments: ManagedCourseApplications_Course_by_pk_ApprovedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  InvitedCourseEnrollments: ManagedCourseApplications_Course_by_pk_InvitedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  ConfirmedCourseEnrollments: ManagedCourseApplications_Course_by_pk_ConfirmedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  RejectedCourseEnrollments: ManagedCourseApplications_Course_by_pk_RejectedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  ExpiredCourseEnrollments: ManagedCourseApplications_Course_by_pk_ExpiredCourseEnrollments;
  /**
   * An aggregate relationship
   */
  AbortedCourseEnrollments: ManagedCourseApplications_Course_by_pk_AbortedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  GuestCourseEnrollments: ManagedCourseApplications_Course_by_pk_GuestCourseEnrollments;
  /**
   * An aggregate relationship
   */
  PendingCourseEnrollments: ManagedCourseApplications_Course_by_pk_PendingCourseEnrollments;
  /**
   * An aggregate relationship
   */
  WaitlistedCourseEnrollments: ManagedCourseApplications_Course_by_pk_WaitlistedCourseEnrollments;
  /**
   * An aggregate relationship
   */
  CancelledCourseEnrollments: ManagedCourseApplications_Course_by_pk_CancelledCourseEnrollments;
}

export interface ManagedCourseApplications {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: ManagedCourseApplications_Course_by_pk | null;
}

export interface ManagedCourseApplicationsVariables {
  id: number;
  limit?: number | null;
  offset?: number | null;
  filter?: CourseEnrollment_bool_exp | null;
  order_by?: CourseEnrollment_order_by[] | null;
  expirationCutoff: any;
}
