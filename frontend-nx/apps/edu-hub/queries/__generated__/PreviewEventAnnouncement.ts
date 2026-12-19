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
  formattedBody: string | null;
}

export interface PreviewEventAnnouncement {
  previewEventAnnouncement: PreviewEventAnnouncement_previewEventAnnouncement;
}

export interface PreviewEventAnnouncementVariables {
  eventAnnouncementId: number;
  intro?: string | null;
}
