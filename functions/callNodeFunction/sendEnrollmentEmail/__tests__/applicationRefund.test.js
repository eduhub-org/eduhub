import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { jest } from '@jest/globals';
import { GraphQLClient } from 'graphql-request';

import sendEnrollmentEmail from '../index.js';

/**
 * Issue #2374: the mail that ends an undecided paid application also announces its full refund.
 * The templates are the ones the migration ships.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const sql = fs.readFileSync(
  path.join(ROOT, 'backend/migrations/default/1798040000000_paid_application_ended_mails/up.sql'),
  'utf8'
);
const shipped = Object.fromEntries(
  [...sql.matchAll(/SELECT\s+'(\w+)', NULL,\s+'((?:[^']|'')*)',\s+'((?:[^']|'')*)'/g)].map(([, type, subject, content]) => [
    type,
    { type, subject: subject.replaceAll("''", "'"), content: content.replaceAll("''", "'"), from: 'noreply@opencampus.sh' },
  ])
);

const APPLICANT = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', firstName: 'Ada', lastName: 'Love', email: 'ada@example.com', status: 'ACTIVE' };
const ENDED_AT = '2026-12-01T10:00:00.123456+00:00';
const DECLINED = 'APPLICATION_DECLINED_PAID';
const WITHDRAWN = 'APPLICATION_WITHDRAWN_PAID';
const logger = { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };

/** The Refund row written together with the end of the application. */
const refundRow = (fields = {}) => ({
  courseEnrollmentId: 1,
  orderId: 700,
  amount: 6400,
  ticketParts: [{ name: 'Regular', price: 4900, vatRate: 0 }, { name: 'Dinner', price: 1500, vatRate: 0 }],
  currency: 'EUR',
  status: 'REQUESTED',
  stripeCreditNoteId: null,
  updated_at: ENDED_AT,
  Order: { status: 'COMPLETED' },
  ...fields,
});

