import { jest } from '@jest/globals';
import { GraphQLClient } from 'graphql-request';

// Mock logger
const mockLogger = {
  info: jest.fn(),
  debug: jest.fn(),
  error: jest.fn(),
  warn: jest.fn()
};

describe('sendEnrollmentEmail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should be a function', async () => {
    const { default: sendEnrollmentEmail } = await import('../index.js');
    expect(typeof sendEnrollmentEmail).toBe('function');
  });

  it('should handle DELETE operations correctly', async () => {
    const { default: sendEnrollmentEmail } = await import('../index.js');

    const req = {
      body: {
        event: {
          op: 'DELETE',
          data: {
            new: { id: 1, status: 'APPLIED' },
            old: null
          }
        }
      }
    };

    const result = await sendEnrollmentEmail(req, mockLogger);

    expect(result.success).toBe(true);
    expect(result.messageKey).toBe('NO_ACTION_NEEDED');
    expect(result.message).toBe('No action needed for this operation');
  });

  it('should handle UPDATE operations (Hasura filters unchanged values)', async () => {
    const { default: sendEnrollmentEmail } = await import('../index.js');

    const req = {
      body: {
        event: {
          op: 'UPDATE',
          data: {
            new: { id: 1, status: 'APPLIED' },
            old: { id: 1, status: 'APPLIED' }
          }
        }
      }
    };

    // Note: In practice, Hasura event triggers only fire when values actually change
    // This test scenario shouldn't occur in real usage, but we test the function behavior
    const result = await sendEnrollmentEmail(req, mockLogger);

    // Function will attempt to process but fail due to missing GraphQL setup in test
    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('EMAIL_PROCESSING_FAILED');
  });

  it('should attempt to process valid enrollment status changes', async () => {
    const { default: sendEnrollmentEmail } = await import('../index.js');

    const req = {
      body: {
        event: {
          op: 'UPDATE',
          data: {
            new: {
              id: 1,
              status: 'INVITED',
              userId: 'user-123',
              courseId: 101,
              created_at: '2024-01-15T10:00:00Z'
            },
            old: {
              id: 1,
              status: 'APPLIED',
              userId: 'user-123',
              courseId: 101
            }
          }
        }
      }
    };

    try {
      await sendEnrollmentEmail(req, mockLogger);
      // The function will likely fail due to GraphQL connection, but that's expected in this test environment
    } catch (error) {
      // This is expected since we don't have a real GraphQL endpoint
      expect(error).toBeDefined();
    }

    // At minimum, it should have logged the start message
    expect(mockLogger.info).toHaveBeenCalledWith('########## Send Enrollment Email ##########');
  });
});

