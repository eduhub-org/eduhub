import fs from 'node:fs';
import { jest } from '@jest/globals';

const { default: settleRevokedOrder } = await import('../index.js');

const BUYER = '33333333-3333-4333-8333-333333333333';
const REVOKED_AT = '2027-01-20T12:05:00Z';
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) =>
  (typeof document === 'string' ? document : document?.loc?.source?.body ?? '').match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

// The default template as the migration ships it.
const sql = fs.readFileSync(
  new URL('../../../../backend/migrations/default/1798490000000_right_of_withdrawal/up.sql', import.meta.url),
  'utf8'
);
const CONTENT = sql.slice(sql.indexOf('<!DOCTYPE html>'), sql.indexOf('</html>') + '</html>'.length);

const invoice = (status) => ({ id: 70, status, grossTotal: 9800, stripePaymentIntentId: 'pi_7', stripeInvoiceId: 'in_7' });
const ticket = (id, fields = {}) => ({
  id,
  status: 'CONFIRMED',
  withdrawnAt: null,
  priceAtPurchase: 4900,
  vatRateAtPurchase: '19.00',
  TicketOption: { name: 'Regular' },
  TicketAddons: [],
  User: { firstName: 'Ada', lastName: 'Test' },
  ...fields,
});

/** A Hasura stand-in that keeps statuses, Refund rows and mails, so an event can be delivered again. */
function createClient(tickets, { invoiceStatus = 'PAID', failingMails = 0 } = {}) {
  const refunds = [];
  const mails = [];
  const ended = [];
  let mailFailures = failingMails;
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetRevokedOrder':
        return {
          Order_by_pk: {
            id: 7,
            userId: BUYER,
            created_at: '2027-01-15T10:00:00Z',
            revokedAt: REVOKED_AT,
            User: { id: BUYER, firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com', status: 'ACTIVE' },
            Course: { id: 42, title: 'Design Thinking' },
            CourseEnrollments: tickets.map(({ id }) => ({ id })),
          },
        };
      case 'OrderRevokedMailsSent':
        return { MailLog: mails };
      case 'GetEmailTemplate':
        return { MailTemplate: [] };
      case 'GetDefaultTemplate':
        return { MailTemplate: [{ subject: `[${variables.type}]`, content: CONTENT, from: 'noreply@example.com' }] };
      case 'InsertMailLog':
        if (mailFailures > 0) {
          mailFailures -= 1;
          throw new Error('Hasura is not reachable');
        }
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      case 'GetEnrollmentsForRefund':
        return {
          CourseEnrollment: tickets.map((row) => ({
            ...row,
            Order: {
              id: 7,
              status: 'COMPLETED',
              Course: { id: 42, title: 'Design Thinking', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' },
              Invoices: [invoice(invoiceStatus)],
              Refunds: refunds.map((r) => ({ ...r })),
            },
          })),
        };
      case 'CancelEnrollmentsWithRefund': {
        const changed = tickets.filter((t) => variables.enrollmentIds.includes(t.id) && variables.from.includes(t.status));
        changed.forEach((t) => { t.status = variables.status; });
        ended.push(...changed.map((t) => t.id));
        for (const row of [...variables.due, ...variables.owed]) refunds.push({ id: refunds.length + 1, ...row });
        return {
          update_CourseEnrollment: { returning: changed.map(({ id }) => ({ id })) },
          insert_Refund: { returning: variables.owed },
        };
      }
      case 'UpsertTicketRefund': {
        let row = refunds.find((r) => r.courseEnrollmentId === variables.courseEnrollmentId);
        if (!row) refunds.push((row = { id: refunds.length + 1, ...variables }));
        return { insert_Refund: { returning: [{ id: row.id, refusedCount: 0 }] } };
      }
      case 'RecordStripeRefund':
        Object.assign(refunds.find((r) => r.id === variables.id), { status: variables.status });
        return { update_Refund: { affected_rows: 1 } };
      default:
        return { update_Refund: { affected_rows: 0 }, delete_Refund: { affected_rows: 0 }, update_Invoice: { affected_rows: 1 } };
    }
  });
  return { client: { request }, refunds, mails, ended };
}

const createStripe = () => ({
  refunds: {
    list: jest.fn(async () => ({ data: [] })),
    create: jest.fn(async ({ amount, metadata }) => ({ id: `re_${metadata.refundId}`, status: 'succeeded', amount, metadata })),
  },
});

const settle = (client, stripe, { old = null } = {}) =>
  settleRevokedOrder(
    { body: { event: { op: 'UPDATE', data: { old: { id: 7, revokedAt: old }, new: { id: 7, revokedAt: REVOKED_AT } } } } },
    logger,
    { client, stripe }
  );

beforeEach(() => jest.clearAllMocks());

describe('settleRevokedOrder', () => {
  it('mails the receipt, cancels every Ticket and refunds each in full', async () => {
    const { client, mails, ended } = createClient([ticket(1), ticket(2)]);
    const stripe = createStripe();
    expect(await settle(client, stripe)).toEqual({ success: true });

    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'bea@example.com', metadata: { type: 'ORDER_REVOKED', orderId: 7 } });
    const { content } = mails[0];
    expect(content).toContain('Hiermit widerrufe ich den Vertrag über <strong>Design Thinking</strong>');
    expect(content).toContain('Nr. 7 vom 15. Januar 2027');
    expect(content).toContain('Eingegangen am: 20. Januar 2027 um 13:05 Uhr (Berlin)');
    expect(content).toContain('E-Mail: bea@example.com');
    expect(content).not.toMatch(/\[(Order|Revocation|User|Enrollment):/);

    expect(ended).toEqual([1, 2]);
    expect(stripe.refunds.create.mock.calls.map(([params]) => params.amount)).toEqual([4900, 4900]);
  });

  it('does nothing twice when the event is delivered again', async () => {
    const { client, mails } = createClient([ticket(1)]);
    const stripe = createStripe();
    await settle(client, stripe);
    expect(await settle(client, stripe)).toEqual({ success: true });
    expect(mails).toHaveLength(1);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
  });

  it('refunds although the mail failed, and is tried again', async () => {
    const { client, mails } = createClient([ticket(1)], { failingMails: 1 });
    const stripe = createStripe();
    expect(await settle(client, stripe)).toMatchObject({ success: false, retryable: true });
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(await settle(client, stripe)).toEqual({ success: true });
    expect(mails).toHaveLength(1);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
  });

  it('owes the refund while the direct debit is still being collected', async () => {
    const { client, refunds, ended } = createClient([ticket(1)], { invoiceStatus: 'ISSUED' });
    const stripe = createStripe();
    expect(await settle(client, stripe)).toEqual({ success: true });
    expect(ended).toEqual([1]);
    expect(refunds).toMatchObject([{ courseEnrollmentId: 1, status: 'OWED', amount: 4900 }]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('also refunds a Ticket the organizers cancelled without a refund', async () => {
    const { client, ended } = createClient([ticket(1, { status: 'CANCELLED' }), ticket(2)]);
    const stripe = createStripe();
    await settle(client, stripe);
    expect(ended).toEqual([2]);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(2);
  });

  it('ignores any other change of an Order', async () => {
    const { client } = createClient([ticket(1)]);
    expect(await settle(client, createStripe(), { old: REVOKED_AT })).toMatchObject({ messageKey: 'NO_ACTION_NEEDED' });
    expect(client.request).not.toHaveBeenCalled();
  });
});
