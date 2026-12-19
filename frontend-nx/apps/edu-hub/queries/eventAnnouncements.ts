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
      Course {
        id
        title
      }
    }
  }
`;

/** The full announcement as it would be posted now, rendered by the posting template. */
export const PREVIEW_EVENT_ANNOUNCEMENT = gql`
  query PreviewEventAnnouncement($eventAnnouncementId: Int!) {
    previewEventAnnouncement(eventAnnouncementId: $eventAnnouncementId) {
      success
      error
      formattedBody
    }
  }
`;