describe('registration confirmation templates', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['CONFIRMED', 'ACTIVE', 'DIRECT_CONFIRMATION', 'REGISTRATION_CONFIRMED'],
    ['CONFIRMED', 'ACTIVE', 'DIRECT_WITH_INPUT', 'REGISTRATION_CONFIRMED'],
    ['CONFIRMED', 'ACTIVE', 'DIRECT_CONFIRMATION_AND_PAYMENT', 'REGISTRATION_CONFIRMED'],
    ['CONFIRMED', 'ACTIVE', 'DIRECT_WITH_INPUT_AND_PAYMENT', 'REGISTRATION_CONFIRMED'],
    ['REGISTERED', 'GUEST', 'DIRECT_CONFIRMATION', 'REGISTRATION_CONFIRMED'],
    ['REGISTERED', 'GUEST', 'DIRECT_WITH_INPUT', 'REGISTRATION_CONFIRMED'],
    ['CONFIRMED', 'ACTIVE', 'APPROVAL_WITH_INPUT', 'APPLICATION_CONFIRMED'],
    ['CONFIRMED', 'ACTIVE', 'APPROVAL_WITH_INPUT_AND_PAYMENT', 'APPLICATION_CONFIRMED'],
  ])('%s / %s / %s queues %s', async (status, userStatus, registrationType, templateType) => {
    await checkMail({ status, userStatus, registrationType, templateType });
  });

  it('falls back to the default registration template', async () => {
    await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'REGISTRATION_CONFIRMED', fallback: true,
    });
  });

  it('confirms a place given from the waitlist', async () => {
    await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'WAITLIST_CONFIRMED', oldStatus: 'WAITLIST',
    });
  });

  it('attaches the course sessions as a calendar file to a confirmation', async () => {
    const mail = await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'REGISTRATION_CONFIRMED', sessions: [SESSION],
    });
    expect(mail.attachments).toEqual([
      { content: expect.stringContaining('UID:session-5@'), filename: 'kurs-101.ics', contentType: 'text/calendar' },
    ]);
  });

  it('still sends the confirmation when the calendar cannot be built', async () => {
    const mail = await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'REGISTRATION_CONFIRMED', sessions: [{ ...SESSION, startDateTime: 'not a date' }],
    });
    expect(mail.attachments).toBeNull();
    expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining('Calendar generation failed'));
  });

  it('attaches no calendar when the course has no sessions yet', async () => {
    const mail = await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'REGISTRATION_CONFIRMED',
    });
    expect(mail.attachments).toBeNull();
  });

  it('attaches no calendar to an invitation', async () => {
    const mail = await checkMail({
      status: 'INVITED', userStatus: 'ACTIVE', registrationType: 'APPROVAL_WITH_INPUT',
      templateType: 'WAITLIST_PROMOTED', oldStatus: 'WAITLIST', sessions: [SESSION],
    });
    expect(mail.attachments).toBeNull();
  });

  it.each(['DIRECT_CONFIRMATION_AND_PAYMENT', 'APPROVAL_WITH_INPUT_AND_PAYMENT'])(
    'asks for payment when inviting on a paid course (%s)',
    async (registrationType) => {
      await checkMail({
        status: 'INVITED', userStatus: 'ACTIVE', registrationType,
        templateType: 'WAITLIST_PROMOTED_PAYMENT', oldStatus: 'WAITLIST',
      });
    }
  );

  it('invites from the waitlist with the promotion email', async () => {
    await checkMail({
      status: 'INVITED', userStatus: 'ACTIVE', registrationType: 'APPROVAL_WITH_INPUT',
      templateType: 'WAITLIST_PROMOTED', oldStatus: 'WAITLIST',
    });
  });
});

// ADR 0012: a new guest enrollment is only ever CONFIRMED when an Organizer
// enrolls the guest (the public form creates REGISTERED, the account search
// lists active accounts only), so that insert sends the information mail with
// the privacy policy and their manage link. Later status changes, which the
// applications table makes too, keep the ordinary mails the frontend predicts.
describe('guest enrolled by an organizer', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['DIRECT_CONFIRMATION', 'APPROVAL_WITH_INPUT', 'DIRECT_CONFIRMATION_AND_PAYMENT'])(
    'a new CONFIRMED guest enrollment on %s queues GUEST_ENROLLED_BY_ORGANIZER',
    async (registrationType) => {
      await checkMail({
        status: 'CONFIRMED', userStatus: 'GUEST', registrationType,
        templateType: 'GUEST_ENROLLED_BY_ORGANIZER',
      });
    }
  );

  it.each(['CANCELLED', 'ABORTED', 'COMPLETED'])(
    'keeps the ordinary confirmation when a %s guest registration is confirmed again',
    async (oldStatus) => {
      // The guest may have typed in their own data; the information mail would say otherwise.
      await checkMail({
        status: 'CONFIRMED', userStatus: 'GUEST', registrationType: 'DIRECT_CONFIRMATION',
        templateType: 'REGISTRATION_CONFIRMED', oldStatus,
      });
    }
  );

  it('carries the course calendar like the other confirmations', async () => {
    const mail = await checkMail({
      status: 'CONFIRMED', userStatus: 'GUEST', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'GUEST_ENROLLED_BY_ORGANIZER', sessions: [SESSION],
    });
    expect(mail.attachments).toHaveLength(1);
  });

  it('keeps the ordinary confirmation for a guest who registered themself', async () => {
    await checkMail({
      status: 'CONFIRMED', userStatus: 'GUEST', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'REGISTRATION_CONFIRMED', oldStatus: 'REGISTERED',
    });
  });

  it('keeps the waitlist mail for a guest moved up from the waitlist', async () => {
    await checkMail({
      status: 'CONFIRMED', userStatus: 'GUEST', registrationType: 'DIRECT_CONFIRMATION',
      templateType: 'WAITLIST_CONFIRMED', oldStatus: 'WAITLIST',
    });
  });
});

