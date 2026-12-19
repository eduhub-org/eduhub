/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: DecideEventAnnouncement
// ====================================================

export interface DecideEventAnnouncement_decideEventAnnouncement {
  __typename: "DecideEventAnnouncementResult";
  success: boolean;
  error: string | null;
  messageKey: string | null;
  status: string | null;
}

export interface DecideEventAnnouncement {
  decideEventAnnouncement: DecideEventAnnouncement_decideEventAnnouncement;
}

export interface DecideEventAnnouncementVariables {
  eventAnnouncementId: number;
  decision: string;
  intro?: string | null;
}
