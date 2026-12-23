import { jest } from '@jest/globals';

process.env.GUEST_TOKEN_SECRET = 'test-guest-token-secret';

// Everything a deletion does outside the database.
const deleteIdentity = jest.fn();
jest.unstable_mockModule('@google-cloud/storage', () => ({ Storage: jest.fn() }));
jest.unstable_mockModule('../lib/cloud-storage.js', () => ({ buildCloudStorage: () => ({ deleteFile: jest.fn(), listFiles: jest.fn() }) }));
jest.unstable_mockModule('../lib/keycloak.js', () => ({ getKeycloakToken: async () => 'token' }));
const http = await import('../lib/http.js');
jest.unstable_mockModule('../lib/http.js', () => ({ ...http, http: { delete: deleteIdentity } }));

const { default: anonymizeUser, deleteMyAccount } = await import('../anonymizeUser/index.js');
const { default: manageGuestRegistration } = await import('../manageGuestRegistration/index.js');
const { default: refundOwedTicket } = await import('../refundOwedTicket/index.js');
const { buildManageToken } = await import('../lib/guestRegistration.js');

const PERSON = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const ADMIN = '7c9e6679-7425-40de-944b-e07fc1f90ae8';
const BUYER = '7c9e6679-7425-40de-944b-e07fc1f90ae9';
const ENDED = ['CANCELLED', 'REJECTED', 'ABORTED', 'COMPLETED'];

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

/** The part of a Hasura where clause the deletion uses. */
const matches = (row, where) =>
  Object.entries(where).every(([key, test]) => {
    if (key === '_eq') return row === test;
    if (key === '_in') return test.includes(row);
    return row != null && row[key] !== undefined && row[key] !== null && matches(row[key], test);
  });

const COURSE = {
  id: 42,
  title: 'Design Thinking',
  CourseInstructors: [{ User: { id: 'i', firstName: 'Ines', lastName: 'Instructor', email: 'ines@example.com' } }],
};

/** A Ticket for 59 €: a 49 € tier and a 10 € dinner. */
const ticket = (id, { type = 'APPROVAL_WITH_INPUT_AND_PAYMENT', invoice = 'PAID', buyer = PERSON, order = {}, ...fields } = {}) => {
  const course = { ...COURSE, registrationType: type };
  return {
    id,
    courseId: course.id,
    userId: PERSON,
    isTest: false,
    isPaid: true,
    status: 'APPLIED',
    withdrawnAt: null,
    priceAtPurchase: 4900,
    vatRateAtPurchase: '19.00',
    TicketOption: { name: 'Regular' },
    TicketAddons: [{ orderId: id, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } }],
    Course: course,
    Order: {
      id,
      status: 'COMPLETED',
      userId: buyer,
      stripeCheckoutSessionId: `cs_${id}`,
      User: { id: buyer, firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com' },
      Course: course,
      Invoices: [{ id: id * 10, status: invoice, grossTotal: 5900, stripePaymentIntentId: `pi_${id}`, stripeInvoiceId: `in_${id}` }],
      ...order,
    },
    ...fields,
  };
};

/**
 * A Hasura that keeps the person, their enrollments and the refunds. `failOnce` operations are
 * answered with an error the first time; `before[operation]` runs just before one.
 */
