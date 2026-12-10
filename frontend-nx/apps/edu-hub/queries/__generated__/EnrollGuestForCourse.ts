/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: EnrollGuestForCourse
// ====================================================

export interface EnrollGuestForCourse_enrollGuestForCourse {
  __typename: "EnrollGuestForCourseResult";
  success: boolean;
  error: string | null;
  messageKey: string | null;
  userId: any | null;
  /**
   * The address belonged to an account, which was enrolled instead.
   */
  existingAccount: boolean | null;
  /**
   * The address belonged to an existing guest record, which was enrolled.
   */
  existingGuest: boolean | null;
  /**
   * The person already held a place; nothing was changed.
   */
  alreadyEnrolled: boolean | null;
}

export interface EnrollGuestForCourse {
  /**
   * An organizer enrolls a guest without an account directly (ADR 0010). Creates a GUEST User unless the address already has a user, and a CONFIRMED enrollment, whose trigger sends the guest an information mail. No double opt-in, no newsletter, independent of guestRegistrationEnabled. Authorization is in the handler (admins, the course's instructors, org admins whose grant covers the program type), because it queries with the admin secret.
   */
  enrollGuestForCourse: EnrollGuestForCourse_enrollGuestForCourse;
}

export interface EnrollGuestForCourseVariables {
  courseId: number;
  firstName: string;
  lastName: string;
  email: string;
  organizationName?: string | null;
}
