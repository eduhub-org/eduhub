import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';

const DECISIONS = ['APPROVED', 'REJECTED'];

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

const refuse = (messageKey, error) => ({ success: false, messageKey, error });

/**
 * An Approver approves or rejects an Announcement Draft (#2348, parent #2343)
 * and may edit its intro at the same time. The decision, the Approver (the
 * calling admin) and the time are recorded. The first decision counts: a
 * draft that is no longer undecided is refused. Admins only (the action has
 * no other role). Nothing is posted here; posting comes with #2349.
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
  return { success: true, status: decision };
}
