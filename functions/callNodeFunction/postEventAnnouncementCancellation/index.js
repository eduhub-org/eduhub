import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';
import {
  ANNOUNCEABLE_FIELDS,
  EVENT_ANNOUNCEMENT_COURSE_FIELDS,
  isUnpublished,
  renderCancellationNotice,
} from '../lib/eventAnnouncement.js';
import { cancellationTxnId } from '../lib/announcementTxnIds.js';
import { newsBotConfig, sendNewsThreadReply } from '../lib/matrixNewsBot.js';

// Hasura gives the action 30 seconds; the Matrix request gets the most of it.
const POST_TIMEOUT_MS = 20_000;

const GET_ANNOUNCEMENT = gql`
  query EventAnnouncementForCancellation($id: Int!) {
    EventAnnouncement_by_pk(id: $id) {
      id
      roomId
      status
      matrixEventId
      cancellationNoticeMatrixEventId
      Course {
        ${EVENT_ANNOUNCEMENT_COURSE_FIELDS}
        ${ANNOUNCEABLE_FIELDS}
      }
    }
  }
`;

// Only the first notice is recorded.
const RECORD_NOTICE = gql`
  mutation RecordEventAnnouncementCancellation($id: Int!, $set: EventAnnouncement_set_input!) {
    update_EventAnnouncement(
      where: { id: { _eq: $id }, status: { _eq: POSTED }, cancellationNoticeMatrixEventId: { _is_null: true } }
      _set: $set
    ) {
      affected_rows
    }
  }
`;

const refuse = (messageKey, error) => ({ success: false, messageKey, error });

/**
 * An Approver posts the cancellation notice for a posted Event Announcement
 * whose Event was unpublished (#2350): a fixed-template reply in the
 * announcement's thread, posted as the News bot. Admins only (the action has
 * no other role). Posted once: a second call is refused, and two calls at the
 * same moment share one transaction ID, so Matrix shows one notice. Refused
 * while the Event is still published.
 */
export default async function postEventAnnouncementCancellation(req, logger) {
  const id = req.body?.input?.eventAnnouncementId;
  const client = createHasuraClient();

  let row;
  try {
    row = (await client.request(GET_ANNOUNCEMENT, { id }))?.EventAnnouncement_by_pk;
  } catch (error) {
    logger.error(`Event Announcement ${id}: reading it for the cancellation notice failed`, { error: error.message });
    return refuse('EVENT_ANNOUNCEMENT_NOTICE_FAILED', 'Reading the announcement failed');
  }
  if (!row) return refuse('EVENT_ANNOUNCEMENT_NOT_FOUND', 'Event Announcement not found');
  if (row.status !== 'POSTED' || !row.matrixEventId) {
    return refuse('EVENT_ANNOUNCEMENT_NOT_POSTED', `The announcement is ${row.status}, not posted`);
  }
  if (row.cancellationNoticeMatrixEventId) {
    return refuse('EVENT_ANNOUNCEMENT_NOTICE_ALREADY_POSTED', 'The cancellation notice was already posted');
  }
  if (!isUnpublished(row.Course)) {
    return refuse('EVENT_ANNOUNCEMENT_EVENT_PUBLISHED', 'The Event is still published');
  }

  const { body, formattedBody } = renderCancellationNotice(row.Course);
  let noticeEventId;
  try {
    noticeEventId = await sendNewsThreadReply(newsBotConfig(), {
      roomId: row.roomId,
      threadRootId: row.matrixEventId,
      body,
      formattedBody,
      txnId: cancellationTxnId(row.id),
      signal: AbortSignal.timeout(POST_TIMEOUT_MS),
    });
  } catch (error) {
    logger.error(`Event Announcement ${id}: cancellation notice not posted`, { error: error.message });
    return refuse('EVENT_ANNOUNCEMENT_NOTICE_FAILED', 'Posting the cancellation notice failed');
  }

  try {
    const recorded = (
      await client.request(RECORD_NOTICE, {
        id,
        set: { cancellationNoticeMatrixEventId: noticeEventId, cancellationNoticePostedAt: new Date().toISOString() },
      })
    )?.update_EventAnnouncement?.affected_rows;
    // 0: a parallel call recorded it first; the shared transaction ID gave both the same event.
    if (!recorded) logger.info(`Event Announcement ${id}: cancellation notice was already recorded`);
  } catch (error) {
    // The notice is in the thread; only the page does not know. A retry soon
    // after gets the same event back, a much later one would post again.
    logger.error(
      `Event Announcement ${id}: cancellation notice posted as ${noticeEventId} but not recorded; set cancellationNoticeMatrixEventId by hand`,
      { error: error.message }
    );
  }
  logger.info(`Event Announcement ${id}: cancellation notice posted as ${noticeEventId}`);
  return { success: true };
}
