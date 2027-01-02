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
  /**
   * The status after the decision
   */
  status: string | null;
}

export interface DecideEventAnnouncement {
  /**
   * An Approver approves or rejects an Announcement Draft and may edit its intro; the first decision counts (issue 2348). An approval after the posting time posts it right away, never within 24 hours of the First Session (issue 2349). Admins only.
   */
  decideEventAnnouncement: DecideEventAnnouncement_decideEventAnnouncement;
}

export interface DecideEventAnnouncementVariables {
  eventAnnouncementId: number;
  decision: string;
  intro?: string | null;
}
