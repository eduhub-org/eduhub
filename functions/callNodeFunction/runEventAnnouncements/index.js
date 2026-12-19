import { gql } from 'graphql-request';
import { createHasuraClient } from '../lib/hasura.js';
import { createVariableReplacer } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { complete, summaryLlmConfig } from '../lib/summaryLlm.js';
import * as config from '../lib/config.js';
import { formatReminderDateTimeRange } from '../sendSessionReminders/index.js';
import {
  DRAFT_LEAD_DAYS,
  EVENT_ANNOUNCEMENT_COURSE_FIELDS,
  buildIntroMessages,
  isAnnouncementRunHour,
  isDraftDue,
} from '../lib/eventAnnouncement.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DRAFTED_MAIL_TYPE = 'EVENT_ANNOUNCEMENT_DRAFTED';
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
      published
      Program {
        published
        type
        Organization { announceEvents }
      }
    }
  }
`;

const GET_EXISTING = gql`
  query ExistingEventAnnouncements($roomId: String!, $courseIds: [Int!]!) {
    EventAnnouncement(where: { roomId: { _eq: $roomId }, courseId: { _in: $courseIds } }) {
      courseId
      roomId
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

/** A published Event in a published Program of an organization that announces its Events. */
export const isAnnounceable = (course) =>
  course.published === true &&
  course.Program?.published === true &&
  course.Program?.type === 'EVENTS' &&
  course.Program?.Organization?.announceEvents === true;

/** The Approver addresses from AppSettings, without blanks. */
const approverEmails = (settings) =>
  (Array.isArray(settings?.announcementApproverEmails) ? settings.announcementApproverEmails : [])
    .map((email) => String(email).trim())
    .filter(Boolean);

/** Emails every Approver that a new Announcement Draft is waiting. Returns how many were queued. */
async function notifyApprovers({ approvers, course, eventAnnouncementId, client, logger }) {
  const firstSession = course.Sessions[0];
  const replaceVariables = createVariableReplacer({
    course: { id: course.id, title: course.title },
    session: { dateTimeRange: formatReminderDateTimeRange(firstSession.startDateTime, firstSession.endDateTime) },
    eventAnnouncement: { draftsLink: `${config.frontendUrl()}/manage/news-drafts` },
  });
  let queued = 0;
  for (const [index, recipientEmail] of approvers.entries()) {
    const result = await queueEmail({
      templateType: DRAFTED_MAIL_TYPE,
      variableReplacer: replaceVariables,
      recipientEmail,
      // The template's own cc/bcc get one copy per draft, not one per Approver.
      includeTemplateCopies: index === 0,
      metadata: { type: DRAFTED_MAIL_TYPE, eventAnnouncementId, recipient: recipientEmail },
      client,
      logger,
    });
    if (result?.success) queued++;
    else logger.error(`Announcement Draft ${eventAnnouncementId}: email to an Approver not queued: ${result?.messageKey}`);
  }
  return queued;
}

/**
 * The daily Event Announcement run (#2347, parent #2343). A Hasura cron fires
 * at 07:00 and 08:00 UTC; only the run where it is 09:00 in Berlin acts.
 *
 * It generates an Announcement Draft for every announceable Event whose First
 * Session is at most DRAFT_LEAD_DAYS away and that has no EventAnnouncement
 * row for the News Channel room yet, and emails the Approvers. An empty room
 * setting turns the feature off. An Event whose intro could not be written is
 * left for the next run.
 */
export default async function runEventAnnouncements(req, logger) {
  const now = new Date();
  // The hour of the scheduled run, so a late delivery of the 07:00 UTC event
  // is not mistaken for the 09:00 Berlin run.
  const runTime = req.body?.scheduled_time ? new Date(req.body.scheduled_time) : now;
  if (!isAnnouncementRunHour(runTime)) {
    return { success: true, skipped: 'Not 09:00 in Berlin' };
  }

  let llm;
  try {
    llm = summaryLlmConfig();
  } catch (error) {
    logger.error('Event Announcements: the intro model is misconfigured', { error: error.message });
    return { success: false, error: error.message };
  }
  if (!llm) {
    logger.warn('Event Announcements: SUMMARY_LLM_PROVIDER is not set, so no drafts are written');
    return { success: true, skipped: 'SUMMARY_LLM_PROVIDER is not set' };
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
  const announced = new Set(existing.map((row) => row.courseId));

  let draftsCreated = 0;
  let emailsQueued = 0;
  let failed = 0;
  for (const course of candidates.filter((c) => !announced.has(c.id))) {
    let intro;
    try {
      ({ text: intro } = await complete(llm, buildIntroMessages(course), { fakeText: FAKE_INTRO }));
    } catch (error) {
      failed++;
      logger.error(`Event Announcements: no intro for course ${course.id}, retried in the next run`, {
        error: error.message,
      });
      continue;
    }

    let row;
    try {
      row = (
        await client.request(INSERT_DRAFT, {
          object: {
            courseId: course.id,
            roomId,
            status: 'DRAFTED',
            generatedIntro: intro,
            firstSessionStart: course.Sessions[0].startDateTime,
          },
        })
      )?.insert_EventAnnouncement_one;
    } catch (error) {
      failed++;
      logger.error(`Event Announcements: draft for course ${course.id} not saved, retried in the next run`, {
        error: error.message,
      });
      continue;
    }
    // null: the row already existed (insert conflict), so nobody is emailed again.
    if (!row) continue;

    draftsCreated++;
    logger.info(`Event Announcements: drafted announcement ${row.id} for course ${course.id}`);
    try {
      emailsQueued += await notifyApprovers({ approvers, course, eventAnnouncementId: row.id, client, logger });
    } catch (error) {
      // The draft is saved and is on the News drafts page; its email is not retried.
      logger.error(`Event Announcements: Approvers not emailed about announcement ${row.id}`, { error: error.message });
    }
  }

  return { success: true, draftsCreated, emailsQueued, failed };
}