function createDatabase(enrollments, { userStatus = 'ACTIVE', failOnce = [], before = {} } = {}) {
  const user = { id: PERSON, firstName: 'Ada', lastName: 'Applicant', email: 'ada@example.com', status: userStatus };
  const refunds = [];
  const mails = [];
  const failing = new Set(failOnce);
  const withRefunds = (row) => ({ ...row, User: user, Order: row.Order && { ...row.Order, Refunds: refunds.filter((r) => r.orderId === row.Order.id) } });
  const orderOf = (refund) => enrollments.find((row) => row.Order?.id === refund.orderId).Order;
  const cancelOpen = (test) => {
    const open = enrollments.filter((row) => !ENDED.includes(row.status) && test(row));
    for (const row of open) row.status = 'CANCELLED';
    return { affected_rows: open.length, returning: open.map(({ id }) => ({ id })) };
  };
  const release = (openCheckouts) => {
    for (const { Order: order } of enrollments) if (openCheckouts && matches(order, openCheckouts)) order.status = 'FAILED';
  };
  const erase = () => Object.assign(user, { firstName: 'ANON_USER', lastName: 'ANON_USER', email: 'anon_1@example.com', status: 'DELETED' });

  const operations = {
    AccountDeletionData: () => ({
      User_by_pk: { ...user, CourseEnrollments: enrollments.map(({ id }) => ({ id })), OrganizationNewsletterSubscriptions: [] },
      CourseInstructor: [], SessionSpeaker: [], Attendance: [], Session: [],
    }),
    GetTicketsHeldBeforeErasure: ({ statuses }) => ({
      CourseEnrollment: enrollments.filter((row) => statuses.includes(row.status) && row.Order?.status === 'COMPLETED').map((row) => ({ ...row })),
    }),
    EraseAccountPersonalData: ({ undecided, openCheckouts }) => {
      erase();
      release(openCheckouts);
      return { update_User_by_pk: { id: PERSON }, cancelEnrollments: cancelOpen((row) => !undecided || !matches(row, undecided)) };
    },
    GetGuestStatus: () => ({ User_by_pk: { id: PERSON, status: user.status } }),
    CancelAllGuestEnrollments: ({ undecided, openCheckouts }) => {
      release(openCheckouts);
      return { update_CourseEnrollment: cancelOpen((row) => !undecided || !matches(row, undecided)) };
    },
    GetGuestNewsletterSubscriptions: () => ({ OrganizationNewsletterSubscription: [] }),
    AnonymizeGuest: () => ({ update_User_by_pk: { id: erase().id } }),
    DeleteGuestTokens: () => ({ delete_GuestRegistrationToken: { affected_rows: 0 } }),
    GetUndecidedApplicationsOfErased: ({ undecided }) => ({
      CourseEnrollment: enrollments.filter((row) => matches(row, undecided)).map(({ id, courseId }) => ({ id, courseId })),
    }),
    GetEnrollmentsForRefund: ({ courseId, enrollmentIds }) => ({
      CourseEnrollment: enrollments.filter((row) => row.courseId === courseId && enrollmentIds.includes(row.id)).map(withRefunds),
    }),
    CancelEnrollmentsWithRefund: ({ enrollmentIds, from, status, withdrawnAt, due, owed }) => {
      const ended = enrollments.filter((row) => enrollmentIds.includes(row.id) && from.includes(row.status));
      for (const row of ended) Object.assign(row, { status, withdrawnAt });
      const written = [...due, ...owed].filter(
        ({ orderId, courseEnrollmentId }) =>
          !refunds.some((r) => r.orderId === orderId && r.courseEnrollmentId === courseEnrollmentId) &&
          ['CANCELLED', 'REJECTED'].includes(enrollments.find((row) => row.id === courseEnrollmentId).status)
      );
      for (const row of written) refunds.push({ ...row, id: 500 + refunds.length, refusedCount: 0, stripeRefundId: null, stripeCreditNoteId: null });
      return { update_CourseEnrollment: { returning: ended.map(({ id }) => ({ id })) }, insert_Refund: { returning: written } };
    },
    CancelErasedEnrollments: ({ enrollmentIds }) => ({ update_CourseEnrollment: cancelOpen((row) => enrollmentIds.includes(row.id)) }),
    GetOwedRefundsOfErased: () => ({ Refund: refunds.filter((r) => r.status === 'OWED').map(({ orderId }) => ({ orderId })) }),
    SettleOwedRefunds: ({ orderIds }) => {
      const due = refunds.filter((r) => orderIds.includes(r.orderId) && r.status === 'OWED' && orderOf(r).Invoices[0]?.status === 'PAID');
      for (const refund of due) refund.status = 'REQUESTED';
      return { update_Refund: { affected_rows: due.length }, delete_Refund: { affected_rows: 0 } };
    },
    GetRecordedRefund: ({ refundId }) => {
      const refund = refunds.find((r) => r.id === refundId);
      return { Refund_by_pk: { ...refund, Order: { ...orderOf(refund), Refunds: refunds.filter((r) => r.orderId === refund.orderId) } } };
    },
    RecordStripeRefund: ({ id, status, stripeRefundId }) => {
      Object.assign(refunds.find((r) => r.id === id), { status, stripeRefundId });
      return { update_Refund: { affected_rows: 1 } };
    },
    RecordFailedRefund: ({ id }) => {
      Object.assign(refunds.find((r) => r.id === id), { status: 'FAILED' });
      return { update_Refund: { affected_rows: 1 } };
    },
    MarkTicketInvoiceRefunded: () => ({ update_Invoice: { affected_rows: 1 } }),
    GetEmailTemplate: () => ({ MailTemplate: [{ subject: 'deleted', content: '[Refund:Amount] [Refund:BuyerName]', from: 'noreply@example.com' }] }),
    InsertMailLog: (mail) => ({ insert_MailLog_one: { id: mails.push(mail) } }),
  };
  const request = jest.fn(async (document, variables, headers) => {
    const name = operationName(document);
    if (!operations[name]) throw new Error(`Unexpected operation ${name}`);
    before[name]?.();
    if (failing.delete(name)) throw new Error(`${name} failed`);
    return operations[name](variables, headers);
  });
  return { client: { request }, enrollments, refunds, mails, user };
}

