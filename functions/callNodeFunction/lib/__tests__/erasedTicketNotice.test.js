import { jest } from '@jest/globals';

const { notifyOrganizersOfErasedTickets, paidTicketsHeld } = await import('../erasedTicketNotice.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
const HOLDER = 'holder';

const ticket = ({ isPaid = true, buyerId = 'b' } = {}) => ({
  id: 9,
  isPaid,
  priceAtPurchase: 4900,
  TicketAddons: [{ orderId: 7, priceAtPurchase: 1000 }, { orderId: 3, priceAtPurchase: 500 }],
  Order: { id: 7, userId: buyerId, User: { firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com' } },
  Course: { id: 42, title: 'Design Thinking', CourseInstructors: [{ User: { id: 'i', firstName: 'Ines', email: 'ines@example.com' } }] },
});

function createClient(tickets) {
  const mails = [];
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetTicketsHeldBeforeErasure':
        return { CourseEnrollment: tickets };
      case 'GetEmailTemplate':
        return { MailTemplate: [{ subject: '[Enrollment:CourseId--Course:Name]', content: '[Refund:Amount] | [Refund:BuyerName] | [Refund:ManageLink]', from: 'noreply@example.com' }] };
      case 'InsertMailLog':
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { client: { request }, mails };
}

beforeEach(() => jest.clearAllMocks());

it('tells the organizers the amount and the buyer of a paid Ticket', async () => {
  const { client, mails } = createClient([ticket(), ticket({ isPaid: false })]);
  const tickets = await paidTicketsHeld(client, logger, HOLDER);
  expect(tickets).toHaveLength(1);
  await notifyOrganizersOfErasedTickets(client, logger, HOLDER, tickets);
  expect(mails.map((m) => m.to)).toEqual(['ines@example.com']);
  expect(mails[0].content).toMatch(/^59,00\s€ \| Bea Buyer \(bea@example\.com\) \| .*\/manage\/course\/42$/);
});

it('does not name the deleted person when they bought the Ticket themselves', async () => {
  const { client, mails } = createClient([]);
  await notifyOrganizersOfErasedTickets(client, logger, HOLDER, [ticket({ buyerId: HOLDER })]);
  expect(mails[0].content).not.toMatch(/Bea|bea@/);
});

it('never stops a deletion', async () => {
  const client = { request: jest.fn().mockRejectedValue(new Error('down')) };
  expect(await paidTicketsHeld(client, logger, HOLDER)).toEqual([]);
  await expect(notifyOrganizersOfErasedTickets(client, logger, HOLDER, [ticket()])).resolves.toBeUndefined();
  expect(logger.error).toHaveBeenCalled();
});
