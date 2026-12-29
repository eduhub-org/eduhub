import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';
import { createVariableReplacer } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { complete, summaryLlmConfig } from '../lib/summaryLlm.js';
import * as config from '../lib/config.js';
import { formatReminderDateTimeRange } from '../sendSessionReminders/index.js';
import {
  ANNOUNCEABLE_FIELDS,
  DRAFT_LEAD_DAYS,
  POSTABLE_STATUSES,
  EVENT_ANNOUNCEMENT_COURSE_FIELDS,
  announcementCorrection,
  buildIntroMessages,
  isAnnounceable,
  isAnnouncementRunHour,
  isDraftDue,
  isPostingDue,
  isReminderDue,
  isUnpublished,
  sameInstant,
} from '../lib/eventAnnouncement.js';
import { postEventAnnouncement } from '../lib/postEventAnnouncement.js';
import { correctionTxnId } from '../lib/announcementTxnIds.js';
import { newsBotConfig, sendNewsThreadReply } from '../lib/matrixNewsBot.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Per message, so one slow Matrix request cannot use up the cron's 170 s.
const MATRIX_TIMEOUT_MS = 20_000;
export const DRAFTED_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_DRAFTED';
export const REMINDER_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_REMINDER';
export const CORRECTED_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_CORRECTED';
export const UNPUBLISHED_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_UNPUBLISHED';
// What the fake model provider (local development) writes as the intro.
const FAKE_INTRO = '(Fake intro for local development.)';

const GET_SETTINGS = gql`
  query EventAnnouncementSettings {
    AppSettings(where: { appName: { _eq: "edu" } }, limit: 1) {
      newsChannelRoomId
      announcementApproverEmails
    }
  }
`;

// Announceable Events whose First Session may be due: the same selection as
// the events feed, plus the organization's announce flag. isAnnounceable
// checks the same conditions again on the result.
const GET_CANDIDATES = gql`
  query EventAnnouncementCandidates($now: timestamptz!, $horizon: timestamptz!) {
    Course(
      where: {
        published: { _eq: true }
        Program: { published: { _eq: true }, type: { _eq: "EVENTS" }, Organization: { announceEvents: { _eq: true } } }
        Sessions: { startDateTime: { _gt: $now, _lte: $horizon } }
      }
    ) {
      ${EVENT_ANNOUNCEMENT_COURSE_FIELDS}
      ${ANNOUNCEABLE_FIELDS}
    }
  }
`;

const GET_EXISTING = gql`
  query ExistingEventAnnouncements($roomId: String!, $courseIds: [Int!]!) {
    EventAnnouncement(where: { roomId: { _eq: $roomId }, courseId: { _in: $courseIds } }) {
      id
      courseId
      roomId
      status
      generatedIntro
      editedIntro
      firstSessionStart
      reminderSentAt
    }
  }
`;

// The unique key makes a second insert for the same Event and room a no-op
// that returns null, so no Approver is emailed twice.
const INSERT_DRAFT = gql`
  mutation InsertEventAnnouncementDraft($object: EventAnnouncement_insert_input!) {
    insert_EventAnnouncement_one(
      object: $object
      on_conflict: { constraint: EventAnnouncement_courseId_roomId_key, update_columns: [] }
    ) {
      id
    }
  }
`;

// A rejected draft becomes a fresh one when the First Session has moved. The
// where clause makes sure only one run renews it, and only while it is still
// the rejected draft for the old start.
const RENEW_DRAFT = gql`
  mutation RenewEventAnnouncementDraft($id: Int!, $draftedFor: timestamptz!, $set: EventAnnouncement_set_input!) {
    update_EventAnnouncement(
      where: { id: { _eq: $id }, status: { _eq: REJECTED }, firstSessionStart: { _eq: $draftedFor } }
      _set: $set
    ) {
      affected_rows
    }
  }
`;

