/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateAnnouncementSettings
// ====================================================

export interface UpdateAnnouncementSettings_update_AppSettings_by_pk {
  __typename: "AppSettings";
  /**
   * Name of the app to which the given settings are applied
   */
  appName: string;
  /**
   * Matrix room ID of the News Channel where Event Announcements are posted. NULL turns Event Announcements off.
   */
  newsChannelRoomId: string | null;
  /**
   * Email addresses of the Approvers, who are told about new Announcement Drafts and decide on them (JSON array of strings).
   */
  announcementApproverEmails: any;
}

export interface UpdateAnnouncementSettings {
  /**
   * update single row of the table: "AppSettings"
   */
  update_AppSettings_by_pk: UpdateAnnouncementSettings_update_AppSettings_by_pk | null;
}

export interface UpdateAnnouncementSettingsVariables {
  appName: string;
  newsChannelRoomId?: string | null;
  announcementApproverEmails: any;
}
