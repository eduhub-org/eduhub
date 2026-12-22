/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { CourseEnrollmentStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: ApplicationsToDecline
// ====================================================

export interface ApplicationsToDecline_Course_by_pk_CourseEnrollments_User {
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

export interface ApplicationsToDecline_Course_by_pk_CourseEnrollments {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * The users current enrollment status to this course
   */
  status: CourseEnrollmentStatus_enum;
  /**
   * An object relationship
   */
  User: ApplicationsToDecline_Course_by_pk_CourseEnrollments_User;
}

export interface ApplicationsToDecline_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * An array relationship
   */
  CourseEnrollments: ApplicationsToDecline_Course_by_pk_CourseEnrollments[];
}

export interface ApplicationsToDecline {
  /**
   * fetch data from the table: "Course" using primary key columns
   */
  Course_by_pk: ApplicationsToDecline_Course_by_pk | null;
}

export interface ApplicationsToDeclineVariables {
  courseId: number;
  enrollmentIds: number[];
}
