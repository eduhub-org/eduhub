import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { jest } from '@jest/globals';

const queueEmail = jest.fn(async () => ({ success: true, mailId: 1 }));
jest.unstable_mockModule('../../lib/queueEmail.js', () => ({ queueEmail, default: queueEmail }));

const { default: settleUndecidedApplications, dueStep } = await import('../index.js');
const config = await import('../../lib/config.js');
const { createVariableReplacer } = await import('../../lib/emailTemplateVariables.js');

const COURSE_ID = 42;
const ORDER_ID = 7;
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

function operationName(document) {
  const source = typeof document === 'string' ? document : document?.loc?.source?.body ?? '';
  return source.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
}

const PAID = 'APPROVAL_WITH_INPUT_AND_PAYMENT';

const organizer = { id: 'org-1', firstName: 'Olga', lastName: 'Organizer', email: 'olga@example.com' };
const coOrganizer = { id: 'org-2', firstName: 'Otto', lastName: 'Organizer', email: 'otto@example.com' };

/** A paid application, in the shape of the refund reading (GET_ENROLLMENTS_FOR_REFUND). */
const application = (id, { status = 'APPLIED', orderStatus = 'COMPLETED', invoiceStatus = 'PAID', price = 4900 } = {}) => ({
  id,
  status,
  isTest: false,
  withdrawnAt: null,
  priceAtPurchase: price,
  vatRateAtPurchase: '19.00',
  TicketOption: { name: 'Regular' },
  TicketAddons: [],
  User: { firstName: 'Anna', lastName: 'Applicant' },
  Order: {
    id: ORDER_ID + id,
    status: orderStatus,
    stripeCheckoutSessionId: `cs_test_${id}`,
    User: { id: `buyer-${id}`, firstName: 'Anna', lastName: 'Applicant', email: `anna${id}@example.com`, status: 'ACTIVE' },
    Course: { id: COURSE_ID, title: 'Coding', registrationType: PAID },
    Invoices: [{ id: 70 + id, status: invoiceStatus, grossTotal: price, stripePaymentIntentId: `pi_test_${id}`, stripeInvoiceId: `in_${id}` }],
    Refunds: [],
  },
});

const course = ({ firstSession = '2027-01-20T09:00:00Z', applicationEnd = '2027-01-01', enrollments, registrationType = PAID } = {}) => ({
  id: COURSE_ID,
  title: 'Coding',
  registrationType,
  applicationEnd,
  Sessions: firstSession ? [{ startDateTime: firstSession }] : [],
  CourseEnrollments: enrollments,
  CourseInstructors: [{ User: organizer }, { User: coOrganizer }],
  Program: { type: 'COURSES', Organization: { OrganizationAdmins: [] } },
});

