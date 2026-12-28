/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: CreatePaidEnrollment
// ====================================================

export interface CreatePaidEnrollment_createPaidEnrollment {
  __typename: "CreatePaidEnrollmentResult";
  success: boolean;
  error: string | null;
  messageKey: string | null;
  enrollmentId: number | null;
}

export interface CreatePaidEnrollment {
  /**
   * Creates the enrollment whose base price is paid next, on a paid course without a Ticket
   */
  createPaidEnrollment: CreatePaidEnrollment_createPaidEnrollment;
}

export interface CreatePaidEnrollmentVariables {
  courseId: number;
  userId: any;
  motivationLetter?: string | null;
}
