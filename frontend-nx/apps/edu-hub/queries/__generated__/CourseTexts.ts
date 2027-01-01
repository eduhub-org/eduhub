/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: CourseTexts
// ====================================================

export interface CourseTexts_Course {
  __typename: "Course";
  id: number;
  /**
   * Shown below the title on the course page
   */
  tagline: string;
  /**
   * Content of the first course description field
   */
  contentDescriptionField1: string | null;
  /**
   * Content of the second course description field
   */
  contentDescriptionField2: string | null;
}

export interface CourseTexts {
  /**
   * fetch data from the table: "Course"
   */
  Course: CourseTexts_Course[];
}

export interface CourseTextsVariables {
  courseIds: number[];
}
