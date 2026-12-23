import { jest } from '@jest/globals';

const { default: withdrawApplication } = await import('../index.js');

const APPLICANT_ID = '33333333-3333-4333-8333-333333333333';
const SOMEONE_ELSE = '44444444-4444-4444-8444-444444444444';
const COURSE_ID = 42;
const ENROLLMENT_ID = 201;

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) =>
  (typeof document === 'string' ? document : document?.loc?.source?.body ?? '').match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const order = (id, fields = {}) => ({
  id,
  status: 'COMPLETED',
  stripeCheckoutSessionId: `cs_${id}`,
  Course: { id: COURSE_ID, title: 'Design Thinking', registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT' },
  Invoices: [{ id: id * 10, status: 'PAID', grossTotal: 5900, stripePaymentIntentId: `pi_${id}`, stripeInvoiceId: `in_${id}` }],
  Refunds: [],
  ...fields,
});

/** A paid application, 59 €: a 49 € tier and a 10 € dinner. */
const application = (fields = {}) => ({
  id: ENROLLMENT_ID,
  courseId: COURSE_ID,
  userId: APPLICANT_ID,
  status: 'APPLIED',
  priceAtPurchase: 4900,
  vatRateAtPurchase: '19.00',
  TicketOption: { name: 'Regular' },
  TicketAddons: [{ orderId: 1, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } }],
  User: { firstName: 'Ada', lastName: 'Applicant' },
  Order: order(1),
  ...fields,
});

/** A Hasura stand-in that keeps the enrollment's status; `beforeWrite` runs between reading and writing. */
function createClient(row, { beforeWrite = () => {} } = {}) {
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetOwnApplication': {
        const own = row.id === variables.enrollmentId && row.userId === variables.userId;
        return { CourseEnrollment: own ? [{ courseId: row.courseId }] : [] };
      }
      case 'GetEnrollmentsForRefund':
        return { CourseEnrollment: variables.enrollmentIds.includes(row.id) ? [{ ...row }] : [] };
      case 'CancelEnrollmentsWithRefund': {
        beforeWrite();
        const ends = variables.enrollmentIds.includes(row.id) && variables.from.includes(row.status);
        if (ends) row.status = variables.status;
        return {
          update_CourseEnrollment: { returning: ends ? [{ id: row.id }] : [] },
          insert_Refund: { returning: variables.owed.map(({ orderId, courseEnrollmentId, amount }) => ({ orderId, courseEnrollmentId, amount })) },
        };
      }
      case 'UpsertTicketRefund':
        return { insert_Refund: { returning: [{ id: 501 }] } };
      default:
        return { update_Refund: { affected_rows: 1 }, delete_Refund: { affected_rows: 0 }, update_Invoice: { affected_rows: 1 } };
    }
  });
  return { request };
}

const calls = (client, name) => client.request.mock.calls.filter(([doc]) => operationName(doc) === name).map(([, v]) => v);

const createStripe = ({ createError = null } = {}) => ({
  refunds: {
    list: jest.fn(async () => ({ data: [] })),
    create: jest.fn(async (params) => {
      if (createError) throw createError;
      return { id: 're_1', status: 'succeeded', amount: params.amount, metadata: params.metadata };
    }),
  },
});

const request = (userId = APPLICANT_ID, input = {}) => ({
  body: {
    session_variables: { 'x-hasura-role': 'user', ...(userId ? { 'x-hasura-user-id': userId } : {}) },
    input: { enrollmentId: ENROLLMENT_ID, ...input },
  },
});

beforeEach(() => jest.clearAllMocks());