const createStripe = ({ createError = null } = {}) => {
  const made = [];
  return {
    made,
    refunds: {
      list: async () => ({ data: made }),
      create: async (params) => {
        if (createError) throw createError;
        made.push({ id: `re_${made.length}`, status: 'succeeded', ...params });
        return made.at(-1);
      },
    },
  };
};

/** What Hasura's event trigger refund_owed_ticket does with the refunds that became due. */
async function deliverDueRefunds(database, stripe) {
  for (const { id } of database.refunds.filter((r) => r.status === 'REQUESTED')) {
    const event = { op: 'UPDATE', data: { old: { id, status: 'OWED' }, new: { id, status: 'REQUESTED' } } };
    await refundOwedTicket({ body: { event, delivery_info: { current_retry: 0, max_retries: 12 } } }, logger, { client: database.client, stripe });
  }
}

const session = (role, userId) => ({ 'x-hasura-role': role, 'x-hasura-user-id': userId });
const DELETIONS = [
  ['the person deletes their account', 'ACTIVE', ({ client }) =>
    deleteMyAccount({ headers: {}, body: { input: {}, session_variables: session('user', PERSON) } }, logger, { client })],
  ['an admin deletes the account', 'ACTIVE', ({ client }) =>
    anonymizeUser({ headers: {}, body: { input: { userId: PERSON }, session_variables: session('admin', ADMIN) } }, logger, { client })],
  ['a guest deletes their data', 'GUEST', ({ client }) =>
    manageGuestRegistration({ body: { input: { token: buildManageToken(PERSON), operation: 'DELETE_ALL_DATA' } } }, logger, { client })],
];
const succeeded = (result) => result.success === true || result.messageKey === 'ANONYMIZATION_SUCCESS';

beforeEach(() => {
  jest.clearAllMocks();
  deleteIdentity.mockResolvedValue({});
});

