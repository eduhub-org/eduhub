/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateCourseApplicationEnd
// ====================================================

export interface UpdateCourseApplicationEnd_update_Course_by_pk {
  __typename: "Course";
  id: number;
  /**
   * Last day before applications are closed. (Set to the program's default value when the course is created.)
   */
  applicationEnd: any;
}

export interface UpdateCourseApplicationEnd {
  /**
   * update single row of the table: "Course"
   */
  update_Course_by_pk: UpdateCourseApplicationEnd_update_Course_by_pk | null;
}

export interface UpdateCourseApplicationEndVariables {
  itemId: number;
  value?: any | null;
}
