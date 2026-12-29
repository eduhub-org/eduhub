import { gql } from 'graphql-request';

import { endRegistrations } from '../cancelEnrollments/index.js';
import { createVariableReplacer } from '../lib/emailTemplateVariables.js';
import { createHasuraClient } from '../lib/hasura.js';
import { queueEmail } from '../lib/queueEmail.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';
import { UNDECIDED_APPLICATION, isUndecidedApplication } from '../lib/ticketRefunds.js';
import { collectOrganizerRecipients } from '../sendCancellationRequestEmail/index.js';
import * as config from '../lib/config.js';

/**
 * Daily job for paid applications nobody decides on (issue #2357, ADR 0015 "Paid applications and
 * refunds"). An applicant has paid already, and AGB § 4 promises the money back when they are not
 * accepted, so an undecided application must not keep it:
 *
 * - a week before the course's first Session, each organizer gets one UNDECIDED_APPLICATIONS_REMINDER
 *   with the number of undecided applications and a link to them;
 * - on the day of the first Session, every application still undecided is declined and refunded in
 *   full by the code of a decline by hand (endRegistrations). The applicant gets the usual decline
 *   mail through the enrollment trigger; a direct debit still being collected is refunded once the
 *   money arrives (refund_owed_ticket);
 * - a course without a Session date is only reminded, two weeks after its application deadline.
 *
 * Days are Berlin calendar days. A missed run is caught up by the next one. Running twice changes
 * nothing: a declined application is no longer undecided, and MailLog metadata records each
 * organizer reminded. Unpaid applications (checkout left) and free application courses are not
 * read at all.
 */

const TIME_ZONE = 'Europe/Berlin';
const TEMPLATE_TYPE = 'UNDECIDED_APPLICATIONS_REMINDER';
const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_DAYS_BEFORE_START = 7;
const REMIND_DAYS_AFTER_DEADLINE = 14;

const GET_COURSES_WITH_UNDECIDED_APPLICATIONS = gql`
  query GetCoursesWithUndecidedApplications(
    $registrationType: CourseRegistrationType_enum!
    $undecided: CourseEnrollment_bool_exp!
  ) {
    Course(where: { registrationType: { _eq: $registrationType }, CourseEnrollments: $undecided }) {
      id
      title
      registrationType
      applicationEnd
      Sessions(order_by: { startDateTime: asc }, limit: 1) {
        startDateTime
      }
      CourseEnrollments(where: $undecided, order_by: { id: asc }) {
        id
        status
        Order {
          status
          Course {
            registrationType
          }
        }
      }
      CourseInstructors {
        User {
          id
          firstName
          lastName
          email
        }
      }
      Program {
        type
        Organization {
          OrganizationAdmins {
            canManageCourses
            canManageEvents
            canManageDegrees
            canManageSettings
            User {
              id
              firstName
              lastName
              email
            }
          }
        }
      }
    }
  }
`;

// Every reminder queued for the course and step, whatever became of it: it goes out once.
const GET_SENT_REMINDERS = gql`
  query GetSentUndecidedApplicationReminders($metadata: jsonb!) {
    MailLog(where: { metadata: { _contains: $metadata } }) {
      metadata
    }
  }
`;

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Berlin calendar day of a timestamp, or a date as it is, as "YYYY-MM-DD". */
const berlinDay = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayFormat.format(new Date(value));

const addDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** "20.01.2027": numeric, so it reads right in the German and the English part of one mail. */
const formatDay = (day) => day.split('-').reverse().join('.');

/**
 * What is due for a course on the day of `now`: 'DECLINE' from the day of its first Session,
 * 'BEFORE_START' in the week before it, 'AFTER_DEADLINE' from two weeks after the application
 * deadline when it has no Session, otherwise null.
 */
export function dueStep(course, now) {
  const today = berlinDay(now);
  const start = course.Sessions?.[0]?.startDateTime;
  if (start) {
    const startDay = berlinDay(start);
    if (today >= startDay) return 'DECLINE';
    return today >= addDays(startDay, -REMIND_DAYS_BEFORE_START) ? 'BEFORE_START' : null;
  }
  if (!course.applicationEnd) return null;
  return today >= addDays(berlinDay(course.applicationEnd), REMIND_DAYS_AFTER_DEADLINE) ? 'AFTER_DEADLINE' : null;
}

