/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateOrganizationAnnounceEvents
// ====================================================

export interface UpdateOrganizationAnnounceEvents_update_Organization_by_pk {
  __typename: "Organization";
  id: number;
  /**
   * Whether this organization's public Events get Event Announcements in the News Channel.
   */
  announceEvents: boolean;
}

export interface UpdateOrganizationAnnounceEvents {
  /**
   * update single row of the table: "Organization"
   */
  update_Organization_by_pk: UpdateOrganizationAnnounceEvents_update_Organization_by_pk | null;
}

export interface UpdateOrganizationAnnounceEventsVariables {
  id: number;
  value: boolean;
}
