/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { Weekday_enum, CourseRegistrationType_enum, LocationOption_enum, OrganizationType_enum, CourseEnrollmentStatus_enum, InvoiceStatus_enum, AttendanceStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: CourseWithEnrollment
// ====================================================

export interface CourseWithEnrollment_Course_by_pk_SourceSession_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * Decides whether the course is published for all users or not.
   */
  published: boolean;
}

export interface CourseWithEnrollment_Course_by_pk_SourceSession {
  __typename: "Session";
  id: number;
  /**
   * The title of the session
   */
  title: string;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
  /**
   * An object relationship
   */
  Course: CourseWithEnrollment_Course_by_pk_SourceSession_Course | null;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_CourseLocation_OnlineMeetingLink {
  __typename: "OnlineMeetingLink";
  id: number;
  url: string;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_CourseLocation {
  __typename: "CourseLocation";
  id: number;
  /**
   * Either 'ONLINE' or one of the possible given offline locations
   */
  locationOption: LocationOption_enum | null;
  /**
   * Will be used as default for any new session address.
   */
  defaultSessionAddress: string | null;
  /**
   * References a LocationAddress that serves as the default for sessions in this course location. Replaces the legacy text-based defaultSessionAddress field.
   */
  defaultSessionAddressId: number | null;
  /**
   * An object relationship
   */
  OnlineMeetingLink: CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_CourseLocation_OnlineMeetingLink | null;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_OnlineMeetingLink {
  __typename: "OnlineMeetingLink";
  id: number;
  url: string;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses {
  __typename: "SessionAddress";
  id: number;
  /**
   * Where the session will take place; might be an offline or online location which is provided according to the provided type
   */
  address: string;
  /**
   * Foreign key to LocationAddress. Replaces the free-text address field with a structured address reference. Nullable during migration period.
   */
  locationAddressId: number | null;
  /**
   * Location option of a program session address (course session addresses use courseLocationId instead)
   */
  locationOption: LocationOption_enum | null;
  /**
   * An object relationship
   */
  CourseLocation: CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_CourseLocation | null;
  /**
   * An object relationship
   */
  OnlineMeetingLink: CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses_OnlineMeetingLink | null;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionSpeakers_User {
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
   * The user's profile picture
   */
  picture: string | null;
  /**
   * A link to an external profile, for example in LinkedIn or Xing
   */
  externalProfile: string | null;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_SessionSpeakers {
  __typename: "SessionSpeaker";
  id: number;
  /**
   * An object relationship
   */
  User: CourseWithEnrollment_Course_by_pk_Sessions_SessionSpeakers_User;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions_Attendances {
  __typename: "Attendance";
  id: number;
  /**
   * The attendance status: MISSED for a user registered for the session but not recorded (or recognized), otherwise ATTENDED
   */
  status: AttendanceStatus_enum;
  /**
   * The source that provided the recorded names of the attendees.
   */
  source: string;
  updated_at: any | null;
}

export interface CourseWithEnrollment_Course_by_pk_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the end of the session
   */
  endDateTime: any;
  /**
   * The ID of the course the session belongs to
   */
  courseId: number | null;
  /**
   * A description of the session
   */
  description: string;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
  /**
   * The title of the session
   */
  title: string;
  /**
   * If false, attendance is tracked but does not count toward passing (maxMissedSessions) or certificates
   */
  isMandatory: boolean;
  /**
   * Set for program-wide sessions (courseId is then NULL); shown in every course of the program
   */
  programId: number | null;
  /**
   * An array relationship
   */
  SessionAddresses: CourseWithEnrollment_Course_by_pk_Sessions_SessionAddresses[];
  /**
   * An array relationship
   */
  SessionSpeakers: CourseWithEnrollment_Course_by_pk_Sessions_SessionSpeakers[];
  /**
   * An array relationship
   */
  Attendances: CourseWithEnrollment_Course_by_pk_Sessions_Attendances[];
}

export interface CourseWithEnrollment_Course_by_pk_CourseInstructors_User {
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
   * The user's profile picture
   */
  picture: string | null;
  /**
   * A link to an external profile, for example in LinkedIn or Xing
   */
  externalProfile: string | null;
  /**
   * The user's email address
   */
  email: string;
}

export interface CourseWithEnrollment_Course_by_pk_CourseInstructors {
  __typename: "CourseInstructor";
  id: number;
  /**
   * An object relationship
   */
  User: CourseWithEnrollment_Course_by_pk_CourseInstructors_User;
}

export interface CourseWithEnrollment_Course_by_pk_CourseLocations_OnlineMeetingLink {
  __typename: "OnlineMeetingLink";
  id: number;
  url: string;
}

export interface CourseWithEnrollment_Course_by_pk_CourseLocations {
  __typename: "CourseLocation";
  id: number;
  /**
   * Will be used as default for any new session address.
   */
  defaultSessionAddress: string | null;
  /**
   * Either 'ONLINE' or one of the possible given offline locations
   */
  locationOption: LocationOption_enum | null;
  /**
   * An object relationship
   */
  OnlineMeetingLink: CourseWithEnrollment_Course_by_pk_CourseLocations_OnlineMeetingLink | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Organization {
  __typename: "Organization";
  id: number;
  name: string;
  /**
   * Short organization newsletter description shown to participants in onboarding and profile preferences.
   */
  newsletterDescription: string | null;
  /**
   * Newsletter provider for this organization. Currently only GHOST is supported.
   */
  newsletterProvider: string;
  /**
   * Optional custom newsletter label shown in participant-facing UIs.
   */
  ghostNewsletterLabel: string | null;
  /**
   * Whether Ghost double opt-in should be used for this organization newsletter.
   */
  ghostNewsletterDoubleOptInEnabled: boolean;
  /**
   * A computed field, executes function "organization_has_ghost_newsletter_configured"
   */
  hasGhostNewsletterConfigured: boolean | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_CourseLocation_OnlineMeetingLink {
  __typename: "OnlineMeetingLink";
  id: number;
  url: string;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_CourseLocation {
  __typename: "CourseLocation";
  id: number;
  /**
   * Either 'ONLINE' or one of the possible given offline locations
   */
  locationOption: LocationOption_enum | null;
  /**
   * Will be used as default for any new session address.
   */
  defaultSessionAddress: string | null;
  /**
   * References a LocationAddress that serves as the default for sessions in this course location. Replaces the legacy text-based defaultSessionAddress field.
   */
  defaultSessionAddressId: number | null;
  /**
   * An object relationship
   */
  OnlineMeetingLink: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_CourseLocation_OnlineMeetingLink | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_OnlineMeetingLink {
  __typename: "OnlineMeetingLink";
  id: number;
  url: string;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses {
  __typename: "SessionAddress";
  id: number;
  /**
   * Where the session will take place; might be an offline or online location which is provided according to the provided type
   */
  address: string;
  /**
   * Foreign key to LocationAddress. Replaces the free-text address field with a structured address reference. Nullable during migration period.
   */
  locationAddressId: number | null;
  /**
   * Location option of a program session address (course session addresses use courseLocationId instead)
   */
  locationOption: LocationOption_enum | null;
  /**
   * An object relationship
   */
  CourseLocation: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_CourseLocation | null;
  /**
   * An object relationship
   */
  OnlineMeetingLink: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses_OnlineMeetingLink | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionSpeakers_User {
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
   * The user's profile picture
   */
  picture: string | null;
  /**
   * A link to an external profile, for example in LinkedIn or Xing
   */
  externalProfile: string | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionSpeakers {
  __typename: "SessionSpeaker";
  id: number;
  /**
   * An object relationship
   */
  User: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionSpeakers_User;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions_Attendances {
  __typename: "Attendance";
  id: number;
  /**
   * The attendance status: MISSED for a user registered for the session but not recorded (or recognized), otherwise ATTENDED
   */
  status: AttendanceStatus_enum;
  /**
   * The source that provided the recorded names of the attendees.
   */
  source: string;
  updated_at: any | null;
}

export interface CourseWithEnrollment_Course_by_pk_Program_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the end of the session
   */
  endDateTime: any;
  /**
   * The ID of the course the session belongs to
   */
  courseId: number | null;
  /**
   * A description of the session
   */
  description: string;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
  /**
   * The title of the session
   */
  title: string;
  /**
   * If false, attendance is tracked but does not count toward passing (maxMissedSessions) or certificates
   */
  isMandatory: boolean;
  /**
   * Set for program-wide sessions (courseId is then NULL); shown in every course of the program
   */
  programId: number | null;
  /**
   * An array relationship
   */
  SessionAddresses: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionAddresses[];
  /**
   * An array relationship
   */
  SessionSpeakers: CourseWithEnrollment_Course_by_pk_Program_Sessions_SessionSpeakers[];
  /**
   * An array relationship
   */
  Attendances: CourseWithEnrollment_Course_by_pk_Program_Sessions_Attendances[];
}

export interface CourseWithEnrollment_Course_by_pk_Program {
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
  /**
   * The last day a course lecture can possibly be in this program.
   */
  lectureEnd: any | null;
  /**
   * The default application deadline for a course. It can be changed on the course level.
   */
  defaultApplicationEnd: any | null;
  /**
   * Controls whether course tiles should show an extended application period banner after the program deadline has passed while individual course deadlines are still open.
   */
  showExtendedApplicationPeriodBanner: boolean;
  /**
   * The deadline for the achievement record uploads.
   */
  achievementRecordUploadDeadline: any | null;
  /**
   * Program-wide default for the project submission deadline. Used when a course does not set its own Course.projectSubmissionDeadline. Backfilled from the deprecated Program.achievementRecordUploadDeadline column, which will be dropped in Step 2.
   */
  defaultProjectSubmissionDeadline: any | null;
  /**
   * Default Project.type value applied to projects that originate in courses of this program. Students never pick the type; it is finalized by the instructor at the PROPOSED to ONGOING transition.
   */
  defaultProjectType: string | null;
  /**
   * Default value for Course.projectProposalsEnabled within this program. Controls whether course participants can propose new projects when the course also has achievementCertificatePossible enabled.
   */
  projectProposalsEnabledByDefault: boolean;
  /**
   * Decides whether the courses of this program can be published or not. (Courses are ony published if the filed publised in the Course table is also set to true.)
   */
  published: boolean;
  type: string;
  /**
   * Default Formbricks survey URL for course enrollments/applications. Courses can override this with their own formbricksEnrollmentSurveyUrl.
   */
  defaultFormbricksEnrollmentSurveyUrl: string | null;
  /**
   * The day the application for all courses of the program start.
   */
  applicationStart: any | null;
  /**
   * An object relationship
   */
  Organization: CourseWithEnrollment_Course_by_pk_Program_Organization;
  /**
   * An array relationship
   */
  Sessions: CourseWithEnrollment_Course_by_pk_Program_Sessions[];
}

export interface CourseWithEnrollment_Course_by_pk_CourseGroups_CourseGroupOption {
  __typename: "CourseGroupOption";
  id: number;
  title: string;
  order: number;
}

export interface CourseWithEnrollment_Course_by_pk_CourseGroups {
  __typename: "CourseGroup";
  id: number;
  /**
   * An object relationship
   */
  CourseGroupOption: CourseWithEnrollment_Course_by_pk_CourseGroups_CourseGroupOption;
}

export interface CourseWithEnrollment_Course_by_pk_DegreeCourses_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * Decides whether the courses of this program can be published or not. (Courses are ony published if the filed publised in the Course table is also set to true.)
   */
  published: boolean;
}

export interface CourseWithEnrollment_Course_by_pk_DegreeCourses_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * Decides whether the course is published for all users or not.
   */
  published: boolean;
  /**
   * The number of ECTS of the course (only editable by an admin user))
   */
  ects: string;
  /**
   * An object relationship
   */
  Program: CourseWithEnrollment_Course_by_pk_DegreeCourses_Course_Program;
}

export interface CourseWithEnrollment_Course_by_pk_DegreeCourses {
  __typename: "CourseDegree";
  id: number;
  /**
   * ID of the course which is assigned to a degree
   */
  courseId: number;
  /**
   * An object relationship
   */
  Course: CourseWithEnrollment_Course_by_pk_DegreeCourses_Course;
}

export interface CourseWithEnrollment_Course_by_pk_CourseFundingOrganizations_Organization {
  __typename: "Organization";
  id: number;
  name: string;
  description: string | null;
  type: OrganizationType_enum;
  /**
   * Path to the organization logo image file
   */
  logo: string | null;
}

export interface CourseWithEnrollment_Course_by_pk_CourseFundingOrganizations {
  __typename: "CourseFundingOrganization";
  id: number;
  /**
   * An object relationship
   */
  Organization: CourseWithEnrollment_Course_by_pk_CourseFundingOrganizations_Organization;
}

export interface CourseWithEnrollment_Course_by_pk_CourseAddonMappings {
  __typename: "CourseAddonMapping";
  id: number;
  description: string;
  /**
   * Admin-validated price (in cents), can override extracted price
   */
  validatedPrice: number;
  currency: string;
}

export interface CourseWithEnrollment_Course_by_pk_Ticket_TicketOptions {
  __typename: "TicketOption";
  id: number;
  name: string;
  price: number;
}

export interface CourseWithEnrollment_Course_by_pk_Ticket {
  __typename: "Ticket";
  id: number;
  /**
   * An array relationship
   */
  TicketOptions: CourseWithEnrollment_Course_by_pk_Ticket_TicketOptions[];
}

export interface CourseWithEnrollment_Course_by_pk_CourseEnrollments_Invoices {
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

export interface CourseWithEnrollment_Course_by_pk_CourseEnrollments_TicketAddons {
  __typename: "CourseEnrollmentTicketAddon";
  id: number;
  orderId: number;
  /**
   * Price of the add-on when bought, cents, gross.
   */
  priceAtPurchase: number;
}

export interface CourseWithEnrollment_Course_by_pk_CourseEnrollments {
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
  Invoices: CourseWithEnrollment_Course_by_pk_CourseEnrollments_Invoices[];
  /**
   * When the participant asked the organizer to cancel this paid enrollment. Set once, server time; cleared when they register again.
   */
  cancellationRequestedAt: any | null;
  /**
   * Whether money was taken for this enrollment, also when someone else bought its Ticket
   */
  isPaid: boolean | null;
  /**
   * Whether this is an unfinished checkout of an application with payment
   */
  isUnpaidApplication: boolean | null;
  /**
   * When the applicant withdrew their application with payment themselves. Says something only while the status is CANCELLED; null when an organizer cancelled. Written by the node functions only.
   */
  withdrawnAt: any | null;
  /**
   * The Order this Ticket was last bought through (ADR 0015).
   */
  orderId: number | null;
  /**
   * Price of the chosen tier when bought, cents, gross.
   */
  priceAtPurchase: number | null;
  /**
   * An array relationship
   */
  TicketAddons: CourseWithEnrollment_Course_by_pk_CourseEnrollments_TicketAddons[];
}

export interface CourseWithEnrollment_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * The number of ECTS of the course (only editable by an admin user))
   */
  ects: string;
  /**
   * Minimum number of ECTS a participant must have collected from this degree's member courses (CourseDegree.degreeCourseId = this course) before a degree certificate can be generated. Only member enrollments carrying an achievementCertificateURL count, matching the DegreeParticipationStats view. Only meaningful for a course whose Program.type = 'DEGREES'. NULL = requirement not checked.
   */
  requiredEcts: any | null;
  /**
   * Shown below the title on the course page
   */
  tagline: string;
  /**
   * The day of the week the course takes place.
   */
  weekDay: Weekday_enum;
  /**
   * Decides whether the course is published for all users or not.
   */
  published: boolean;
  /**
   * Last day before applications are closed. (Set to the program's default value when the course is created.)
   */
  applicationEnd: any;
  /**
   * The cover image for the course
   */
  coverImage: string | null;
  coverImageCredits: string | null;
  /**
   * The language the course is given in.
   */
  language: string | null;
  /**
   * The maximum number of sessions a participant can miss while still receiving a certificate
   */
  maxMissedSessions: number;
  /**
   * The link to the chat of the course (e.g. a mattermost channel)
   */
  chatLink: string | null;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * Indicates whether participants can get an achievement certificate. If the course is offering ECTS, it must be possible to obtain this certificate for the course
   */
  achievementCertificatePossible: boolean;
  /**
   * Indicates whether participants will get a certificate showing the list of attendances (only issued if the did not miss then maxMissedCourses)
   */
  attendanceCertificatePossible: boolean;
  /**
   * Per-course override of Program.projectProposalsEnabledByDefault. When NULL, the program default applies. Only effective when achievementCertificatePossible = true.
   */
  projectProposalsEnabled: boolean | null;
  /**
   * Per-course override for the project submission deadline. When NULL, Program.defaultProjectSubmissionDeadline applies.
   */
  projectSubmissionDeadline: any | null;
  /**
   * Id of the program to which the course belongs.
   */
  programId: number;
  /**
   * Participant limit; NULL means no limit (0 or less is stored as NULL)
   */
  maxParticipants: number | null;
  /**
   * When true the course page states how many of the maxParticipants places are still free. Off by default: the page otherwise shows only how many people are taking part, which says the course is alive without advertising how empty it is.
   */
  showAvailablePlaces: boolean;
  /**
   * A computed field, executes function "course_active_participant_count"
   */
  activeParticipantCount: any | null;
  /**
   * A computed field, executes function "course_public_participant_count"
   */
  publicParticipantCount: any | null;
  /**
   * People on the waitlist of a course (preview enrollments excluded). Free places are reserved for them: new registrations need maxParticipants > active participants + this count.
   */
  waitlistCount: any | null;
  /**
   * An array of texts including the learning goals for the course
   */
  learningGoals: string | null;
  /**
   * Heading of the the first course description field
   */
  headingDescriptionField1: string | null;
  /**
   * Content of the first course description field
   */
  contentDescriptionField1: string | null;
  /**
   * Heading of the the second course description field
   */
  headingDescriptionField2: string | null;
  /**
   * Content of the second course description field
   */
  contentDescriptionField2: string | null;
  /**
   * URL to direct users to an appropriate registration page outside of the application. The internal registration is only used if this field is null.
   */
  externalRegistrationLink: string | null;
  registrationType: CourseRegistrationType_enum | null;
  /**
   * German text replacing the default label of the register/apply button on the course page. Null keeps the label derived from the registration type.
   */
  registrationButtonLabelDe: string | null;
  /**
   * English text replacing the default label of the register/apply button on the course page. Null keeps the label derived from the registration type.
   */
  registrationButtonLabelEn: string | null;
  /**
   * Whether visitors without an account may register for this course/event with just name and email. Only honoured for courses in a Program of type EVENTS with a direct registration type.
   */
  guestRegistrationEnabled: boolean;
  /**
   * Set on an event created from a course session; its session, locations and addresses are kept in sync with that session
   */
  sourceSessionId: number | null;
  /**
   * An object relationship
   */
  SourceSession: CourseWithEnrollment_Course_by_pk_SourceSession | null;
  /**
   * Full URL to the Formbricks survey for course enrollment/application (for iframe embedding). Overrides program default if set.
   */
  formbricksEnrollmentSurveyUrl: string | null;
  /**
   * The time the course starts each week.
   */
  startTime: any | null;
  /**
   * The time the course ends each week.
   */
  endTime: any | null;
  /**
   * An array relationship
   */
  Sessions: CourseWithEnrollment_Course_by_pk_Sessions[];
  /**
   * An array relationship
   */
  CourseInstructors: CourseWithEnrollment_Course_by_pk_CourseInstructors[];
  /**
   * An array relationship
   */
  CourseLocations: CourseWithEnrollment_Course_by_pk_CourseLocations[];
  /**
   * An object relationship
   */
  Program: CourseWithEnrollment_Course_by_pk_Program;
  /**
   * An array relationship
   */
  CourseGroups: CourseWithEnrollment_Course_by_pk_CourseGroups[];
  /**
   * An array relationship
   */
  DegreeCourses: CourseWithEnrollment_Course_by_pk_DegreeCourses[];
  /**
   * An array relationship
   */
  CourseFundingOrganizations: CourseWithEnrollment_Course_by_pk_CourseFundingOrganizations[];
  /**
   * Base price in cents (e.g., 5000 = €50.00)
   */
  basePrice: number | null;
  /**
   * Currency code (EUR, USD, etc.)
   */
  currency: string | null;
  /**
   * An array relationship
   */
  CourseAddonMappings: CourseWithEnrollment_Course_by_pk_CourseAddonMappings[];
  /**
   * An object relationship
   */
  Ticket: CourseWithEnrollment_Course_by_pk_Ticket | null;
  matrixRoomId: string | null;
  /**
   * An array relationship
   */
  CourseEnrollments: CourseWithEnrollment_Course_by_pk_CourseEnrollments[];
}

export interface CourseWithEnrollment {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: CourseWithEnrollment_Course_by_pk | null;
}

export interface CourseWithEnrollmentVariables {
  id: number;
  userId: any;
}