describe('withdrawApplication (#2366)', () => {
  it('ends the application and refunds it in full', async () => {
    const row = application();
    const client = createClient(row);
    const stripe = createStripe();

    const result = await withdrawApplication(request(), logger, { client, stripe });

    expect(result).toEqual({ success: true, refundTotal: 5900, owedRefundTotal: 0, messageKey: null });
    expect(row.status).toBe('CANCELLED');
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(stripe.refunds.create.mock.calls[0][0]).toMatchObject({ payment_intent: 'pi_1', amount: 5900 });
  });

  it('records the refund together with the withdrawal, so it is not lost when the function dies (#2368)', async () => {
    const client = createClient(application());
    await withdrawApplication(request(), logger, { client, stripe: createStripe() });
    expect(calls(client, 'CancelEnrollmentsWithRefund')[0].due).toEqual([
      expect.objectContaining({ orderId: 1, courseEnrollmentId: ENROLLMENT_ID, amount: 5900, status: 'REQUESTED' }),
    ]);
  });

  it('writes as the applicant, marks the withdrawal and leaves only undecided statuses', async () => {
    const client = createClient(application());
    await withdrawApplication(request(), logger, { client, stripe: createStripe() });

    const [, write, headers] = client.request.mock.calls.find(([doc]) => operationName(doc) === 'CancelEnrollmentsWithRefund');
    expect(write).toMatchObject({ enrollmentIds: [ENROLLMENT_ID], from: ['APPLIED', 'WAITLIST', 'INVITED'], status: 'CANCELLED' });
    expect(write.withdrawnAt).toEqual(expect.any(String));
    expect(headers).toEqual({ 'x-hasura-user-id': APPLICANT_ID, 'x-hasura-refunds-ticket': 'true' });
  });

  it('owes the refund while the direct debit is still being collected', async () => {
    const collecting = order(1, { Invoices: [{ id: 10, status: 'ISSUED', grossTotal: 5900, stripePaymentIntentId: 'pi_1' }] });
    const row = application({ Order: collecting });
    const client = createClient(row);
    const stripe = createStripe();

    const result = await withdrawApplication(request(), logger, { client, stripe });

    expect(result).toEqual({ success: true, refundTotal: 0, owedRefundTotal: 5900, messageKey: null });
    expect(row.status).toBe('CANCELLED');
    expect(calls(client, 'CancelEnrollmentsWithRefund')[0].owed).toEqual([
      expect.objectContaining({ orderId: 1, courseEnrollmentId: ENROLLMENT_ID, amount: 5900, status: 'OWED' }),
    ]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it.each(['CONFIRMED', 'REGISTERED', 'COMPLETED', 'REJECTED', 'CANCELLED', 'ABORTED'])(
    'leaves an application alone that is %s',
    async (status) => {
      const row = application({ status });
      const client = createClient(row);
      const stripe = createStripe();

      const result = await withdrawApplication(request(), logger, { client, stripe });

      expect(result).toMatchObject({ success: false, messageKey: 'NOT_WITHDRAWABLE' });
      expect(row.status).toBe(status);
      expect(stripe.refunds.create).not.toHaveBeenCalled();
    }
  );

  it('refunds nothing when the organizer accepts at the same moment', async () => {
    const row = application();
    const client = createClient(row, { beforeWrite: () => (row.status = 'CONFIRMED') });
    const stripe = createStripe();

    const result = await withdrawApplication(request(), logger, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'NOT_WITHDRAWABLE' });
    expect(row.status).toBe('CONFIRMED');
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it("does not touch someone else's application, whatever the input says", async () => {
    const row = application();
    const client = createClient(row);

    const result = await withdrawApplication(request(SOMEONE_ELSE, { userId: APPLICANT_ID }), logger, { client, stripe: createStripe() });

    expect(result).toMatchObject({ success: false, messageKey: 'APPLICATION_NOT_FOUND' });
    expect(row.status).toBe('APPLIED');
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
  });

  it('refuses a call without a session user', async () => {
    const result = await withdrawApplication(request(null), logger, { client: createClient(application()) });
    expect(result).toMatchObject({ success: false, messageKey: 'UNAUTHORIZED' });
  });

  it.each([
    ['an unfinished checkout', { Order: order(1, { status: 'OPEN', Invoices: [] }) }],
    [
      'a Ticket of a course with direct registration, whose waitlist it is on',
      { status: 'WAITLIST', Order: order(1, { Course: { id: COURSE_ID, registrationType: 'DIRECT_WITH_INPUT_AND_PAYMENT' } }) },
    ],
    ['an application without payment', { Order: null, priceAtPurchase: null, TicketAddons: [] }],
  ])('is not for %s', async (_label, fields) => {
    const client = createClient(application(fields));
    const result = await withdrawApplication(request(), logger, { client, stripe: createStripe() });
    expect(result.messageKey).toBe('NOT_WITHDRAWABLE');
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
  });

  it('withdraws and refunds the second application from its own Order after the first was refunded', async () => {
    // Applied again: the enrollment holds Order 2 now; the first Order's refund and add-ons are history.
    const row = application({ Order: order(2, { Invoices: [{ id: 20, status: 'PAID', grossTotal: 4900, stripePaymentIntentId: 'pi_2' }] }) });
    const client = createClient(row);
    const stripe = createStripe();

    const result = await withdrawApplication(request(), logger, { client, stripe });

    expect(result).toMatchObject({ success: true, refundTotal: 4900 });
    expect(stripe.refunds.create.mock.calls.map(([params]) => params.payment_intent)).toEqual(['pi_2']);
    expect(calls(client, 'UpsertTicketRefund')).toEqual([expect.objectContaining({ orderId: 2, amount: 4900 })]);
  });

  it('stays withdrawn when Stripe refuses the refund, and says so', async () => {
    const row = application();
    const client = createClient(row);
    const stripe = createStripe({ createError: new Error('charge_disputed') });

    const result = await withdrawApplication(request(), logger, { client, stripe });

    expect(result).toEqual({ success: true, refundTotal: 0, owedRefundTotal: 0, messageKey: 'REFUND_FAILED' });
    expect(row.status).toBe('CANCELLED');
    expect(calls(client, 'RecordFailedRefund')).toHaveLength(1);
  });
});