// Marked before the emails go out, so an undecided draft is reminded of once.
const MARK_REMINDED = gql`
  mutation MarkEventAnnouncementReminded($id: Int!, $now: timestamptz!) {
    update_EventAnnouncement(
      where: { id: { _eq: $id }, status: { _eq: DRAFTED }, reminderSentAt: { _is_null: true } }
      _set: { reminderSentAt: $now }
    ) {
      affected_rows
    }
  }
`;

// Posted announcements whose Event still has a Session ahead, or has lost all
// its Sessions, and that have no cancellation notice yet: these are watched for corrections and for the
// Event being unpublished (#2350). Not limited to the drafting window or to
// published Events, and in every room, since each reply goes to the room of
// its own announcement.
const GET_POSTED = gql`
  query PostedEventAnnouncements($now: timestamptz!) {
    EventAnnouncement(
      where: {
        status: { _eq: POSTED }
        cancellationNoticeMatrixEventId: { _is_null: true }
        _or: [{ Course: { Sessions: { startDateTime: { _gt: $now } } } }, { _not: { Course: { Sessions: {} } } }]
      }
    ) {
      id
      roomId
      matrixEventId
      postedFacts
      unpublishedNotifiedAt
      Course {
        ${EVENT_ANNOUNCEMENT_COURSE_FIELDS}
        ${ANNOUNCEABLE_FIELDS}
      }
    }
  }
`;

// An Event published again: the Approvers are told again if it is unpublished once more.
const CLEAR_UNPUBLISHED_NOTIFIED = gql`
  mutation ClearEventAnnouncementUnpublishedNotified($id: Int!) {
    update_EventAnnouncement(where: { id: { _eq: $id } }, _set: { unpublishedNotifiedAt: null }) {
      affected_rows
    }
  }
`;

// The facts the latest reply in the thread reports.
const RECORD_CORRECTION = gql`
  mutation RecordEventAnnouncementCorrection($id: Int!, $postedFacts: jsonb!) {
    update_EventAnnouncement(where: { id: { _eq: $id }, status: { _eq: POSTED } }, _set: { postedFacts: $postedFacts }) {
      affected_rows
    }
  }
`;

// Marked before the emails go out, so the Approvers are told once.
const MARK_UNPUBLISHED_NOTIFIED = gql`
  mutation MarkEventAnnouncementUnpublishedNotified($id: Int!, $now: timestamptz!) {
    update_EventAnnouncement(
      where: { id: { _eq: $id }, status: { _eq: POSTED }, unpublishedNotifiedAt: { _is_null: true } }
      _set: { unpublishedNotifiedAt: $now }
    ) {
      affected_rows
    }
  }
`;

/** The Approver addresses from AppSettings, without blanks. */
const approverEmails = (settings) =>
  (Array.isArray(settings?.announcementApproverEmails) ? settings.announcementApproverEmails : [])
    .map((email) => String(email).trim())
    .filter(Boolean);

/**
 * Emails every Approver about an Event Announcement: that a new draft is
 * waiting (DRAFTED_MAIL_TYPE), that it is still undecided
 * (REMINDER_MAIL_TYPE), what correction was posted (CORRECTED_MAIL_TYPE, with
 * `correctionText`) or that the posted Event was unpublished
 * (UNPUBLISHED_MAIL_TYPE). `firstSession` is the one the email names. Returns
 * how many were queued.
 */
async function notifyApprovers({
  templateType,
  approvers,
  course,
  firstSession,
  eventAnnouncementId,
  correctionText,
  client,
  logger,
}) {
  const replaceVariables = createVariableReplacer({
    course: { id: course.id, title: course.title },
    session: { dateTimeRange: formatReminderDateTimeRange(firstSession.startDateTime, firstSession.endDateTime) },
    eventAnnouncement: { draftsLink: `${config.frontendUrl()}/manage/news-drafts`, correctionText },
  });
  let queued = 0;
  for (const [index, recipientEmail] of approvers.entries()) {
    const result = await queueEmail({
      templateType,
      variableReplacer: replaceVariables,
      recipientEmail,
      // The template's own cc/bcc get one copy per draft, not one per Approver.
      includeTemplateCopies: index === 0,
      metadata: { type: templateType, eventAnnouncementId, recipient: recipientEmail },
      client,
      logger,
    });
    if (result?.success) queued++;
    else logger.error(`Announcement Draft ${eventAnnouncementId}: ${templateType} email to an Approver not queued: ${result?.messageKey}`);
  }
  return queued;
}

