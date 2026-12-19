/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: PostEventAnnouncementCancellation
// ====================================================

export interface PostEventAnnouncementCancellation_postEventAnnouncementCancellation {
  __typename: "PostEventAnnouncementCancellationResult";
  success: boolean;
  error: string | null;
  messageKey: string | null;
}

export interface PostEventAnnouncementCancellation {
  /**
   * Posts the fixed-template cancellation notice in the thread of a posted Event Announcement whose Event was unpublished, once (issue 2350). Admins only.
   */
  postEventAnnouncementCancellation: PostEventAnnouncementCancellation_postEventAnnouncementCancellation;
}

export interface PostEventAnnouncementCancellationVariables {
  eventAnnouncementId: number;
}
