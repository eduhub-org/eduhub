import { jest } from '@jest/globals';

const { default: sendApplicationReceivedEmail } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) => String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

// The amounts as the default template shows them.
const CONTENT =
  '<p>[User:FirstName] / [Enrollment:CourseId--Course:Name] / [Enrollment:CreatedAt] / ' +
  '[Course:BasePrice] € / [Enrollment:Addons] / Total [Enrollment:TotalCost] €</p>';

/** A fake Hasura that keeps the queued mails, so a repeated event finds the first one. */
function createClient(order, { failingInserts = 0 } = {}) {
  const mails = [];
  let failures = failingInserts;
  const request = async (document, variables) => {
    switch (operationName(document)) {
      case 'GetApplicationOrder':
        return {
          Order_by_pk: { ...order, CourseEnrollments: order.CourseEnrollments.filter((e) => e.status === 'APPLIED' && !e.isTest) },
        };
      case 'ApplicationReceivedMailsSent':
        return {
          MailLog: mails.filter((m) => Object.entries(variables.metadata).every(([key, value]) => m.metadata?.[key] === value)),
        };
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

/** An application for 49 € with a dinner for 15,50 €, on a course whose base price is not charged. */
const applicationOrder = ({ enrollment = {}, user = {}, ...order } = {}) => ({
  id: 700,
  created_at: '2026-12-20T10:00:00+00:00',
  Course: { id: 42, title: 'Design Thinking', registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', basePrice: 99900, Sessions: [] },
  CourseEnrollments: [
    {
      id: 9,
      status: 'APPLIED',
      isTest: false,
      created_at: '2026-11-01T10:00:00+00:00',
      priceAtPurchase: 4900,
      User: { id: 'u-1', firstName: 'Ada', lastName: 'Test', email: 'ada@example.com', status: 'ACTIVE', ...user },
      ...enrollment,
    },
  ],
  TicketAddons: [{ courseEnrollmentId: 9, priceAtPurchase: 1550, TicketOption: { name: 'Dinner & Drinks' } }],
  ...order,
});

const orderEvent = (oldStatus, newStatus) => ({
  body: { event: { op: 'UPDATE', data: { old: { id: 700, status: oldStatus }, new: { id: 700, status: newStatus } } } },
});

const send = (client, oldStatus = 'OPEN', newStatus = 'COMPLETED') =>
  sendApplicationReceivedEmail(orderEvent(oldStatus, newStatus), logger, { client });

beforeEach(() => jest.clearAllMocks());

describe('sendApplicationReceivedEmail', () => {
  it("mails the applicant the Ticket's own prices once the Order is completed", async () => {
    const { client, mails } = createClient(applicationOrder());

    const result = await send(client);

    expect(result).toMatchObject({ success: true, messageKey: 'EMAIL_QUEUED_SUCCESS' });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'ada@example.com', subject: '[APPLICATION_RECEIVED_PAID]', status: 'READY_TO_SEND' });
    expect(mails[0].content).toContain('Ada / Design Thinking / 20. Dezember 2026 / 49,00 €');
    expect(mails[0].content).toContain('Dinner &amp; Drinks: 15,50 €');
    expect(mails[0].content).toContain('Total 64,50 €');
  });

  it('mails a direct debit at checkout, when its money is still to come', async () => {
    // The webhook completes the Order of a direct debit like a paid one; its invoice stays ISSUED.
    const { client, mails } = createClient(applicationOrder({ Invoices: [{ status: 'ISSUED' }] }));
    await send(client);
    expect(mails.map((m) => m.subject)).toEqual(['[APPLICATION_RECEIVED_PAID]']);
    expect(mails[0].content).toContain('Total 64,50 €');
  });

  it('mails a free tier without speaking of a payment or of the base price', async () => {
    const { client, mails } = createClient(applicationOrder({ enrollment: { priceAtPurchase: 0 }, TicketAddons: [] }));
    await send(client);
    expect(mails.map((m) => m.subject)).toEqual(['[APPLICATION_RECEIVED]']);
    expect(mails[0].content).toContain('Total 0,00 €');
    expect(mails[0].content).not.toContain('999');
  });

  it('mails a free tier with a paid add-on as paid', async () => {
    const { client, mails } = createClient(applicationOrder({ enrollment: { priceAtPurchase: 0 } }));
    await send(client);
    expect(mails.map((m) => m.subject)).toEqual(['[APPLICATION_RECEIVED_PAID]']);
    expect(mails[0].content).toContain('Total 15,50 €');
  });

  it('mails once when the event is delivered again', async () => {
    const { client, mails } = createClient(applicationOrder());
    await send(client);
    expect(await send(client)).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toHaveLength(1);
  });

  it('mails when a checkout is paid after it was marked expired', async () => {
    const { client, mails } = createClient(applicationOrder());
    await send(client, 'EXPIRED');
    expect(mails).toHaveLength(1);
  });

  it.each([
    ['is left unpaid', 'OPEN', 'EXPIRED'],
    ['is released', 'OPEN', 'FAILED'],
    ['bounces later', 'COMPLETED', 'FAILED'],
  ])('mails nobody when the checkout %s', async (_, oldStatus, newStatus) => {
    const { client, mails } = createClient(applicationOrder());
    expect(await send(client, oldStatus, newStatus)).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toHaveLength(0);
  });

  it.each([
    ['who was accepted meanwhile', { enrollment: { status: 'CONFIRMED' } }],
    ['whose data was deleted', { user: { status: 'DELETED' } }],
    ['on a course with direct registration', { Course: { ...applicationOrder().Course, registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' } }],
  ])('mails nobody %s', async (_, overrides) => {
    const { client, mails } = createClient(applicationOrder(overrides));
    expect(await send(client)).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toHaveLength(0);
  });

  it('asks to be tried again when the mail could not be queued, and then mails once', async () => {
    const { client, mails } = createClient(applicationOrder(), { failingInserts: 1 });
    expect(await send(client)).toMatchObject({ success: false, retryable: true });
    expect(await send(client)).toMatchObject({ success: true });
    expect(mails).toHaveLength(1);
  });
});