/**
 * The daily Event Announcement run (#2347, parent #2343). A Hasura cron fires
 * at 07:00 and 08:00 UTC; only the run where it is 09:00 in Berlin acts.
 *
 * For every announceable Event whose First Session is at most DRAFT_LEAD_DAYS
 * away it:
 * - generates an Announcement Draft if the Event has no EventAnnouncement row
 *   for the News Channel room yet, and emails the Approvers;
 * - drafts a rejected Event again, and emails the Approvers, once its First
 *   Session has moved; until then a rejected draft stays rejected (#2348);
 * - reminds the Approvers once of a draft still undecided REMINDER_LEAD_DAYS
 *   before the First Session, the day before posting day (#2348);
 * - posts an approved announcement once its posting time has passed, as long
 *   as the First Session is more than POSTING_FLOOR_HOURS away, and tries a
 *   FAILED one again (#2349).
 * For every posted announcement whose Event still has a Session ahead, or
 * whose Sessions were deleted (#2350), it:
 * - posts an Announcement Correction in the announcement's thread when the
 *   First Session's time or place no longer matches the posted facts, stores
 *   the new facts and emails the Approvers what was posted;
 * - emails the Approvers once when the Event was unpublished, and posts
 *   nothing: an Approver decides on the News drafts page whether to post a
 *   cancellation notice.
 * Drafts are written last, so slow intros hold up nothing else.
 * An empty room setting turns the feature off. An Event whose intro could not
 * be written is left for the next run; without an intro model, drafts wait but
 * approved announcements are still posted.
 */
