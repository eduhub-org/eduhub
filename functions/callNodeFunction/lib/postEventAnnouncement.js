import { gql } from 'graphql-request';
import * as config from './config.js';
import { announcementFacts, announcementIntro, renderEventAnnouncement } from './eventAnnouncement.js';
import { newsBotConfig, sendNewsMessage } from './matrixNewsBot.js';

// Applies only while the announcement is still waiting to be posted
// (POSTABLE_STATUSES), so a run and an approval posting at the same time
// record it once.
const RECORD_POST_RESULT = gql`
  mutation RecordEventAnnouncementPostResult($id: Int!, $set: EventAnnouncement_set_input!) {
    update_EventAnnouncement(where: { id: { _eq: $id }, status: { _in: [APPROVED, FAILED] } }, _set: $set) {
      affected_rows
    }
  }
`;

/**
 * The Matrix transaction ID of an announcement's post. The same ID for every
 * attempt, so a run and an approval that post at the same moment, or a retry
 * right after a lost answer, give one message (Synapse answers a repeated
 * transaction with the first event).
 */
export const announcementTxnId = (eventAnnouncementId) => `eduhub-event-announcement-${eventAnnouncementId}`;

/**
 * Posts an APPROVED (or earlier FAILED) Event Announcement in its News Channel
 * room as the News bot (#2349): the approved intro plus the facts from the
 * Event's current data. On success the row becomes POSTED with the Matrix
 * event ID and a snapshot of the posted facts; on failure it becomes FAILED
 * and keeps the error for the News drafts page. Callers check that posting is
 * due (isPostingDue) and that the Event is still announceable.
 *
 * @param {object} options
 * @param {{ id: number, roomId: string, generatedIntro: string, editedIntro?: string | null }} options.row
 * @param {object} options.course Course with EVENT_ANNOUNCEMENT_COURSE_FIELDS
 * @param {{ request: Function }} options.client Hasura client
 * @param {object} options.logger
 * @param {Date} [options.now]
 * @param {AbortSignal} [options.signal] limits the Matrix request
 * @returns {Promise<{ status: 'POSTED' | 'FAILED', matrixEventId?: string, error?: string }>}
 */
export async function postEventAnnouncement({ row, course, client, logger, now = new Date(), signal }) {
  const { body, formattedBody } = renderEventAnnouncement(course, announcementIntro(row), {
    frontendUrl: config.frontendUrl(),
  });

  let matrixEventId;
  try {
    matrixEventId = await sendNewsMessage(newsBotConfig(), {
      roomId: row.roomId,
      body,
      formattedBody,
      txnId: announcementTxnId(row.id),
      signal,
    });
  } catch (error) {
    logger.error(`Event Announcements: announcement ${row.id} for course ${course.id} not posted`, {
      error: error.message,
    });
    try {
      await client.request(RECORD_POST_RESULT, { id: row.id, set: { status: 'FAILED', postError: error.message } });
    } catch (markError) {
      logger.error(`Event Announcements: announcement ${row.id} not marked as failed`, { error: markError.message });
    }
    return { status: 'FAILED', error: error.message };
  }

  try {
    const recorded = (
      await client.request(RECORD_POST_RESULT, {
        id: row.id,
        set: {
          status: 'POSTED',
          matrixEventId,
          postedAt: now.toISOString(),
          postedFacts: announcementFacts(course),
          postError: null,
        },
      })
    )?.update_EventAnnouncement?.affected_rows;
    // 0: a parallel attempt recorded it first; the shared transaction ID gave both the same event.
    if (!recorded) logger.info(`Event Announcements: announcement ${row.id} was already recorded as posted`);
  } catch (error) {
    // The message is in the room, but the row still says APPROVED. A retry
    // soon after reuses the transaction ID and gets the same event back; a
    // retry on a later day would post again, so this needs a look.
    logger.error(
      `Event Announcements: announcement ${row.id} was posted as ${matrixEventId} but not recorded; set it to POSTED by hand`,
      { error: error.message }
    );
  }
  logger.info(`Event Announcements: posted announcement ${row.id} for course ${course.id} as ${matrixEventId}`);
  return { status: 'POSTED', matrixEventId };
}
