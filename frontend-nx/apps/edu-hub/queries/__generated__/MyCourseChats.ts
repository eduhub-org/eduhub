/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: MyCourseChats
// ====================================================

export interface MyCourseChats_CourseEnrollment_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * The title of the program
   */
  title: string;
  /**
   * The last day a course lecture can possibly be in this program.
   */
  lectureEnd: any | null;
}

export interface MyCourseChats_CourseEnrollment_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  matrixRoomId: string | null;
  /**
   * An object relationship
   */
  Program: MyCourseChats_CourseEnrollment_Course_Program;
}

export interface MyCourseChats_CourseEnrollment {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * An object relationship
   */
  Course: MyCourseChats_CourseEnrollment_Course;
}

export interface MyCourseChats_CourseInstructor_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * The title of the program
   */
  title: string;
  /**
   * The last day a course lecture can possibly be in this program.
   */
  lectureEnd: any | null;
}

export interface MyCourseChats_CourseInstructor_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  matrixRoomId: string | null;
  /**
   * An object relationship
   */
  Program: MyCourseChats_CourseInstructor_Course_Program;
}

export interface MyCourseChats_CourseInstructor {
  __typename: "CourseInstructor";
  id: number;
  /**
   * An object relationship
   */
  Course: MyCourseChats_CourseInstructor_Course;
}

export interface MyCourseChats {
  /**
   * fetch data from the table: "CourseEnrollment"
   */
  CourseEnrollment: MyCourseChats_CourseEnrollment[];
  /**
   * fetch data from the table: "CourseInstructor"
   */
  CourseInstructor: MyCourseChats_CourseInstructor[];
}

export interface MyCourseChatsVariables {
  userId: any;
}