// Several Tickets in one Order (#2337): the other people hear from the buyer's purchase once it is
// paid, not before.
describe('Ticket bought by someone else', () => {
  afterEach(() => jest.restoreAllMocks());
  const BOUGHT_BY_OTHER = { userId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', User: { firstName: 'Bea', lastName: 'Buyer' } };

  it.each(['GUEST', 'ACTIVE'])('a paid Ticket of a %s queues TICKET_BOUGHT_FOR_YOU naming the buyer', async (userStatus) => {
    const mail = await checkMail({
      status: 'CONFIRMED', userStatus, registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
      templateType: 'TICKET_BOUGHT_FOR_YOU', oldStatus: 'APPLIED', order: BOUGHT_BY_OTHER,
      content: '<html><body>Hello [User:FirstName], [Order:BuyerName] registered you</body></html>',
      sessions: [SESSION],
    });
    expect(mail.content).toContain('Bea Buyer registered you');
    expect(mail.attachments).toHaveLength(1);
  });

  it("keeps the buyer's own Ticket on the ordinary confirmation", async () => {
    await checkMail({
      status: 'CONFIRMED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
      templateType: 'REGISTRATION_CONFIRMED', oldStatus: 'APPLIED',
      order: { userId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', User: { firstName: 'Test', lastName: 'T' } },
    });
  });

  it('sends nothing while the Ticket is not paid yet', async () => {
    const request = jest.spyOn(GraphQLClient.prototype, 'request');
    request.mockResolvedValueOnce({
      CourseEnrollment_by_pk: {
        id: 1, status: 'APPLIED',
        User: { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', firstName: 'Gus', email: 'gus@example.com', status: 'GUEST' },
        Course: { id: 101, title: 'Test event', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', Sessions: [] },
        Invoices: [],
        Order: BOUGHT_BY_OTHER,
      },
    });

    const { default: sendEnrollmentEmail } = await import('../index.js');
    const result = await sendEnrollmentEmail(
      { body: { event: { op: 'INSERT', data: { new: { id: 1, status: 'APPLIED' }, old: null } } } },
      mockLogger
    );

    expect(result).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

// Application and payment (#2362): the enrollment is written when the checkout opens, so it says
// nothing about the payment. sendApplicationReceivedEmail mails once the Order is completed.
describe('application received', () => {
  afterEach(() => jest.restoreAllMocks());
  const APPLICANT_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  it.each([
    ['a new checkout', null, 'OPEN'],
    ['a checkout after a cancelled application', 'CANCELLED', 'OPEN'],
    ['a checkout paid before the event arrives', null, 'COMPLETED'],
  ])('sends nothing from the enrollment for %s on a course with payment', async (_, oldStatus, orderStatus) => {
    const request = jest.spyOn(GraphQLClient.prototype, 'request').mockResolvedValueOnce({
      CourseEnrollment_by_pk: {
        id: 1, status: 'APPLIED',
        User: { id: APPLICANT_ID, firstName: 'Ada', email: 'ada@example.com', status: 'ACTIVE' },
        Course: { id: 101, title: 'Test course', registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', Sessions: [] },
        Invoices: [],
        Order: { userId: APPLICANT_ID, status: orderStatus, User: { id: APPLICANT_ID } },
      },
    });

    const { default: sendEnrollmentEmail } = await import('../index.js');
    const result = await sendEnrollmentEmail(
      { body: { event: { op: oldStatus ? 'UPDATE' : 'INSERT', data: { new: { id: 1, status: 'APPLIED' }, old: oldStatus && { id: 1, status: oldStatus } } } } },
      mockLogger
    );

    expect(result).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('is mailed at once on a free application course', async () => {
    await checkMail({ status: 'APPLIED', userStatus: 'ACTIVE', registrationType: 'APPROVAL_WITH_INPUT', templateType: 'APPLICATION_RECEIVED' });
  });

  it('is mailed at once on a free application course to someone with an old Order', async () => {
    // The course asked for payment before; the enrollment still names that Order.
    await checkMail({
      status: 'APPLIED', userStatus: 'ACTIVE', registrationType: 'APPROVAL_WITH_INPUT', templateType: 'APPLICATION_RECEIVED',
      oldStatus: 'CANCELLED', order: { userId: APPLICANT_ID, status: 'EXPIRED', User: { id: APPLICANT_ID } },
    });
  });
});

// Direct registration with a Ticket: buyTicket writes the buyer's enrollment as APPLIED when the
// checkout opens, and the webhook confirms it before it writes the invoice.
describe("the buyer's own Ticket on a course with direct registration", () => {
  afterEach(() => jest.restoreAllMocks());
  const BUYER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const PRICES = '<html><body>Hello [User:FirstName] | [Course:BasePrice] | [Enrollment:Addons] | [Enrollment:TotalCost]</body></html>';
  const ownOrder = (status) => ({ id: 700, userId: BUYER_ID, status, User: { id: BUYER_ID } });
  const DINNER = { orderId: 700, priceAtPurchase: 1500, TicketOption: { name: 'Dinner' } };

  const confirmed = (options) => checkMail({
    status: 'CONFIRMED', oldStatus: 'APPLIED', userStatus: 'ACTIVE', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
    order: ownOrder('COMPLETED'), content: PRICES, ...options,
  });

  it.each([
    ['a new checkout', 'DIRECT_CONFIRMATION_AND_PAYMENT', null, 'OPEN'],
    ['a checkout after a cancelled registration', 'DIRECT_WITH_INPUT_AND_PAYMENT', 'CANCELLED', 'OPEN'],
    ['an abandoned checkout', 'DIRECT_CONFIRMATION_AND_PAYMENT', null, 'EXPIRED'],
    ['a checkout on a type without payment in its name', 'DIRECT_CONFIRMATION', null, 'OPEN'],
  ])('sends nothing for %s', async (_, registrationType, oldStatus, orderStatus) => {
    const request = jest.spyOn(GraphQLClient.prototype, 'request').mockResolvedValueOnce({
      CourseEnrollment_by_pk: {
        id: 1, status: 'APPLIED', priceAtPurchase: 4900, TicketAddons: [],
        User: { id: BUYER_ID, firstName: 'Ada', email: 'ada@example.com', status: 'ACTIVE' },
        Course: { id: 101, title: 'Test event', registrationType, Sessions: [] },
        Invoices: [], Order: ownOrder(orderStatus),
      },
    });

    const { default: sendEnrollmentEmail } = await import('../index.js');
    const result = await sendEnrollmentEmail(
      { body: { event: { op: oldStatus ? 'UPDATE' : 'INSERT', data: { new: { id: 1, status: 'APPLIED' }, old: oldStatus && { id: 1, status: oldStatus } } } } },
      mockLogger
    );

    expect(result).toMatchObject({ success: true, messageKey: 'NO_ACTION_NEEDED' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['paid by card, before its invoice is written', []],
    ['paid by direct debit, its invoice still open', [{ status: 'ISSUED' }]],
    ['paid, with the invoice already there', [{ status: 'PAID' }]],
  ])('confirms a Ticket %s with the paid template and what it cost', async (_, invoices) => {
    const mail = await confirmed({
      templateType: 'REGISTRATION_CONFIRMED_PAID', invoices,
      ticket: {
        priceAtPurchase: 4900,
        // The second add-on is from an earlier, abandoned Order of the same enrollment.
        TicketAddons: [DINNER, { orderId: 650, priceAtPurchase: 800, TicketOption: { name: 'Old shirt' } }],
      },
    });
    expect(mail.content).toContain('| 49,00 |');
    expect(mail.content).toContain('Dinner: 15,00');
    expect(mail.content).toContain('| 64,00');
    expect(mail.content).not.toContain('Old shirt');
  });

  // Someone invited from the waitlist stays INVITED while paying; the paid mail carries the terms.
  it.each(['INVITED', 'EXPIRED'])('confirms the purchase of someone who was %s with the paid template', async (oldStatus) => {
    await confirmed({
      templateType: 'REGISTRATION_CONFIRMED_PAID', oldStatus, ticket: { priceAtPurchase: 4900 }, session: { 'x-hasura-role': 'admin' },
    });
  });

  it.each([
    ['confirmed by an organizer after an invitation', 'INVITED', { 'x-hasura-role': 'admin', 'x-hasura-user-id': 'cccccccc-cccc-cccc-cccc-cccccccccccc' }],
    ['added again after cancelling', 'CANCELLED', { 'x-hasura-role': 'admin' }],
  ])('does not speak of a payment to a buyer %s', async (_, oldStatus, session) => {
    await confirmed({ templateType: 'REGISTRATION_CONFIRMED', oldStatus, ticket: { priceAtPurchase: 4900 }, session });
  });

  it('counts paid extras on a free tier as paid', async () => {
    await confirmed({ templateType: 'REGISTRATION_CONFIRMED_PAID', ticket: { priceAtPurchase: 0, TicketAddons: [DINNER] } });
  });

  it('confirms a free tier without speaking of a payment', async () => {
    const mail = await confirmed({ templateType: 'REGISTRATION_CONFIRMED', ticket: { priceAtPurchase: 0 } });
    expect(mail.content).toContain('| 0,00 |');
  });

  it('confirms without speaking of a payment when an organizer confirms an unpaid Ticket', async () => {
    await confirmed({ templateType: 'REGISTRATION_CONFIRMED', order: ownOrder('EXPIRED'), ticket: { priceAtPurchase: 4900 } });
  });

  it('confirms without speaking of a payment when a cancelled buyer is added again', async () => {
    // The Ticket may have been refunded; nothing was paid for this confirmation.
    await confirmed({ templateType: 'REGISTRATION_CONFIRMED', oldStatus: 'CANCELLED', ticket: { priceAtPurchase: 4900 } });
  });
});

const SESSION = {
  id: 5, title: 'Kickoff', startDateTime: '2026-12-01T17:00:00+00:00', endDateTime: '2026-12-01T19:00:00+00:00',
  SessionAddresses: [],
};

async function checkMail({
  status, userStatus, registrationType, templateType, fallback, oldStatus, sessions = [], order = null,
  invoices = [], ticket = {}, session,
  content = '<html><body>Hello [User:FirstName]</body></html>',
}) {
  process.env.GUEST_TOKEN_SECRET = 'test-guest-token-secret';
  const request = jest.spyOn(GraphQLClient.prototype, 'request');
  const template = {
    subject: 'Confirmed: [Enrollment:CourseId--Course:Name]',
    content,
    from: 'events@example.com', cc: null, bcc: null,
  };
  request.mockResolvedValueOnce({
    CourseEnrollment_by_pk: {
      id: 1, status,
      User: { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', firstName: 'Test', email: 'test@example.com', status: userStatus },
      Course: { id: 101, title: 'Test event', registrationType, Sessions: sessions },
      Invoices: invoices,
      TicketAddons: [],
      Order: order,
      ...ticket,
    },
  });
  request.mockResolvedValueOnce({ MailTemplate: fallback ? [] : [template] });
  if (fallback) request.mockResolvedValueOnce({ MailTemplate: [template] });
  request.mockResolvedValueOnce({ AppSettings: [{ timeZone: 'Europe/Berlin' }] });
  request.mockResolvedValueOnce({ insert_MailLog_one: { id: 42 } });

  const { default: sendEnrollmentEmail } = await import('../index.js');
  const result = await sendEnrollmentEmail({ body: { event: {
    op: oldStatus ? 'UPDATE' : 'INSERT',
    session_variables: session,
    data: { new: { id: 1, status }, old: oldStatus ? { id: 1, status: oldStatus } : null },
  } } }, mockLogger);

  expect(result).toMatchObject({ success: true, mailId: 42 });
  expect(request).toHaveBeenNthCalledWith(2, expect.any(String), { type: templateType, courseId: 101 });
  if (fallback) {
    expect(request).toHaveBeenNthCalledWith(3, expect.any(String), { type: templateType });
  }
  const mail = request.mock.calls.at(-1)[1];
  expect(mail).toMatchObject({ subject: 'Confirmed: Test event', to: 'test@example.com', status: 'READY_TO_SEND' });
  expect(mail.content).toContain('Hello Test');
  expect(mail.content.includes('/guest/manage?token=')).toBe(userStatus === 'GUEST');
  return mail;
}

// Refund follow-ups to #2338: the buyer hears when the person they bought for gives the Ticket up,
// and a bounced debit is told as such.
describe('Ticket given up or not paid', () => {
  afterEach(() => jest.restoreAllMocks());
  const BUYER = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com', status: 'ACTIVE' };
  const HOLDER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  /** Answers by operation name and returns the queued mails, by recipient. */
  function fakeHasura({ status, orderStatus = 'COMPLETED', holderStatus = 'GUEST', holder = { firstName: 'Gus', lastName: 'Guest' } }) {
    const mails = [];
    jest.spyOn(GraphQLClient.prototype, 'request').mockImplementation(async (document, variables) => {
      const name = String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
      switch (name) {
        case 'GetEnrollmentDetails':
          return {
            CourseEnrollment_by_pk: {
              id: 1, status,
              User: { id: HOLDER_ID, ...holder, email: 'gus@example.com', status: holderStatus },
              Course: { id: 101, title: 'Test event', registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', Sessions: [] },
              Invoices: [],
              Order: { userId: BUYER.id, status: orderStatus, User: BUYER },
            },
          };
        case 'GetEmailTemplate':
          return { MailTemplate: [{ subject: `[${variables.type}]`, content: `<p>[User:FirstName]: [Refund:ParticipantName] [Order:BuyerName]</p>`, from: 'noreply@example.com' }] };
        case 'GetAppSettings':
          return { AppSettings: [{ timeZone: 'Europe/Berlin' }] };
        case 'InsertMailLog':
          mails.push(variables);
          return { insert_MailLog_one: { id: mails.length } };
        default:
          throw new Error(`Unexpected operation ${name}`);
      }
    });
    return mails;
  }

  const send = async (status, oldStatus, session) => {
    process.env.GUEST_TOKEN_SECRET = 'test-guest-token-secret';
    const { default: sendEnrollmentEmail } = await import('../index.js');
    return sendEnrollmentEmail(
      { body: { event: { op: 'UPDATE', session_variables: session, data: { new: { id: 1, status, userId: HOLDER_ID }, old: { id: 1, status: oldStatus } } } } },
      mockLogger
    );
  };

  it('tells the buyer when a guest cancels a free Ticket through the manage link', async () => {
    const mails = fakeHasura({ status: 'CANCELLED' });

    await send('CANCELLED', 'CONFIRMED', { 'x-hasura-role': 'admin' });

    const toBuyer = mails.find((m) => m.to === BUYER.email);
    expect(toBuyer).toMatchObject({ subject: '[TICKET_CANCELLED_BUYER_NOTICE]' });
    expect(toBuyer.content).toContain('Bea: Gus Guest');
    expect(mails.find((m) => m.to === 'gus@example.com')).toMatchObject({ subject: '[ENROLLMENT_CANCELLED]' });
  });

  it('tells the buyer when the holder cancels a free Ticket from their own session', async () => {
    const mails = fakeHasura({ status: 'ABORTED' });
    await send('ABORTED', 'CONFIRMED', { 'x-hasura-role': 'user', 'x-hasura-user-id': HOLDER_ID });
    expect(mails.map((m) => m.to)).toContain(BUYER.email);
  });

  it('tells the buyer when the organizers cancel the Ticket', async () => {
    const mails = fakeHasura({ status: 'CANCELLED', holderStatus: 'ACTIVE' });
    await send('CANCELLED', 'CONFIRMED', { 'x-hasura-role': 'admin', 'x-hasura-user-id': '22222222-2222-4222-8222-222222222222' });
    expect(mails.map((m) => m.to)).toEqual([BUYER.email, 'gus@example.com']);
  });

  it('does not name a deleted person by the stored placeholder', async () => {
    const mails = fakeHasura({ status: 'CANCELLED', holderStatus: 'DELETED', holder: { firstName: 'ANON_USER', lastName: 'ANON_USER' } });
    await send('CANCELLED', 'CONFIRMED', { 'x-hasura-role': 'admin' });
    const toBuyer = mails.find((m) => m.to === BUYER.email);
    expect(toBuyer.content).toContain('[gelöscht / deleted]');
    expect(toBuyer.content).not.toContain('ANON_USER');
  });

  it('does not tell the buyer about their own cancelling', async () => {
    const mails = fakeHasura({ status: 'CANCELLED' });
    await send('CANCELLED', 'CONFIRMED', { 'x-hasura-role': 'user', 'x-hasura-user-id': BUYER.id });
    expect(mails.map((m) => m.to)).toEqual(['gus@example.com']);
  });

  it('tells a person of a bounced debit that the payment failed, not that they aborted', async () => {
    const mails = fakeHasura({ status: 'ABORTED', orderStatus: 'FAILED' });

    await send('ABORTED', 'CONFIRMED', { 'x-hasura-role': 'admin' });

    expect(mails).toEqual([expect.objectContaining({ to: 'gus@example.com', subject: '[TICKET_PAYMENT_FAILED]' })]);
    expect(mails[0].content).toContain('Bea Buyer');
  });
});
