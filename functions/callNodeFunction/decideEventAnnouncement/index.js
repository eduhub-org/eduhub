import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';
import {
  ANNOUNCEABLE_FIELDS,
  EVENT_ANNOUNCEMENT_COURSE_FIELDS,
  isAnnounceable,
  isPostingDue,
} from '../lib/eventAnnouncement.js';
import { postEventAnnouncement } from '../lib/postEventAnnouncement.js';

// Hasura gives the action 30 seconds; the Matrix request gets the most of it.
const POST_TIMEOUT_MS = 20_000;

const DECISIONS = ['APPROVED', 'REJECTED'];

// What the decision depends on: the room announcements go to now, and the
// First Session as it is now.
const GET_CONTEXT = gql`
  query EventAnnouncementDecisionContext($id: Int!) {
    AppSettings(where: { appName: { _eq: "edu" } }, limit: 1) {
      newsChannelRoomId
    }
    EventAnnouncement_by_pk(id: $id) {
      status
      roomId
      Course {
        Sessions(order_by: { startDateTime: asc }, limit: 1) {
          startDateTime
        }
      }
    }
  }
`;

// Changes the row only while it is undecided, so of two Approvers deciding at
// the same time only the first one gets a row back.
const DECIDE = gql`
  mutation DecideEventAnnouncement($id: Int!, $set: EventAnnouncement_set_input!) {
    update_EventAnnouncement(where: { id: { _eq: $id }, status: { _eq: DRAFTED } }, _set: $set) {
      affected_rows
    }
  }
`;

const GET_STATE = gql`
  query EventAnnouncementDecisionState($id: Int!) {
    EventAnnouncement_by_pk(id: $id) {
      id
      status
    }
  }
`;

const GET_FOR_POSTING = gql`
  query EventAnnouncementForPosting($id: Int!) {
    EventAnnouncement_by_pk(id: $id) {
      id
      roomId
      status
      generatedIntro
      editedIntro
      Course {
        ${EVENT_ANNOUNCEMENT_COURSE_FIELDS}
        ${ANNOUNCEABLE_FIELDS}
      }
    }
  }
`;

/**
 * Posts a just approved announcement when its posting time has already passed
 * and the First Session is more than POSTING_FLOOR_HOURS away (#2349).
 * Otherwise the daily run posts it, or nobody does after the floor. Returns
 * the posting result, or null when nothing was posted.
 */
async function postIfDue(id, client, logger) {
  const now = new Date();
  let row;
  try {
    row = (await client.request(GET_FOR_POSTING, { id }))?.EventAnnouncement_by_pk;
  } catch (error) {
    logger.error(`Event Announcement ${id}: reading it for posting failed, the daily run posts it`, {
      error: error.message,
    });
    return null;
  }
  const course = row?.Course;
  if (row?.status !== 'APPROVED' || !isAnnounceable(course)) return null;
  if (!isPostingDue(course.Sessions?.[0]?.startDateTime, now)) return null;
  return postEventAnnouncement({ row, course, client, logger, now, signal: AbortSignal.timeout(POST_TIMEOUT_MS) });
}

const refuse = (messageKey, error) => ({ success: false, messageKey, error });

/**
 * An Approver approves or rejects an Announcement Draft (#2348, parent #2343)
 * and may edit its intro at the same time. The decision, the Approver (the
 * calling admin) and the time are recorded. The first decision counts: a
 * draft that is no longer undecided is refused, and so is an approval once the
 * News Channel room was cleared or changed. Admins only (the action has
 * no other role). An approval after the posting time (09:00 in Berlin, five
 * days before the First Session) posts right away, but never within 24 hours
 * of the First Session (#2349). A failed post keeps the approval and answers
 * with status FAILED and the error.
 */
export default async function decideEventAnnouncement(req, logger) {
  const { eventAnnouncementId: id, decision, intro } = req.body?.input ?? {};
  const approverId = req.body?.session_variables?.['x-hasura-user-id'] ?? null;

  if (!DECISIONS.includes(decision)) {
    return refuse('EVENT_ANNOUNCEMENT_INVALID_DECISION', `decision must be one of ${DECISIONS.join(', ')}`);
  }
  const editedIntro = intro == null ? undefined : String(intro).trim();
  if (editedIntro === '') {
    return refuse('EVENT_ANNOUNCEMENT_INTRO_EMPTY', 'The intro must not be empty');
  }

  const set = { status: decision, decidedAt: new Date().toISOString(), decidedByUserId: approverId };
  if (editedIntro !== undefined) set.editedIntro = editedIntro;

  const client = createHasuraClient();
  let changed;
  try {
    const { AppSettings: [settings] = [], EventAnnouncement_by_pk: draft } = await client.request(GET_CONTEXT, { id });
    if (decision === 'APPROVED' && draft?.status === 'DRAFTED' && draft.roomId !== settings?.newsChannelRoomId?.trim()) {
      logger.info(`Event Announcement ${id}: approval refused, its room is no longer the News Channel`);
      return refuse('EVENT_ANNOUNCEMENT_ROOM_CHANGED', 'The News Channel room was cleared or changed');
    }
    // A rejection holds for the First Session as it is now: only a later move
    // brings the draft back, not one from before the decision.
    const firstSessionStart = draft?.Course?.Sessions?.[0]?.startDateTime;
    if (decision === 'REJECTED' && firstSessionStart) set.firstSessionStart = firstSessionStart;

    changed = (await client.request(DECIDE, { id, set }))?.update_EventAnnouncement?.affected_rows;
  } catch (error) {
    logger.error(`Event Announcement ${id}: saving the decision failed`, { error: error.message });
    return refuse('EVENT_ANNOUNCEMENT_DECISION_FAILED', 'Saving the decision failed');
  }

  if (!changed) {
    let row;
    try {
      row = (await client.request(GET_STATE, { id }))?.EventAnnouncement_by_pk;
    } catch (error) {
      logger.error(`Event Announcement ${id}: reading it after a refused decision failed`, { error: error.message });
      return refuse('EVENT_ANNOUNCEMENT_DECISION_FAILED', 'Reading the announcement failed');
    }
    if (!row) return refuse('EVENT_ANNOUNCEMENT_NOT_FOUND', 'Event Announcement not found');
    logger.info(`Event Announcement ${id}: ${decision} refused, it is already ${row.status}`);
    return { ...refuse('EVENT_ANNOUNCEMENT_ALREADY_DECIDED', `Already ${row.status}`), status: row.status };
  }

  logger.info(`Event Announcement ${id}: ${decision} by ${approverId}`);
  if (decision !== 'APPROVED') return { success: true, status: decision };

  const posting = await postIfDue(id, client, logger);
  if (!posting) return { success: true, status: decision };
  return posting.error
    ? { success: true, status: posting.status, error: posting.error }
    : { success: true, status: posting.status };
}