describe.each(DELETIONS)('paid applications when %s (#2367)', (_label, userStatus, erase) => {
  const databaseOf = (enrollments, options) => createDatabase(enrollments, { userStatus, ...options });

  it('refunds an undecided one in full, after the data is gone and without a mail to the organizers', async () => {
    const database = databaseOf([ticket(1)]);
    const stripe = createStripe();

    expect(succeeded(await erase(database))).toBe(true);

    expect(database.enrollments[0].status).toBe('CANCELLED');
    expect(database.user.status).toBe('DELETED');
    await deliverDueRefunds(database, stripe);
    expect(stripe.made).toEqual([expect.objectContaining({ payment_intent: 'pi_1', amount: 5900 })]);
    expect(database.refunds).toEqual([expect.objectContaining({ orderId: 1, courseEnrollmentId: 1, amount: 5900, status: 'SUCCEEDED' })]);
    expect(database.mails).toEqual([]);
  });

  it("clears the person's answers to the Ticket's questions", async () => {
    const database = databaseOf([ticket(1)]);

    await erase(database);

    const documents = database.client.request.mock.calls.map(([document]) => document);
    expect(documents.some((document) => /ticketAnswers: \{\}/.test(document))).toBe(true);
  });

  it('refunds a direct debit only when the money arrives, after the data is gone', async () => {
    const application = ticket(1, { invoice: 'ISSUED' });
    const database = databaseOf([application]);
    const stripe = createStripe();

    expect(succeeded(await erase(database))).toBe(true);
    expect(database.enrollments[0].status).toBe('CANCELLED');
    expect(database.refunds).toEqual([expect.objectContaining({ amount: 5900, status: 'OWED' })]);

    // The webhook: async_payment_succeeded.
    application.Order.Invoices[0].status = 'PAID';
    database.refunds[0].status = 'REQUESTED';
    await deliverDueRefunds(database, stripe);
    expect(stripe.made).toEqual([expect.objectContaining({ payment_intent: 'pi_1', amount: 5900 })]);
    expect(database.mails).toEqual([]);
  });

  it('still mails the organizers about an accepted person, and refunds only the undecided application', async () => {
    const database = databaseOf([ticket(1), ticket(2, { status: 'CONFIRMED', priceAtPurchase: 9900, TicketAddons: [] })]);

    expect(succeeded(await erase(database))).toBe(true);

    expect(database.enrollments.map((row) => row.status)).toEqual(['CANCELLED', 'CANCELLED']);
    expect(database.refunds.map((r) => r.courseEnrollmentId)).toEqual([1]);
    expect(database.mails.map((mail) => mail.to)).toEqual(['ines@example.com']);
    expect(database.mails[0].content).toContain('99,00');
    expect(database.mails[0].content).not.toMatch(/Ada|Bea/);
  });

  it('keeps the mail for a Ticket of a course without selection, also on its waitlist and bought by someone else', async () => {
    const database = databaseOf([ticket(1, { type: 'DIRECT_WITH_INPUT_AND_PAYMENT', status: 'WAITLIST', buyer: BUYER })]);

    await erase(database);

    expect(database.refunds).toEqual([]);
    expect(database.mails).toHaveLength(1);
    expect(database.mails[0].content).toContain('Bea Buyer');
  });

  it('shows the organizers a paid application as withdrawn, and a free one as cancelled', async () => {
    const database = databaseOf([ticket(1), ticket(2, { isPaid: false, priceAtPurchase: 0, TicketAddons: [] })]);

    await erase(database);

    expect(database.enrollments).toEqual([
      expect.objectContaining({ status: 'CANCELLED', withdrawnAt: expect.any(String) }),
      expect.objectContaining({ status: 'CANCELLED', withdrawnAt: null }),
    ]);
    expect(database.refunds.map((r) => r.courseEnrollmentId)).toEqual([1]);
    expect(database.mails).toEqual([]);
  });

  it('deletes the data although Stripe refuses the refund, which stays on record to be tried again', async () => {
    const database = databaseOf([ticket(1)]);
    const refusal = Object.assign(new Error('charge_disputed'), { type: 'StripeInvalidRequestError' });

    expect(succeeded(await erase(database))).toBe(true);
    await deliverDueRefunds(database, createStripe({ createError: refusal }));

    expect(database.user.status).toBe('DELETED');
    expect(database.refunds).toEqual([expect.objectContaining({ orderId: 1, courseEnrollmentId: 1, amount: 5900, status: 'FAILED' })]);
  });

  it('changes and refunds nothing when it is repeated', async () => {
    const database = databaseOf([ticket(1)]);
    const stripe = createStripe();
    await erase(database);
    await deliverDueRefunds(database, stripe);

    await erase(database);
    await deliverDueRefunds(database, stripe);

    expect(stripe.made).toHaveLength(1);
    expect(database.refunds).toHaveLength(1);
    expect(database.mails).toEqual([]);
  });

  it.each([
    'GetUndecidedApplicationsOfErased',
    'GetEnrollmentsForRefund',
    'CancelEnrollmentsWithRefund',
    'SettleOwedRefunds',
    'GetOwedRefundsOfErased',
  ])('refunds once when the deletion stopped at %s and is repeated', async (operation) => {
    const database = databaseOf([ticket(1), ticket(2, { status: 'CONFIRMED' })], { failOnce: [operation] });
    const stripe = createStripe();

    const first = await erase(database);
    // The first try may succeed when a later step makes up for the failed one.
    if (!succeeded(first)) expect(succeeded(await erase(database))).toBe(true);
    await deliverDueRefunds(database, stripe);

    expect(database.enrollments.map((row) => row.status)).toEqual(['CANCELLED', 'CANCELLED']);
    expect(stripe.made).toEqual([expect.objectContaining({ payment_intent: 'pi_1', amount: 5900 })]);
    expect(database.refunds).toHaveLength(1);
    expect(database.mails).toHaveLength(1);
  });

  it('treats someone accepted at the same moment as accepted', async () => {
    const application = ticket(1);
    const database = databaseOf([application], {
      before: { CancelEnrollmentsWithRefund: () => (application.status = 'CONFIRMED') },
    });

    await erase(database);

    expect(application).toMatchObject({ status: 'CANCELLED', withdrawnAt: null });
    expect(database.refunds).toEqual([]);
    expect(database.mails).toHaveLength(1);
  });

  it('releases an unfinished checkout, so that the webhook refunds a payment that still arrives', async () => {
    const unfinished = { isPaid: false, order: { status: 'OPEN', Invoices: [] } };
    const database = databaseOf([ticket(1, unfinished), ticket(2, { ...unfinished, type: 'DIRECT_WITH_INPUT_AND_PAYMENT' })]);

    expect(succeeded(await erase(database))).toBe(true);

    expect(database.enrollments.map((row) => [row.status, row.Order.status])).toEqual([['CANCELLED', 'FAILED'], ['CANCELLED', 'OPEN']]);
    expect(database.refunds).toEqual([]);
    expect(database.mails).toEqual([]);
  });

  it('leaves an application alone that an organizer declined at the same moment', async () => {
    const application = ticket(1);
    const database = databaseOf([application], {
      before: { GetUndecidedApplicationsOfErased: () => (application.status = 'REJECTED') },
    });

    await erase(database);

    expect(application.status).toBe('REJECTED');
    expect(database.mails).toEqual([]);
  });
});

it('keeps the login until the refund is recorded, so that the person can repeat the deletion', async () => {
  const database = createDatabase([ticket(1)], { failOnce: ['CancelEnrollmentsWithRefund'] });
  const [, , erase] = DELETIONS[0];

  expect(await erase(database)).toMatchObject({ error: 'ERROR_SOME_STEPS_FAILED', steps: { user_data_anonymization: true, keycloak_deletion: false } });
  expect(deleteIdentity).not.toHaveBeenCalled();
});

it('does not let the link of a deleted guest do anything but repeat the deletion', async () => {
  const { client } = createDatabase([], { userStatus: 'DELETED' });
  const call = (operation) => manageGuestRegistration({ body: { input: { token: buildManageToken(PERSON), operation, courseId: 42 } } }, logger, { client });
  expect(await call('LIST')).toMatchObject({ success: false, messageKey: 'INVALID_TOKEN' });
  expect(await call('CANCEL_ENROLLMENT')).toMatchObject({ success: false, messageKey: 'INVALID_TOKEN' });
  expect(await call('DELETE_ALL_DATA')).toMatchObject({ success: true, messageKey: 'GUEST_DATA_DELETED' });
});
