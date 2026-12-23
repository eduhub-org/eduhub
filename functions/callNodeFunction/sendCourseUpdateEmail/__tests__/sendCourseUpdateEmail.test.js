import { jest } from '@jest/globals';

const { default: sendCourseUpdateEmail } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) => String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const CONTENT = '<p>[Course:BasePrice] € / [Enrollment:Addons] / Total [Enrollment:TotalCost] €</p>';

/** A fake Hasura that keeps the queued mails. */
function createClient(enrollment) {
  const mails = [];
  const request = async (document, variables) => {
    switch (operationName(document)) {
      case 'GetEnrollmentForReceipt':
        return { CourseEnrollment_by_pk: enrollment };
      case 'GetEmailTemplate':
        return { MailTemplate: [] };
      case 'GetDefaultTemplate':
        return { MailTemplate: [{ subject: `[${variables.type}]`, content: CONTENT, from: 'noreply@example.com' }] };
      case 'InsertMailLog':
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  };
  return { client: { request }, mails };
}

/** A Ticket for 49 € with a dinner for 15,50 €, on a course without a base price. */
const ticketEnrollment = ({ user = {}, ...fields } = {}) => ({
  id: 9,
  status: 'CONFIRMED',
  orderId: 700,
  Order: { Refunds: [] },
  priceAtPurchase: 4900,
  created_at: '2026-12-20T10:00:00+00:00',
  User: { id: 'u-1', firstName: 'Ada', lastName: 'Test', email: 'ada@example.com', status: 'ACTIVE', ...user },
  Course: { id: 42, title: 'Design Thinking', basePrice: null, currency: 'EUR', Sessions: [] },
  CourseEnrollmentAddons: [],
  TicketAddons: [
    { orderId: 650, priceAtPurchase: 9900, TicketOption: { name: 'Earlier choice' } },
    { orderId: 700, priceAtPurchase: 1550, TicketOption: { name: 'Dinner' } },
  ],
  ...fields,
});

/** The direct debit of an invoice was collected. */
const collected = (client, invoice = {}) =>
  sendCourseUpdateEmail(
    {
      body: {
        table: { name: 'Invoice' },
        event: {
          op: 'UPDATE',
          data: {
            old: { id: 1, status: 'ISSUED' },
            new: { id: 1, status: 'PAID', courseEnrollmentId: 9, orderId: 700, grossTotal: 6450, ...invoice },
          },
        },
      },
    },
    logger,
    { client }
  );

describe('sendCourseUpdateEmail: a direct debit was collected', () => {
  it('confirms what the Ticket cost, not the base price of the course', async () => {
    const { client, mails } = createClient(ticketEnrollment());

    expect(await collected(client)).toMatchObject({ success: true, messageKey: 'PAYMENT_RECEIPT_QUEUED' });

    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'ada@example.com', subject: '[PAYMENT_RECEIPT]' });
    expect(mails[0].content).toContain('49,00 €');
    expect(mails[0].content).toContain('Dinner: 15,50 €');
    expect(mails[0].content).not.toContain('Earlier choice');
    expect(mails[0].content).toContain('Total 64,50 €');
  });

  it('confirms the whole payment of an Order for several people', async () => {
    const { client, mails } = createClient(ticketEnrollment());
    await collected(client, { grossTotal: 12900 });
    expect(mails[0].content).toContain('Total 129,00 €');
  });

  it('keeps base price and add-ons for a course without a Ticket', async () => {
    const { client, mails } = createClient(
      ticketEnrollment({
        orderId: null,
        Order: null,
        priceAtPurchase: null,
        TicketAddons: [],
        Course: { id: 42, title: 'Design Thinking', basePrice: 2000, currency: 'EUR', Sessions: [] },
        CourseEnrollmentAddons: [{ id: 1, priceAtPurchase: 500, currency: 'EUR', CourseAddonMapping: { id: 1, description: 'Lunch' } }],
      })
    );
    await collected(client, { orderId: null, grossTotal: 2500 });
    expect(mails[0].content).toContain('20,00 €');
    expect(mails[0].content).toContain('Lunch: 5,00 €');
    expect(mails[0].content).toContain('Total 25,00 €');
  });

  it('still confirms the payment of an application nobody has decided on', async () => {
    const { client, mails } = createClient(ticketEnrollment({ status: 'APPLIED' }));
    await collected(client);
    expect(mails).toHaveLength(1);
  });

  it.each([
    ['declined', { status: 'REJECTED' }],
    ['cancelled or withdrawn', { status: 'CANCELLED' }],
    ['aborted', { status: 'ABORTED' }],
    ['someone taken back in whose payment is refunded', { Order: { Refunds: [{ courseEnrollmentId: 9 }] } }],
    ['deleted', { user: { status: 'DELETED', email: 'anon@example.com' } }],
    ['someone who applied again with another Order', { orderId: 701 }],
  ])('mails nothing to %s', async (_, enrollment) => {
    const { client, mails } = createClient(ticketEnrollment(enrollment));
    expect(await collected(client)).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(mails).toEqual([]);
  });
});