/** Ends enrollment 1, bought with Order 700, and returns the mails that were queued. */
async function end({
  from = 'APPLIED',
  to = 'REJECTED',
  withdrawnAt = null,
  refunds = [refundRow()],
  registrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT',
  now = {},
  user = APPLICANT,
}) {
  const mails = [];
  jest.spyOn(GraphQLClient.prototype, 'request').mockImplementation(async (document, variables) => {
    const name = String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
    switch (name) {
      case 'GetEnrollmentDetails':
        return {
          CourseEnrollment_by_pk: {
            id: 1, status: to, priceAtPurchase: 4900, User: user,
            Course: { id: 101, title: 'Data Science', registrationType, Sessions: [] },
            Invoices: [], CourseEnrollmentAddons: [], TicketAddons: [],
            Order: { id: 700, userId: APPLICANT.id, status: 'COMPLETED', User: APPLICANT },
            ...now,
          },
        };
      case 'GetRefundOfEndedApplication':
        return { Refund: refunds.filter((r) => r.courseEnrollmentId === variables.enrollmentId && r.orderId === variables.orderId) };
      case 'GetEmailTemplate':
        return { MailTemplate: [] };
      case 'GetDefaultTemplate':
        return { MailTemplate: [shipped[variables.type] ?? { subject: variables.type, content: '<p>[User:FirstName]</p>', from: 'x@example.com' }] };
      case 'GetAppSettings':
        return { AppSettings: [{ timeZone: 'Europe/Berlin' }] };
      case 'InsertMailLog':
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${name}`);
    }
  });
  const row = { id: 1, userId: APPLICANT.id, courseId: 101, orderId: 700 };
  await sendEnrollmentEmail(
    { body: { event: { op: 'UPDATE', data: { old: { ...row, status: from }, new: { ...row, status: to, withdrawnAt, updated_at: ENDED_AT } } } } },
    logger
  );
  return mails;
}

/** The shipped template a mail was written from; for any other type its subject, which end() sets to the type. */
const templateTypeOf = (mail) =>
  Object.keys(shipped).find((type) => mail.subject.startsWith(shipped[type].subject.split('[')[0])) ?? mail.subject;
const DEBIT = [/Lastschrift/, /direct debit/];

afterEach(() => jest.restoreAllMocks());

describe('the end of a paid application', () => {
  it.each([
    ['declined', { to: 'REJECTED' }, DECLINED],
    ['withdrawn', { to: 'CANCELLED', withdrawnAt: ENDED_AT }, WITHDRAWN],
    ['cancelled by an organizer', { to: 'CANCELLED' }, DECLINED],
    ['declined from the waitlist', { from: 'WAITLIST' }, DECLINED],
    ['declined after the course went back to applications without payment', { registrationType: 'APPROVAL_WITH_INPUT' }, DECLINED],
    ['cancelled after the course was switched to direct registration', { to: 'CANCELLED', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' }, DECLINED],
  ])('%s: one mail, with the full amount in both languages', async (_, change, type) => {
    const mails = await end(change);

    expect(mails).toHaveLength(1);
    const [mail] = mails;
    expect(templateTypeOf(mail)).toBe(type);
    expect(mail.to).toBe(APPLICANT.email);
    expect(mail.content.match(/64,00\s€/g)).toHaveLength(2);
    expect(`${mail.subject} ${mail.content}`).not.toMatch(/\[[#/A-Z][^\]]*\]/i);
    DEBIT.forEach((sentence) => expect(mail.content).not.toMatch(sentence));
  });

  it.each([
    ['declined', { to: 'REJECTED' }],
    ['withdrawn', { to: 'CANCELLED', withdrawnAt: ENDED_AT }],
  ])('%s while the direct debit is being collected: says that the refund follows', async (_, change) => {
    const [mail] = await end({ ...change, refunds: [refundRow({ status: 'OWED' })] });
    DEBIT.forEach((sentence) => expect(mail.content).toMatch(sentence));
    expect(mail.content).not.toMatch(/\[[#/]if/);
  });

  it('names the amount of its own Order when the person has applied again already', async () => {
    const [mail] = await end({
      to: 'CANCELLED',
      withdrawnAt: ENDED_AT,
      now: { status: 'APPLIED', priceAtPurchase: 9900, Order: { id: 701, userId: APPLICANT.id, status: 'OPEN', User: APPLICANT } },
      refunds: [refundRow(), refundRow({ orderId: 701, amount: 9900, ticketParts: [{ name: 'Regular', price: 9900, vatRate: 0 }] })],
    });
    expect(templateTypeOf(mail)).toBe(WITHDRAWN);
    expect(mail.content).toMatch(/64,00\s€/);
    expect(mail.content).not.toContain('99,00');
  });

  it('announces the refund also when Stripe has refused it by now: it is still owed', async () => {
    const [mail] = await end({ refunds: [refundRow({ status: 'FAILED' })] });
    expect(templateTypeOf(mail)).toBe(DECLINED);
  });

  it.each([
    ['not retried yet', { status: 'FAILED', updated_at: '2026-11-01T10:00:00+00:00' }],
    ['made again already', { status: 'SUCCEEDED', updated_at: '2026-12-01T10:00:05+00:00' }],
  ])('names the full amount when an earlier partial refund failed, %s', async (_, fields) => {
    const [mail] = await end({ refunds: [refundRow({ amount: 3000, ...fields })] });
    expect(templateTypeOf(mail)).toBe(DECLINED);
    expect(mail.content.match(/64,00\s€/g)).toHaveLength(2);
  });

  it('mails nobody whose data was deleted', async () => {
    expect(await end({ to: 'CANCELLED', withdrawnAt: ENDED_AT, user: { ...APPLICANT, status: 'DELETED' } })).toEqual([]);
  });
});

describe("today's mail stays", () => {
  it.each([
    ['a declined free tier', { refunds: [] }, 'DECLINE'],
    ['a cancelled free tier', { to: 'CANCELLED', refunds: [] }, 'ENROLLMENT_CANCELLED'],
    ['a declined application without payment', { registrationType: 'APPROVAL_WITH_INPUT', refunds: [], now: { Order: null } }, 'DECLINE'],
    ['an accepted person who is cancelled with a refund', { from: 'CONFIRMED', to: 'CANCELLED' }, 'ENROLLMENT_CANCELLED'],
    [
      'someone put back on the list and declined again after the money went back',
      { refunds: [refundRow({ status: 'SUCCEEDED', updated_at: '2026-11-01T10:00:00+00:00' })] },
      'DECLINE',
    ],
    ['someone whose direct debit bounced in the meantime', { refunds: [refundRow({ Order: { status: 'FAILED' } })] }, 'DECLINE'],
  ])('for %s', async (_, change, subject) => {
    const mails = await end(change);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(subject);
  });
});
