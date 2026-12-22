/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: AcceptApplications
// ====================================================

export interface AcceptApplications_update_CourseEnrollment {
  __typename: "CourseEnrollment_mutation_response";
  /**
   * number of rows affected by the mutation
   */
  affected_rows: number;
}

export interface AcceptApplications {
  /**
   * update data of the table: "CourseEnrollment"
   */
  update_CourseEnrollment: AcceptApplications_update_CourseEnrollment | null;
}

export interface AcceptApplicationsVariables {
  courseId: number;
  enrollmentIds: number[];
}
