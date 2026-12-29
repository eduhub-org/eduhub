import { jest } from '@jest/globals';

const { default: sendRefundFailedEmail } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const person = (id, firstName, email) => ({ id, firstName, lastName: 'Test', email });

const CONTENT =
  '<p>[User:FirstName]: [Refund:BuyerName] ([Refund:BuyerEmail]) [Refund:ParticipantName] [Refund:Amount] [Refund:FailureReason] [Refund:ManageLink]</p>';

function createClient({ refund, content = CONTENT }) {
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
              content,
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

  it('mails also when Stripe refused the refund at once, so it has no Stripe id', async () => {
    const { client, mails } = createClient({ refund: { ...REFUND, failureMessage: 'charge_disputed' } });

    await sendRefundFailedEmail(event('REQUESTED', 'FAILED', null), logger, { client });

    expect(mails.map((m) => m.to)).toEqual(['ines@example.com', 'olaf@example.com']);
    expect(mails[0].content).toContain('charge_disputed');
  });

  it("mails about a released Order's refund that is recorded as failed from the start", async () => {
    const { client, mails } = createClient({ refund: { ...REFUND, CourseEnrollment: null } });
    const inserted = { body: { event: { op: 'INSERT', data: { old: null, new: { id: 501, status: 'FAILED' } } } } };

    await sendRefundFailedEmail(inserted, logger, { client });

    expect(mails).toHaveLength(2);
  });

  it('mails again when a new attempt fails', async () => {
    const { client, mails } = createClient({ refund: REFUND });
    await sendRefundFailedEmail(event('REQUESTED', 'FAILED'), logger, { client });
    await sendRefundFailedEmail(event('FAILED', 'REQUESTED'), logger, { client });
    expect(mails).toHaveLength(2);
    await sendRefundFailedEmail(event('REQUESTED', 'FAILED'), logger, { client });
    expect(mails).toHaveLength(4);
  });

  it.each([
    ['a refund EduHub can make again', REFUND, 'try again'],
    ['one with a credit note, which counts as settled', { ...REFUND, stripeCreditNoteId: 'cn_1' }, 'by hand'],
    ["a released Order's, which is on nobody's row", { ...REFUND, CourseEnrollment: null }, 'by hand'],
  ])('says what to do about %s', async (_, refund, advice) => {
    const { client, mails } = createClient({
      refund,
      content: '<p>[#if:RetryInEduHub]try again[/if:RetryInEduHub][#if:SettleByHand]by hand[/if:SettleByHand]</p>',
    });
    await sendRefundFailedEmail(event('SUCCEEDED', 'FAILED'), logger, { client });
    expect(mails[0].content).toBe(`<p>${advice}</p>`);
  });

  it('asks Hasura to deliver the event again only while nobody was mailed', async () => {
    const { client, mails } = createClient({ refund: REFUND });
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'InsertMailLog') throw new Error('timeout');
      return answer(document, variables);
    });
    expect(await sendRefundFailedEmail(event('REQUESTED', 'FAILED'), logger, { client })).toMatchObject({ success: false, retryable: true });

    // One organizer got the mail: a second delivery would mail them twice.
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'InsertMailLog' && variables.to === 'olaf@example.com') throw new Error('timeout');
      return answer(document, variables);
    });
    expect((await sendRefundFailedEmail(event('REQUESTED', 'FAILED'), logger, { client })).retryable).toBeFalsy();
    expect(mails.map((m) => m.to)).toEqual(['ines@example.com']);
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
