/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { EventAnnouncementStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: EventAnnouncementList
// ====================================================

export interface EventAnnouncementList_EventAnnouncement_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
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