/** Mails the organizers not reminded of this step yet. @returns {Promise<number>} mails queued */
async function remind({ client, logger, course, step, undecidedCount }) {
  const { MailLog: sent } = await client.request(GET_SENT_REMINDERS, {
    metadata: { type: TEMPLATE_TYPE, courseId: course.id, step },
  });
  const reminded = new Set((sent ?? []).map((mail) => mail.metadata?.userId).filter(Boolean));
  const applications = {
    undecidedCount,
    manageLink: `${config.frontendUrl()}/manage/course/${course.id}`,
    declineDate: step === 'BEFORE_START' ? formatDay(berlinDay(course.Sessions[0].startDateTime)) : '',
  };

  let queued = 0;
  for (const organizer of collectOrganizerRecipients(course, null)) {
    if (reminded.has(organizer.id)) continue;
    const result = await queueEmail({
      templateType: TEMPLATE_TYPE,
      variableReplacer: createVariableReplacer({ user: organizer, course, applications }, (value) => value),
      recipientEmail: organizer.email,
      courseId: course.id,
      // One reminder, several organizers: the template's own copies go out once.
      includeTemplateCopies: queued === 0 && reminded.size === 0,
      metadata: { type: TEMPLATE_TYPE, courseId: course.id, step, userId: organizer.id },
      client,
      logger,
    });
    if (result.success) queued += 1;
    // Nothing was logged for this organizer, so the next run tries again.
    else logger.error('Could not queue the reminder about undecided applications', { courseId: course.id, recipientUserId: organizer.id, error: result.error });
  }
  if (queued === 0 && reminded.size === 0) logger.error('No organizer could be reminded of undecided applications', { courseId: course.id });
  return queued;
}

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any, now?: Date }} [deps]
 */
export default async function settleUndecidedApplications(req, logger, { client: providedClient, stripe = null, now = new Date() } = {}) {
  const totals = { remindersQueued: 0, declinedCount: 0, refundedCount: 0, owedRefundCount: 0, failedRefundCount: 0 };
  const failedCourseIds = [];
  try {
    const client = providedClient ?? createHasuraClient();
    const { Course: courses } = await client.request(GET_COURSES_WITH_UNDECIDED_APPLICATIONS, {
      registrationType: APPLICATION_WITH_PAYMENT,
      undecided: { ...UNDECIDED_APPLICATION, isTest: { _eq: false } },
    });

    for (const course of courses ?? []) {
      const undecided = (course.CourseEnrollments ?? []).filter(isUndecidedApplication);
      // The query asks for paid application courses only; nothing else is ever declined here.
      const step = course.registrationType === APPLICATION_WITH_PAYMENT && undecided.length > 0 ? dueStep(course, now) : null;
      if (!step) continue;
      try {
        if (step !== 'DECLINE') {
          totals.remindersQueued += await remind({ client, logger, course, step, undecidedCount: undecided.length });
          continue;
        }
        // As an organizer declining by hand, without one at the screen: no user id.
        const outcome = await endRegistrations({
          client,
          stripe,
          logger,
          courseId: course.id,
          enrollmentIds: undecided.map((row) => row.id),
          status: 'REJECTED',
          refund: true,
        });
        if (!outcome.success) throw new Error(`${outcome.messageKey}: ${outcome.error}`);
        totals.declinedCount += outcome.changedCount;
        totals.refundedCount += outcome.refundedCount ?? 0;
        totals.owedRefundCount += outcome.owedRefundCount ?? 0;
        // Each failed refund is mailed to the organizers by refund_failed_email and can be tried again.
        totals.failedRefundCount += outcome.failedRefundCount ?? 0;
        logger.info('Undecided paid applications declined on the first day of the course', { courseId: course.id, ...outcome });
      } catch (error) {
        failedCourseIds.push(course.id);
        logger.error('Could not settle the undecided applications of a course', { courseId: course.id, step, error: error.message });
      }
    }
  } catch (error) {
    logger.error(`Could not read the undecided paid applications: ${error.message}`);
    return { success: false, messageKey: 'UNDECIDED_APPLICATIONS_FAILED', error: error.message, ...totals };
  }

  logger.info('Undecided paid applications settled', { ...totals, failedCourseIds });
  // What was done stays done: a course that failed is logged and tried again by the next run.
  return {
    success: true,
    messageKey: failedCourseIds.length === 0 ? 'UNDECIDED_APPLICATIONS_SETTLED' : 'UNDECIDED_APPLICATIONS_PARTLY_FAILED',
    ...totals,
    failedCourseIds,
  };
}
