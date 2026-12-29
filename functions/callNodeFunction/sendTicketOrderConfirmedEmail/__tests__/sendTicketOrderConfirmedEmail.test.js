import fs from 'node:fs';
import { jest } from '@jest/globals';

const { default: sendTicketOrderConfirmedEmail } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

// The default template as the migration ships it.
const sql = fs.readFileSync(
  new URL('../../../../backend/migrations/default/1798485600000_ticket_order_confirmed_mail/up.sql', import.meta.url),
  'utf8'
);
const CONTENT = sql.slice(sql.indexOf('<!DOCTYPE html>'), sql.indexOf('</html>') + '</html>'.length);

function createClient(order, { failingInserts = 0 } = {}) {
  const mails = [];
  let failures = failingInserts;
  const request = async (document, variables) => {
    switch (operationName(document)) {
      case 'GetConfirmedTicketOrder':
        return { Order_by_pk: order };
      case 'TicketOrderConfirmedMailsSent':
        return { MailLog: mails.filter((m) => m.metadata.orderId === variables.metadata.orderId) };
      case 'GetEmailTemplate':
        return { MailTemplate: [] };
      case 'GetDefaultTemplate':
        return { MailTemplate: [{ subject: `[${variables.type}]`, content: CONTENT, from: 'noreply@example.com' }] };
      case 'InsertMailLog':
        if (failures > 0) {
          failures -= 1;
          throw new Error('Hasura is not reachable');
        }
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  };
  return { client: { request }, mails };
}

const person = (id, userId, firstName, priceAtPurchase) => ({
  id, userId, priceAtPurchase, TicketOption: { name: 'Regular' }, User: { firstName, lastName: 'Test' },
});

/** Bea buys for Ada (49 € and a dinner for 15,50 €) and Bo (49 €), without taking part. */
const order = (overrides = {}) => ({
  id: 700,
  status: 'COMPLETED',
  userId: 'bea',
  created_at: '2026-12-20T10:00:00+00:00',
  User: { id: 'bea', firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com', status: 'ACTIVE' },
  Course: { id: 42, title: 'Design Thinking', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', Sessions: [] },
  CourseEnrollments: [person(9, 'ada', 'Ada', 4900), person(10, 'bo', 'Bo <b>', 4900)],
  TicketAddons: [{ courseEnrollmentId: 9, priceAtPurchase: 1550, TicketOption: { name: 'Dinner & Drinks' } }],
  ...overrides,
});

const send = (client, oldStatus = 'OPEN', newStatus = 'COMPLETED') =>
  sendTicketOrderConfirmedEmail(
    { body: { event: { op: 'UPDATE', data: { old: { id: 700, status: oldStatus }, new: { id: 700, status: newStatus } } } } },
    logger,
    { client }
  );

beforeEach(() => jest.clearAllMocks());

describe('sendTicketOrderConfirmedEmail', () => {
  it.each([
    ['says that and how the order can be withdrawn from', { rightOfWithdrawal: true, earlyStartAcceptedAt: null }, 'binnen 14 Tagen', 'Du hast verlangt'],
    ['confirms that an early start was asked for', { rightOfWithdrawal: true, earlyStartAcceptedAt: '2026-12-20T09:59:00Z' }, 'Du hast verlangt', 'kein Widerrufsrecht, weil'],
    ['says that there is no right of withdrawal', { rightOfWithdrawal: false }, 'kein Widerrufsrecht, weil', 'Vertrag widerrufen</a>'],
    ['says nothing when it was not recorded', {}, 'Allgemeine Geschäftsbedingungen', 'Right of withdrawal:</strong>'],
  ])('%s', async (_, fields, shown, hidden) => {
    const { client, mails } = createClient(order(fields));
    await send(client);
    expect(mails[0].content).toContain(shown);
    expect(mails[0].content).not.toContain(hidden);
  });

  it('mails a buyer who does not take part every Ticket, the total and the terms', async () => {
    const { client, mails } = createClient(order());
    expect(await send(client)).toMatchObject({ success: true, messageKey: 'EMAIL_QUEUED_SUCCESS' });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'bea@example.com', subject: '[TICKET_ORDER_CONFIRMED]' });
    const { content } = mails[0];
    expect(content).toContain('<li>Ada Test: Regular, Dinner &amp; Drinks – 64,50 €</li>');
    expect(content).toContain('<li>Bo &lt;b&gt; Test: Regular – 49,00 €</li>');
    expect(content).toContain('113,50 €');
    expect(content).toContain('20. Dezember 2026');
    expect(content).toContain('<h2>§ 3 Vertragsschluss und Vertragsparteien</h2>');
    expect(content).not.toMatch(/\[(#if|\/if|System|Order|User|Course|Enrollment):?/);
  });

  it('speaks of no payment and no terms when nothing was paid', async () => {
    const { client, mails } = createClient(
      order({ CourseEnrollments: [person(9, 'ada', 'Ada', 0)], TicketAddons: [] })
    );
    await send(client);
    expect(mails[0].content).toContain('<li>Ada Test: Regular – 0,00 €</li>');
    expect(mails[0].content).not.toMatch(/Gesamtbetrag|Lastschrift|§ 1/);
  });

  it('leaves a buyer with a paid Ticket of their own to the mail about it', async () => {
    const { client, mails } = createClient(
      order({ CourseEnrollments: [person(8, 'bea', 'Bea', 4900), person(9, 'ada', 'Ada', 4900)] })
    );
    expect(await send(client)).toMatchObject({ messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toHaveLength(0);
  });

  it('mails a buyer whose own Ticket is free when the others cost something, not when all are free', async () => {
    const paid = createClient(order({ CourseEnrollments: [person(8, 'bea', 'Bea', 0), person(9, 'ada', 'Ada', 4900)] }));
    await send(paid.client);
    expect(paid.mails).toHaveLength(1);
    const free = createClient(
      order({ CourseEnrollments: [person(8, 'bea', 'Bea', 0), person(9, 'ada', 'Ada', 0)], TicketAddons: [] })
    );
    await send(free.client);
    expect(free.mails).toHaveLength(0);
  });

  it.each([
    ['a course with application', { Course: { id: 42, registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT' } }],
    ['an Order whose debit bounced', { status: 'FAILED' }],
    ['a deleted buyer', { User: { id: 'bea', email: 'x@example.com', status: 'DELETED' } }],
  ])('mails nothing for %s', async (_case, overrides) => {
    const { client, mails } = createClient(order(overrides));
    expect(await send(client)).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toHaveLength(0);
  });

  it('mails only when the Order becomes completed, and once per Order', async () => {
    const { client, mails } = createClient(order());
    await send(client, 'OPEN', 'EXPIRED');
    await send(client, 'COMPLETED', 'COMPLETED');
    expect(mails).toHaveLength(0);
    await send(client);
    await send(client);
    expect(mails).toHaveLength(1);
  });

  it('asks Hasura to try again when the mail could not be queued', async () => {
    const { client, mails } = createClient(order(), { failingInserts: 1 });
    expect(await send(client)).toMatchObject({ success: false, retryable: true });
    expect(await send(client)).toMatchObject({ success: true });
    expect(mails).toHaveLength(1);
  });
});
