/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { EventAnnouncementStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: EventAnnouncementList
// ====================================================

export interface EventAnnouncementList_EventAnnouncement_DecidedByUser {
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

export interface EventAnnouncementList_EventAnnouncement_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * Decides whether the courses of this program can be published or not. (Courses are ony published if the filed publised in the Course table is also set to true.)
   */
  published: boolean;
}

export interface EventAnnouncementList_EventAnnouncement_Course {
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
   * An object relationship
   */
  Program: EventAnnouncementList_EventAnnouncement_Course_Program;
}

export interface EventAnnouncementList_EventAnnouncement {
  __typename: "EventAnnouncement";
  id: number;
  status: EventAnnouncementStatus_enum;
  /**
   * Start of the First Session the draft was made for; a rejected draft returns when it moves.
   */
  firstSessionStart: any;
  /**
   * The 2-3 sentence intro written by the language model.
   */
  generatedIntro: string;
  /**
   * The intro as the Approver edited it; NULL means the generated intro is used.
   */
  editedIntro: string | null;
  /**
   * When the draft was approved or rejected; NULL while it is undecided.
   */
  decidedAt: any | null;
  /**
   * When the announcement was posted in the News Channel.
   */
  postedAt: any | null;
  /**
   * Why the last posting attempt failed (status FAILED); cleared once it is posted.
   */
  postError: string | null;
  /**
   * When the cancellation notice was posted.
   */
  cancellationNoticePostedAt: any | null;
  /**
   * An object relationship
   */
  DecidedByUser: EventAnnouncementList_EventAnnouncement_DecidedByUser | null;
  /**
   * An object relationship
   */
  Course: EventAnnouncementList_EventAnnouncement_Course;
}

export interface EventAnnouncementList {
  /**
   * fetch data from the table: "EventAnnouncement"
   */
  EventAnnouncement: EventAnnouncementList_EventAnnouncement[];
}
