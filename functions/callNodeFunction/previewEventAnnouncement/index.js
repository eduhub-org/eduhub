import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';
import {
  EVENT_ANNOUNCEMENT_COURSE_FIELDS,
  announcementIntro,
  renderEventAnnouncement,
} from '../lib/eventAnnouncement.js';

const GET_ANNOUNCEMENT = gql`
  query EventAnnouncementForPreview($id: Int!) {
    EventAnnouncement_by_pk(id: $id) {
      id
      generatedIntro
      editedIntro
      Course {
        ${EVENT_ANNOUNCEMENT_COURSE_FIELDS}
      }
    }
  }
`;

/**
 * The full Event Announcement as it would be posted now (#2347): the intro of
 * the draft plus the facts from the Event's current data, rendered with the
 * same template the post uses. For the News drafts page; admins only (the
 * action has no other role). An `intro` in the input is rendered instead of
 * the stored one, so an Approver sees their edit before deciding (#2348).
 */
export default async function previewEventAnnouncement(req, logger) {
  const { eventAnnouncementId: id, intro } = req.body?.input ?? {};
  let row;
  try {
    row = (await createHasuraClient().request(GET_ANNOUNCEMENT, { id }))?.EventAnnouncement_by_pk;
  } catch (error) {
    logger.error(`Reading Event Announcement ${id} for the preview failed`, { error: error.message });
    return { success: false, messageKey: 'EVENT_ANNOUNCEMENT_PREVIEW_FAILED', error: 'Reading the announcement failed' };
  }
  if (!row?.Course) {
    logger.warn(`Event Announcement ${id} not found for the preview`);
    return { success: false, messageKey: 'EVENT_ANNOUNCEMENT_NOT_FOUND', error: 'Event Announcement not found' };
  }
  const { body, formattedBody } = renderEventAnnouncement(row.Course, intro?.trim() || announcementIntro(row), {
    frontendUrl: config.frontendUrl(),
  });
  return { success: true, body, formattedBody };
}
