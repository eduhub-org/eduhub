/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: DegreeCourses
// ====================================================

export interface DegreeCourses_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * Organization that owns the program. References Organization.id (0 = platform default)
   */
  organizationId: number;
}

export interface DegreeCourses_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * An object relationship
   */
  Program: DegreeCourses_Course_Program;
}

export interface DegreeCourses {
  /**
   * fetch data from the table: "Course"
   */
  Course: DegreeCourses_Course[];
}
