import { gql } from '@apollo/client';

/**
 * Event Announcements (ADR 0014) for the News drafts page; admins only. The
 * daily runEventAnnouncements cron writes the drafts (#2347).
 */

/**
 * Every Event Announcement, latest First Session first. Unpaged on purpose:
 * there is one row per announced Event, a few per week.
 */
export const EVENT_ANNOUNCEMENT_LIST = gql`
  query EventAnnouncementList {
    EventAnnouncement(order_by: [{ firstSessionStart: desc }, { id: desc }]) {
      id
      status
      firstSessionStart
      generatedIntro
      editedIntro
      decidedAt
      postedAt
      postError
      DecidedByUser {
        id
        firstName
        lastName
      }
      Course {
        id
        title
      }
    }
  }
`;

/**
 * The full announcement as it would be posted now, rendered by the posting
 * template. `intro` renders an intro the Approver is still editing.
 */
export const PREVIEW_EVENT_ANNOUNCEMENT = gql`
  query PreviewEventAnnouncement($eventAnnouncementId: Int!, $intro: String) {
    previewEventAnnouncement(eventAnnouncementId: $eventAnnouncementId, intro: $intro) {
      success
      error
      formattedBody
    }
  }
`;

/**
 * Approve or reject an Announcement Draft, optionally with an edited intro
 * (#2348). The first decision counts; a decided draft answers with
 * messageKey EVENT_ANNOUNCEMENT_ALREADY_DECIDED. An approval after the
 * posting time is posted right away (#2349): `status` is then POSTED, or
 * FAILED with the `error`.
 */
export const DECIDE_EVENT_ANNOUNCEMENT = gql`
  mutation DecideEventAnnouncement($eventAnnouncementId: Int!, $decision: String!, $intro: String) {
    decideEventAnnouncement(eventAnnouncementId: $eventAnnouncementId, decision: $decision, intro: $intro) {
      success
      error
      messageKey
      status
    }
  }
`;