/** A Hasura stand-in answering by operation name. */
function createClient({ courses, sentReminders = [] }) {
  const rows = courses.flatMap((c) => c.CourseEnrollments);
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetCoursesWithUndecidedApplications':
        return { Course: courses };
      case 'GetSentUndecidedApplicationReminders':
        return { MailLog: sentReminders.map((metadata) => ({ metadata })) };
      case 'GetEnrollmentsForRefund':
        return { CourseEnrollment: rows.filter((row) => variables.enrollmentIds.includes(row.id)) };
      case 'CancelEnrollmentsWithRefund':
        return {
          update_CourseEnrollment: { returning: variables.enrollmentIds.map((id) => ({ id })) },
          insert_Refund: { returning: variables.owed.map(({ orderId, courseEnrollmentId, amount }) => ({ orderId, courseEnrollmentId, amount })) },
        };
      case 'UpsertTicketRefund':
        return { insert_Refund: { returning: [{ id: 500 + variables.courseEnrollmentId }] } };
      case 'SettleOwedRefunds':
        return { update_Refund: { affected_rows: 0 }, delete_Refund: { affected_rows: 0 } };
      case 'RecordStripeRefund':
      case 'MarkTicketInvoiceRefunded':
        return { update_Refund: { affected_rows: 1 }, update_Invoice: { affected_rows: 1 } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { request };
}

const calls = (client, name) => client.request.mock.calls.filter(([doc]) => operationName(doc) === name);

function createStripe() {
  return {
    refunds: {
      list: jest.fn(async () => ({ data: [] })),
      create: jest.fn(async (params) => ({ id: `re_${params.metadata.enrollmentId}`, status: 'pending', amount: params.amount, metadata: params.metadata })),
    },
    checkout: { sessions: { retrieve: jest.fn() } },
    creditNotes: { list: jest.fn(async () => ({ data: [] })), create: jest.fn() },
  };
}

const run = (client, now, stripe = createStripe()) =>
  settleUndecidedApplications({ body: {} }, logger, { client, stripe, now: new Date(now) });

beforeEach(() => jest.clearAllMocks());

describe('dueStep', () => {
  const withSession = (start) => course({ firstSession: start, enrollments: [] });

  it('reminds from a week before the first Session (Berlin days) until the day before', () => {
    const c = withSession('2027-01-20T09:00:00Z');
    expect(dueStep(c, new Date('2027-01-12T12:00:00Z'))).toBeNull();
    expect(dueStep(c, new Date('2027-01-13T05:00:00Z'))).toBe('BEFORE_START');
    expect(dueStep(c, new Date('2027-01-19T22:30:00Z'))).toBe('BEFORE_START');
  });

  it('declines from the day of the first Session on, by the day in Berlin', () => {
    // 00:30 on the 20th in Berlin is still the 19th in UTC; 23:45 Berlin on the 19th is not yet the day.
    const c = withSession('2027-01-19T23:30:00Z');
    expect(dueStep(c, new Date('2027-01-19T22:45:00Z'))).toBe('BEFORE_START');
    expect(dueStep(c, new Date('2027-01-19T23:10:00Z'))).toBe('DECLINE');
    expect(dueStep(c, new Date('2027-02-03T05:00:00Z'))).toBe('DECLINE');
  });

  it('only reminds a course without a Session, two weeks after the application deadline', () => {
    const c = course({ firstSession: null, applicationEnd: '2027-01-01', enrollments: [] });
    expect(dueStep(c, new Date('2027-01-14T12:00:00Z'))).toBeNull();
    expect(dueStep(c, new Date('2027-01-15T05:00:00Z'))).toBe('AFTER_DEADLINE');
    expect(dueStep(c, new Date('2027-06-01T05:00:00Z'))).toBe('AFTER_DEADLINE');
  });

  it('does nothing for a course without a Session or a deadline', () => {
    expect(dueStep(course({ firstSession: null, applicationEnd: null, enrollments: [] }), new Date('2027-06-01'))).toBeNull();
  });
});

describe('settleUndecidedApplications', () => {
  it('mails each organizer once a week before the start, with the number and a link', async () => {
    const client = createClient({ courses: [course({ enrollments: [application(1), application(2)] })] });

    const result = await run(client, '2027-01-13T05:00:00Z');

    expect(result).toEqual(expect.objectContaining({ success: true, remindersQueued: 2, declinedCount: 0 }));
    expect(queueEmail).toHaveBeenCalledTimes(2);
    const [{ templateType, recipientEmail, courseId, metadata, includeTemplateCopies, variableReplacer }] = queueEmail.mock.calls[0];
    expect({ templateType, recipientEmail, courseId, metadata, includeTemplateCopies }).toEqual({
      templateType: 'UNDECIDED_APPLICATIONS_REMINDER',
      recipientEmail: 'olga@example.com',
      courseId: COURSE_ID,
      metadata: { type: 'UNDECIDED_APPLICATIONS_REMINDER', courseId: COURSE_ID, step: 'BEFORE_START', userId: 'org-1' },
      includeTemplateCopies: true,
    });
    expect(queueEmail.mock.calls[1][0].includeTemplateCopies).toBe(false);
    const text = variableReplacer(
      '[User:FirstName] [Applications:UndecidedCount] [Applications:ManageLink] [#if:BeforeStart]on [Applications:DeclineDate][/if:BeforeStart][#if:NoSessionDate]no date[/if:NoSessionDate]'
    );
    expect(text).toBe(`Olga 2 ${config.frontendUrl()}/manage/course/42 on 20.01.2027`);
    // Nothing is declined before the start.
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toHaveLength(0);
  });

  it('does not mail an organizer twice', async () => {
    const client = createClient({
      courses: [course({ enrollments: [application(1)] })],
      sentReminders: [{ type: 'UNDECIDED_APPLICATIONS_REMINDER', courseId: COURSE_ID, step: 'BEFORE_START', userId: 'org-1' }],
    });

    const result = await run(client, '2027-01-15T05:00:00Z');

    expect(result.remindersQueued).toBe(1);
    expect(queueEmail.mock.calls.map(([args]) => args.recipientEmail)).toEqual(['otto@example.com']);
    expect(calls(client, 'GetSentUndecidedApplicationReminders')[0][1]).toEqual({
      metadata: { type: 'UNDECIDED_APPLICATIONS_REMINDER', courseId: COURSE_ID, step: 'BEFORE_START' },
    });
  });

  it('reminds a course without a Session two weeks after the deadline, and never declines it', async () => {
    const client = createClient({ courses: [course({ firstSession: null, enrollments: [application(1)] })] });

    const result = await run(client, '2027-03-01T05:00:00Z');

    expect(result).toEqual(expect.objectContaining({ remindersQueued: 2, declinedCount: 0 }));
    expect(queueEmail.mock.calls[0][0].metadata.step).toBe('AFTER_DEADLINE');
    expect(queueEmail.mock.calls[0][0].variableReplacer('[#if:BeforeStart]x[/if:BeforeStart][#if:NoSessionDate]no date[/if:NoSessionDate]')).toBe('no date');
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toHaveLength(0);
  });

  it('declines and refunds every undecided application on the day of the first Session, as a decline by hand', async () => {
    const client = createClient({ courses: [course({ enrollments: [application(1), application(2, { price: 2900 })] })] });
    const stripe = createStripe();

    const result = await run(client, '2027-01-20T05:00:00Z', stripe);

    expect(result).toEqual(expect.objectContaining({ success: true, declinedCount: 2, remindersQueued: 0 }));
    const [[, variables, headers]] = calls(client, 'CancelEnrollmentsWithRefund');
    expect(variables).toEqual(expect.objectContaining({ courseId: COURSE_ID, enrollmentIds: [1, 2], status: 'REJECTED', withdrawnAt: null }));
    // Nobody is at the screen: no user id, so the applicant gets the usual decline mail.
    expect(headers).toEqual({ 'x-hasura-refunds-ticket': 'true' });
    expect(stripe.refunds.create.mock.calls.map(([params]) => params.amount)).toEqual([4900, 2900]);
    expect(queueEmail).not.toHaveBeenCalled();
  });

  it('declines an application whose direct debit is still collected, its refund owed until the money arrives', async () => {
    const client = createClient({ courses: [course({ enrollments: [application(1, { invoiceStatus: 'OPEN' })] })] });
    const stripe = createStripe();

    const result = await run(client, '2027-01-20T05:00:00Z', stripe);

    expect(result.declinedCount).toBe(1);
    const [[, variables]] = calls(client, 'CancelEnrollmentsWithRefund');
    expect(variables.owed).toEqual([expect.objectContaining({ courseEnrollmentId: 1, amount: 4900, status: 'OWED' })]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('leaves unpaid applications and free application courses alone', async () => {
    const free = { ...course({ registrationType: 'APPROVAL_WITH_INPUT', enrollments: [] }), id: 43 };
    free.CourseEnrollments = [{ ...application(3), Order: { ...application(3).Order, Course: { id: 43, registrationType: 'APPROVAL_WITH_INPUT' } } }];
    const client = createClient({
      courses: [course({ enrollments: [application(1), application(2, { orderStatus: 'OPEN' })] }), free],
    });

    const result = await run(client, '2027-01-20T05:00:00Z');

    expect(result.declinedCount).toBe(1);
    const declined = calls(client, 'CancelEnrollmentsWithRefund').map(([, v]) => [v.courseId, v.enrollmentIds]);
    expect(declined).toEqual([[COURSE_ID, [1]]]);
    // The query asks only for paid application courses and their submitted applications.
    const [[, queryVariables]] = calls(client, 'GetCoursesWithUndecidedApplications');
    expect(queryVariables.registrationType).toBe(PAID);
    expect(queryVariables.undecided).toEqual(
      expect.objectContaining({ isTest: { _eq: false }, status: { _in: ['APPLIED', 'WAITLIST', 'INVITED'] }, Order: expect.objectContaining({ status: { _eq: 'COMPLETED' } }) })
    );
  });

  it('neither mails nor refunds again when nothing is undecided any more', async () => {
    const client = createClient({ courses: [] });
    const stripe = createStripe();

    const result = await run(client, '2027-01-20T05:00:00Z', stripe);

    expect(result).toEqual(expect.objectContaining({ success: true, declinedCount: 0, remindersQueued: 0 }));
    expect(queueEmail).not.toHaveBeenCalled();
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('goes on with the other courses when one fails, and reports the failure', async () => {
    const first = course({ enrollments: [application(1)] });
    const second = { ...course({ enrollments: [application(2)] }), id: 44 };
    second.CourseEnrollments[0].Order.Course = { ...second.CourseEnrollments[0].Order.Course, id: 44 };
    const client = createClient({ courses: [first, second] });
    const original = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables, headers) => {
      if (operationName(document) === 'GetEnrollmentsForRefund' && variables.courseId === COURSE_ID) throw new Error('db down');
      return original(document, variables, headers);
    });

    const result = await run(client, '2027-01-20T05:00:00Z');

    expect(result).toEqual(expect.objectContaining({ success: true, messageKey: 'UNDECIDED_APPLICATIONS_PARTLY_FAILED', declinedCount: 1, failedCourseIds: [COURSE_ID] }));
  });
});

describe('the shipped UNDECIDED_APPLICATIONS_REMINDER mail', () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const sql = fs.readFileSync(path.join(ROOT, 'backend/migrations/default/1798070000000_undecided_applications_reminder/up.sql'), 'utf8');
  const content = sql.match(/'(<!DOCTYPE html>(?:[^']|'')*)'/)[1].replaceAll("''", "'");
  const render = (applications) =>
    createVariableReplacer({ user: organizer, course: { id: COURSE_ID, title: 'Coding' }, applications }, (v) => v)(content);

  it.each([
    ['with a first Session', '20.01.2027', /20\.01\.2027/, /keinen Session-Termin|no Session date/],
    ['without a Session date', '', /keinen Session-Termin[\s\S]*no Session date/, /automatisch ab|declines automatically/],
  ])('reads right %s', (_, declineDate, shown, hidden) => {
    const text = render({ undecidedCount: 3, declineDate, manageLink: 'https://edu.example/manage/course/42' });
    expect(text).toMatch(shown);
    expect(text).not.toMatch(hidden);
    expect(text).toContain('<strong>3</strong>');
    expect(text).toContain('href="https://edu.example/manage/course/42"');
    // Every placeholder and block is filled.
    expect(text).not.toMatch(/\[(?:Applications|User|Enrollment|#if|\/if)[^\]]*\]/);
  });
});