export default async function runEventAnnouncements(req, logger) {
  const now = new Date();
  // The hour of the scheduled run, so a late delivery of the 07:00 UTC event
  // is not mistaken for the 09:00 Berlin run.
  const runTime = req.body?.scheduled_time ? new Date(req.body.scheduled_time) : now;
  if (!isAnnouncementRunHour(runTime)) {
    return { success: true, skipped: 'Not 09:00 in Berlin' };
  }

  // Drafts need the intro model; posting approved announcements does not.
  let llm = null;
  try {
    llm = summaryLlmConfig();
    if (!llm) logger.warn('Event Announcements: SUMMARY_LLM_PROVIDER is not set, so no drafts are written');
  } catch (error) {
    logger.error('Event Announcements: the intro model is misconfigured, so no drafts are written', {
      error: error.message,
    });
  }

  const client = createHasuraClient();
  const settings = (await client.request(GET_SETTINGS))?.AppSettings?.[0];
  const roomId = settings?.newsChannelRoomId?.trim();
  if (!roomId) return { success: true, skipped: 'No News Channel room is set' };
  const approvers = approverEmails(settings);

  // One day wider than the rule: isDraftDue counts calendar days, and an
  // evening Event seven days ahead is more than 7 × 24 hours away at 09:00.
  const horizon = new Date(now.getTime() + (DRAFT_LEAD_DAYS + 1) * DAY_MS);
  const candidates = (
    (await client.request(GET_CANDIDATES, { now: now.toISOString(), horizon: horizon.toISOString() }))?.Course ?? []
  ).filter((course) => isAnnounceable(course) && isDraftDue(course.Sessions?.[0]?.startDateTime, now));

  const existing = candidates.length
    ? (await client.request(GET_EXISTING, { roomId, courseIds: candidates.map((c) => c.id) }))?.EventAnnouncement ?? []
    : [];
  const rowByCourse = new Map(existing.map((row) => [row.courseId, row]));

  let draftsCreated = 0;
  let emailsQueued = 0;
  let remindersSent = 0;
  let posted = 0;
  let postFailed = 0;
  let corrections = 0;
  let unpublishedNotices = 0;
  let failed = 0;

  /** Writes the intro and saves it with `save`; returns the saved row's id, or null. */
  async function draft(course, save) {
    if (!llm) return null;
    let intro;
    try {
      ({ text: intro } = await complete(llm, buildIntroMessages(course), { fakeText: FAKE_INTRO }));
    } catch (error) {
      failed++;
      logger.error(`Event Announcements: no intro for course ${course.id}, retried in the next run`, {
        error: error.message,
      });
      return null;
    }
    try {
      return await save(intro);
    } catch (error) {
      failed++;
      logger.error(`Event Announcements: draft for course ${course.id} not saved, retried in the next run`, {
        error: error.message,
      });
      return null;
    }
  }

  async function tellApprovers(
    templateType,
    course,
    eventAnnouncementId,
    { correctionText, firstSession = course.Sessions[0] } = {}
  ) {
    try {
      return await notifyApprovers({
        templateType,
        approvers,
        course,
        firstSession,
        eventAnnouncementId,
        correctionText,
        client,
        logger,
      });
    } catch (error) {
      // The draft is saved and is on the News drafts page; its email is not retried.
      logger.error(`Event Announcements: Approvers not sent ${templateType} about announcement ${eventAnnouncementId}`, {
        error: error.message,
      });
      return 0;
    }
  }

  for (const course of candidates) {
    const row = rowByCourse.get(course.id);
    if (!row) continue;
    const firstSessionStart = course.Sessions[0].startDateTime;

    if (row.status === 'DRAFTED' && !row.reminderSentAt && isReminderDue(firstSessionStart, now)) {
      let marked;
      try {
        marked = (await client.request(MARK_REMINDED, { id: row.id, now: now.toISOString() }))
          ?.update_EventAnnouncement?.affected_rows;
      } catch (error) {
        failed++;
        logger.error(`Event Announcements: reminder for announcement ${row.id} not marked, retried in the next run`, {
          error: error.message,
        });
        continue;
      }
      if (!marked) continue;
      remindersSent++;
      logger.info(`Event Announcements: reminding the Approvers of undecided announcement ${row.id}`);
      emailsQueued += await tellApprovers(REMINDER_MAIL_TYPE, course, row.id);
    } else if (POSTABLE_STATUSES.includes(row.status) && isPostingDue(firstSessionStart, now)) {
      const { status } = await postEventAnnouncement({
        row,
        course,
        client,
        logger,
        now,
        signal: AbortSignal.timeout(MATRIX_TIMEOUT_MS),
      });
      if (status === 'POSTED') posted++;
      else postFailed++;
    }
  }

  // Announcement Corrections and unpublished Events (#2350).
  let postedRows = [];
  try {
    postedRows = (await client.request(GET_POSTED, { now: now.toISOString() }))?.EventAnnouncement ?? [];
  } catch (error) {
    failed++;
    logger.error('Event Announcements: posted announcements not read, corrections wait for the next run', {
      error: error.message,
    });
  }

  for (const row of postedRows) {
    const course = row.Course;
    const firstSession = course?.Sessions?.[0];

    if (isUnpublished(course)) {
      if (row.unpublishedNotifiedAt) continue;
      // Without Sessions, the date that was announced says whether it still matters.
      const announced = { startDateTime: row.postedFacts?.firstSessionStart, endDateTime: row.postedFacts?.firstSessionEnd };
      if (!firstSession && !(new Date(announced.startDateTime ?? 0) > now)) continue;
      let marked;
      try {
        marked = (await client.request(MARK_UNPUBLISHED_NOTIFIED, { id: row.id, now: now.toISOString() }))
          ?.update_EventAnnouncement?.affected_rows;
      } catch (error) {
        failed++;
        logger.error(`Event Announcements: unpublished announcement ${row.id} not marked, retried in the next run`, {
          error: error.message,
        });
        continue;
      }
      if (!marked) continue;
      unpublishedNotices++;
      logger.info(`Event Announcements: the Event of posted announcement ${row.id} was unpublished, telling the Approvers`);
      emailsQueued += await tellApprovers(UNPUBLISHED_MAIL_TYPE, course, row.id, {
        firstSession: firstSession ?? announced,
      });
      continue;
    }
    if (row.unpublishedNotifiedAt) {
      try {
        await client.request(CLEAR_UNPUBLISHED_NOTIFIED, { id: row.id });
      } catch (error) {
        failed++;
        logger.error(`Event Announcements: republished announcement ${row.id} not reset, retried in the next run`, {
          error: error.message,
        });
      }
    }

    // A correction only helps while the First Session is ahead.
    if (!firstSession || new Date(firstSession.startDateTime) <= now) continue;
    const correction = announcementCorrection(course, row.postedFacts);
    if (!correction) continue;
    try {
      await sendNewsThreadReply(newsBotConfig(), {
        roomId: row.roomId,
        threadRootId: row.matrixEventId,
        body: correction.body,
        formattedBody: correction.formattedBody,
        txnId: correctionTxnId(row.id, correction.facts),
        signal: AbortSignal.timeout(MATRIX_TIMEOUT_MS),
      });
    } catch (error) {
      failed++;
      logger.error(`Event Announcements: correction for announcement ${row.id} not posted, retried in the next run`, {
        error: error.message,
      });
      continue;
    }
    corrections++;
    logger.info(`Event Announcements: posted a correction for announcement ${row.id}`);
    // The reply is in the thread whatever happens here, so the Approvers are
    // told either way. An unrecorded one keeps the old snapshot: a retry
    // within Synapse's transaction memory gets the same event, a later one
    // posts the correction again.
    let recorded;
    let recordError = 'no row updated';
    try {
      recorded = (await client.request(RECORD_CORRECTION, { id: row.id, postedFacts: correction.facts }))
        ?.update_EventAnnouncement?.affected_rows;
    } catch (error) {
      recordError = error.message;
    }
    if (!recorded) {
      failed++;
      logger.error(`Event Announcements: correction for announcement ${row.id} was posted but not recorded`, {
        error: recordError,
      });
    }
    emailsQueued += await tellApprovers(CORRECTED_MAIL_TYPE, course, row.id, { correctionText: correction.body });
  }

  // Drafts come last: an intro can take minutes, and posts, corrections and
  // reminders must not wait for it.
  for (const course of candidates) {
    const firstSessionStart = course.Sessions[0].startDateTime;
    const row = rowByCourse.get(course.id);

    if (!row) {
      const id = await draft(course, async (generatedIntro) =>
        (
          await client.request(INSERT_DRAFT, {
            object: { courseId: course.id, roomId, status: 'DRAFTED', generatedIntro, firstSessionStart },
          })
        )?.insert_EventAnnouncement_one?.id ?? null
      );
      // null: not written, or the row already existed (insert conflict), so nobody is emailed again.
      if (id == null) continue;
      draftsCreated++;
      logger.info(`Event Announcements: drafted announcement ${id} for course ${course.id}`);
      emailsQueued += await tellApprovers(DRAFTED_MAIL_TYPE, course, id);
    } else if (row.status === 'REJECTED' && !sameInstant(row.firstSessionStart, firstSessionStart)) {
      // A rejected draft stays rejected; only a moved First Session brings it back.
      const renewed = await draft(
        course,
        async (generatedIntro) =>
          (
            await client.request(RENEW_DRAFT, {
              id: row.id,
              draftedFor: row.firstSessionStart,
              set: {
                status: 'DRAFTED',
                generatedIntro,
                firstSessionStart,
                editedIntro: null,
                decidedByUserId: null,
                decidedAt: null,
                reminderSentAt: null,
              },
            })
          )?.update_EventAnnouncement?.affected_rows
      );
      if (!renewed) continue;
      draftsCreated++;
      logger.info(`Event Announcements: rejected announcement ${row.id} drafted again, its First Session moved`);
      emailsQueued += await tellApprovers(DRAFTED_MAIL_TYPE, course, row.id);
    }
  }

  return {
    success: true,
    draftsCreated,
    remindersSent,
    posted,
    postFailed,
    corrections,
    unpublishedNotices,
    emailsQueued,
    failed,
  };
}
