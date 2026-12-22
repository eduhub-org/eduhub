import { jest } from '@jest/globals';

const { default: sendRefundFailedEmail } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const person = (id, firstName, email) => ({ id, firstName, lastName: 'Test', email });

function createClient({ refund }) {
  const mails = [];
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetFailedRefundDetails':
        return { Refund_by_pk: refund };
      case 'GetEmailTemplate':
        return {
          MailTemplate: [
            {
              subject: 'Refund failed - [Enrollment:CourseId--Course:Name]',
              content: '<p>[User:FirstName]: [Refund:BuyerName] ([Refund:BuyerEmail]) [Refund:ParticipantName] [Refund:Amount] [Refund:FailureReason] [Refund:ManageLink]</p>',
              from: 'noreply@example.com',
            },
          ],
        };
      case 'InsertMailLog':
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { client: { request }, mails };
}

const REFUND = {
  id: 501,
  amount: 2950,
  currency: 'EUR',
  failureMessage: 'expired_or_canceled_card',
  CourseEnrollment: { User: { firstName: 'Gabi', lastName: 'Guest' } },
  Order: {
    User: person('b', 'Bea', 'bea@example.com'),
    Course: {
      id: 42,
      title: 'Design Thinking',
      CourseInstructors: [{ User: person('i', 'Ines', 'ines@example.com') }],
      Program: {
        type: 'EVENTS',
        Organization: {
          OrganizationAdmins: [
            { canManageEvents: true, User: person('o', 'Olaf', 'olaf@example.com') },
            { canManageCourses: true, User: person('x', 'Xenia', 'xenia@example.com') },
          ],
        },
      },
    },
  },
};

const event = (oldStatus, newStatus, stripeRefundId = 're_1') => ({
  body: {
    event: { op: 'UPDATE', data: { old: { id: 501, status: oldStatus }, new: { id: 501, status: newStatus, stripeRefundId } } },
  },
});

beforeEach(() => jest.clearAllMocks());

describe('sendRefundFailedEmail', () => {
  it('mails the instructors and the org admins of the course with buyer, holder, amount and reason', async () => {
    const { client, mails } = createClient({ refund: REFUND });

    const result = await sendRefundFailedEmail(event('PENDING', 'FAILED'), logger, { client });

    expect(result).toMatchObject({ success: true, queued: 2 });
    expect(mails.map((m) => m.to)).toEqual(['ines@example.com', 'olaf@example.com']);
    expect(mails[0].subject).toBe('Refund failed - Design Thinking');
    // Intl puts a no-break space before the euro sign.
    expect(mails[0].content).toMatch(/Ines: Bea Test \(bea@example\.com\) Gabi Guest 29,50\s€ expired_or_canceled_card https:\/\//);
    expect(mails[0].content).toContain('/manage/course/42');
  });

  it('mails also when refund.updated beat the action to the row', async () => {
    const { client, mails } = createClient({ refund: REFUND });
    await sendRefundFailedEmail(event('REQUESTED', 'FAILED'), logger, { client });
    expect(mails).toHaveLength(2);
  });

  it('mails nobody for a refund that never reached Stripe', async () => {
    const { client } = createClient({ refund: REFUND });

    const result = await sendRefundFailedEmail(event('REQUESTED', 'FAILED', null), logger, { client });

    expect(result.messageKey).toBe('NO_ACTION_NEEDED');
    expect(client.request).not.toHaveBeenCalled();
  });

  it.each([
    ['PENDING', 'SUCCEEDED'],
    ['FAILED', 'FAILED'],
  ])('ignores %s -> %s', async (from, to) => {
    const { client } = createClient({ refund: REFUND });
    expect((await sendRefundFailedEmail(event(from, to), logger, { client })).messageKey).toBe('NO_ACTION_NEEDED');
  });

  it("names the buyer as the holder of a released Order's refund", async () => {
    const { client, mails } = createClient({ refund: { ...REFUND, CourseEnrollment: null } });

    await sendRefundFailedEmail(event('SUCCEEDED', 'FAILED'), logger, { client });

    expect(mails[0].content).toContain('(bea@example.com) Bea Test 29,50');
  });
});
