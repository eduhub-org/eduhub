/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: PreviewEventAnnouncement
// ====================================================

export interface PreviewEventAnnouncement_previewEventAnnouncement {
  __typename: "PreviewEventAnnouncementResult";
  success: boolean;
  error: string | null;
  /**
   * HTML body of the Event Announcement (Matrix formatted_body)
   */
  formattedBody: string | null;
}

export interface PreviewEventAnnouncement {
  /**
   * The full Event Announcement of a draft, rendered from the Event's current data with the posting template, for the News drafts page (issue 2347). Admins only.
   */
  previewEventAnnouncement: PreviewEventAnnouncement_previewEventAnnouncement;
}

export interface PreviewEventAnnouncementVariables {
  eventAnnouncementId: number;
  intro?: string | null;
}
