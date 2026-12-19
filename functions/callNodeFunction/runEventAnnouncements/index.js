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
  buildIntroMessages,
  isAnnounceable,
  isAnnouncementRunHour,
  isDraftDue,
  isPostingDue,
  isReminderDue,
  sameInstant,
} from '../lib/eventAnnouncement.js';
import { postEventAnnouncement } from '../lib/postEventAnnouncement.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DRAFTED_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_DRAFTED';
export const REMINDER_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_REMINDER';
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

/** The Approver addresses from AppSettings, without blanks. */
const approverEmails = (settings) =>
  (Array.isArray(settings?.announcementApproverEmails) ? settings.announcementApproverEmails : [])
    .map((email) => String(email).trim())
    .filter(Boolean);

/**
 * Emails every Approver about an Announcement Draft: that a new one is waiting
 * (DRAFTED_MAIL_TYPE) or that it is still undecided (REMINDER_MAIL_TYPE).
 * Returns how many were queued.
 */
async function notifyApprovers({ templateType, approvers, course, eventAnnouncementId, client, logger }) {
  const firstSession = course.Sessions[0];
  const replaceVariables = createVariableReplacer({
    course: { id: course.id, title: course.title },
    session: { dateTimeRange: formatReminderDateTimeRange(firstSession.startDateTime, firstSession.endDateTime) },
    eventAnnouncement: { draftsLink: `${config.frontendUrl()}/manage/news-drafts` },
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

  const horizon = new Date(now.getTime() + DRAFT_LEAD_DAYS * DAY_MS);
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

  async function tellApprovers(templateType, course, eventAnnouncementId) {
    try {
      return await notifyApprovers({ templateType, approvers, course, eventAnnouncementId, client, logger });
    } catch (error) {
      // The draft is saved and is on the News drafts page; its email is not retried.
      logger.error(`Event Announcements: Approvers not sent ${templateType} about announcement ${eventAnnouncementId}`, {
        error: error.message,
      });
      return 0;
    }
  }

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
    } else if (row.status === 'DRAFTED' && !row.reminderSentAt && isReminderDue(firstSessionStart, now)) {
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
      const { status } = await postEventAnnouncement({ row, course, client, logger, now });
      if (status === 'POSTED') posted++;
      else postFailed++;
    }
  }

  return { success: true, draftsCreated, remindersSent, posted, postFailed, emailsQueued, failed };
}
