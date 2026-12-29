import { jest } from '@jest/globals';

const { default: cancelEnrollments } = await import('../index.js');
const { default: enrollmentRefunds } = await import('../../enrollmentRefunds/index.js');

const ORGANIZER_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = 42;
const ORDER_ID = 7;
const INVOICE_ID = 70;

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

function operationName(document) {
  const source = typeof document === 'string' ? document : document?.loc?.source?.body ?? '';
  return source.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
}

/** A paid two-Ticket Order: the buyer's Ticket (49 €) and a second one (29 €), 78 € paid by card. */
const order = (fields = {}) => ({
  id: ORDER_ID,
  status: 'COMPLETED',
  stripeCheckoutSessionId: 'cs_test_1',
  Course: { title: 'Design Thinking' },
  Invoices: [{ id: INVOICE_ID, status: 'PAID', grossTotal: 7800, stripePaymentIntentId: 'pi_test_1', stripeInvoiceId: 'in_test_1' }],
  Refunds: [],
  ...fields,
});

const enrollment = (id, fields = {}) => ({
  id,
  status: 'CONFIRMED',
  priceAtPurchase: 4900,
  vatRateAtPurchase: '19.00',
  TicketOption: { name: 'Regular' },
  TicketAddons: [],
  User: { firstName: 'Gabi', lastName: 'Guest' },
  Order: order(),
  ...fields,
});

const buyerTicket = (fields = {}) => enrollment(101, fields);
const secondTicket = (fields = {}) => enrollment(102, { priceAtPurchase: 2900, ...fields });

/** A Hasura stand-in answering by operation name; `rows` are what GetEnrollmentsForRefund returns. */
function createClient({ rows, instructor = true, changedIds, refundRowIds = [501, 502, 503] } = {}) {
  const ids = [...refundRowIds];
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetRefundCourseInstructor':
        return { Course_by_pk: { id: COURSE_ID, CourseInstructors: instructor ? [{ courseId: COURSE_ID }] : [] } };
      case 'GetCourseOrgAdminGrants':
        return { Course_by_pk: { Program: { type: 'COURSES', Organization: { OrganizationAdmins: [] } } } };
      case 'GetEnrollmentsForRefund':
        return { CourseEnrollment: rows.filter((row) => variables.enrollmentIds.includes(row.id)) };
      case 'CancelEnrollmentsWithRefund':
        return {
          update_CourseEnrollment: {
            returning: (changedIds ?? variables.enrollmentIds).filter((id) => variables.enrollmentIds.includes(id)).map((id) => ({ id })),
          },
          insert_Refund: { returning: variables.owed.map(({ orderId, courseEnrollmentId, amount }) => ({ orderId, courseEnrollmentId, amount })) },
        };
      case 'UpsertTicketRefund':
        return { insert_Refund: { returning: [{ id: ids.shift() }] } };
      case 'SettleOwedRefunds':
        return { update_Refund: { affected_rows: 0 }, delete_Refund: { affected_rows: 0 } };
      case 'RecordStripeRefund':
      case 'RecordRefundCreditNote':
      case 'RecordFailedRefund':
      case 'MarkTicketInvoiceRefunded':
        return { update_Refund: { affected_rows: 1 }, update_Invoice: { affected_rows: 1 } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { request };
}

const calls = (client, name) => client.request.mock.calls.filter(([doc]) => operationName(doc) === name).map(([, v]) => v);

function createStripe({ existingRefunds = [], existingCreditNotes = [], createError = null, refundStatus = 'succeeded' } = {}) {
  let n = 0;
  return {
    refunds: {
      list: jest.fn(async () => ({ data: existingRefunds })),
      create: jest.fn(async (params) => {
        if (createError) throw createError;
        n += 1;
        return { id: `re_test_${n}`, status: refundStatus, amount: params.amount, metadata: params.metadata };
      }),
    },
    checkout: { sessions: { retrieve: jest.fn(async () => ({ id: 'cs_test_1', payment_intent: 'pi_from_session' })) } },
    creditNotes: {
      list: jest.fn(async () => ({ data: existingCreditNotes })),
      create: jest.fn(async (params) => ({ id: 'cn_test_1', number: 'OC-0001-CN-01', pdf: 'https://pay.stripe.com/cn/1', metadata: params.metadata })),
    },
    taxRates: {
      list: jest.fn(async () => ({ data: [{ id: 'txr_19', percentage: 19, inclusive: true, country: 'DE' }, { id: 'txr_7', percentage: 7, inclusive: true, country: 'DE' }] })),
      create: jest.fn(),
    },
  };
}

const request = (input, role = 'instructor_access') => ({
  body: {
    session_variables: { 'x-hasura-role': role, 'x-hasura-user-id': ORGANIZER_ID },
    input: { courseId: COURSE_ID, status: 'CANCELLED', refund: true, ...input },
  },
});

beforeEach(() => jest.clearAllMocks());

describe('cancelEnrollments', () => {
  it('refunds exactly one Ticket of a two-Ticket Order and leaves the other one alone', async () => {
    const client = createClient({ rows: [buyerTicket(), secondTicket()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [102] }), logger, { client, stripe });

    expect(result).toEqual(
      expect.objectContaining({ success: true, changedCount: 1, refundedCount: 1, refundTotal: 2900, failedRefundCount: 0 })
    );
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([
      // Not withdrawn by the applicant.
      expect.objectContaining({ enrollmentIds: [102], status: 'CANCELLED', withdrawnAt: null }),
    ]);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_test_1', amount: 2900, metadata: { refundId: '501', orderId: '7', enrollmentId: '102' } },
      { idempotencyKey: 'eduhub-refund-501-0-2900' }
    );
    // Recorded on the Order's invoice, which stays PAID: only part of it went back.
    expect(calls(client, 'UpsertTicketRefund')).toEqual([
      {
        orderId: ORDER_ID,
        courseEnrollmentId: 102,
        invoiceId: INVOICE_ID,
        amount: 2900,
        ticketParts: [{ name: 'Regular', price: 2900, vatRate: 19 }],
        createdById: ORGANIZER_ID,
        status: 'REQUESTED',
        stuckSince: expect.any(String),
      },
    ]);
    expect(calls(client, 'RecordStripeRefund')).toEqual([{ id: 501, status: 'SUCCEEDED', stripeRefundId: 're_test_1', amount: 2900 }]);
    expect(calls(client, 'MarkTicketInvoiceRefunded')).toEqual([]);
  });

  it('marks the invoice REFUNDED once every Ticket of the Order is paid back', async () => {
    const paidOnce = order({ Refunds: [{ id: 500, courseEnrollmentId: 102, amount: 2900, status: 'SUCCEEDED' }] });
    const client = createClient({ rows: [buyerTicket({ Order: paidOnce }), secondTicket({ status: 'CANCELLED', Order: paidOnce })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundTotal).toBe(4900);
    expect(calls(client, 'MarkTicketInvoiceRefunded')).toEqual([{ id: INVOICE_ID }]);
  });

  it('cancels a free Ticket without calling Stripe', async () => {
    const client = createClient({ rows: [buyerTicket({ priceAtPurchase: 0, Order: order({ Invoices: [] }) })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ success: true, changedCount: 1, refundedCount: 0 }));
    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(stripe.refunds.list).not.toHaveBeenCalled();
    expect(calls(client, 'UpsertTicketRefund')).toEqual([]);
  });

  it('cancels a registration without a Ticket as before, its refund left to Stripe by hand', async () => {
    const client = createClient({ rows: [enrollment(103, { priceAtPurchase: null, Order: null })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [103] }), logger, { client, stripe });

    expect(result.changedCount).toBe(1);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('cancels without a refund when the organizer decides so', async () => {
    const client = createClient({ rows: [buyerTicket(), secondTicket()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [102], refund: false }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ changedCount: 1, refundedCount: 0 }));
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('always refunds a declined application, whatever refund says', async () => {
    const client = createClient({ rows: [buyerTicket({ status: 'APPLIED' })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101], status: 'REJECTED', refund: false }), logger, {
      client,
      stripe,
    });

    expect(calls(client, 'CancelEnrollmentsWithRefund')[0]).toEqual(
      expect.objectContaining({ status: 'REJECTED', from: ['APPLIED', 'WAITLIST', 'INVITED'] })
    );
    expect(result.refundTotal).toBe(4900);
  });

  it('changes nothing while a direct debit is still being collected', async () => {
    const client = createClient({
      rows: [buyerTicket({ Order: order({ Invoices: [{ id: INVOICE_ID, status: 'ISSUED', grossTotal: 4900, stripePaymentIntentId: 'pi_test_1' }] }) })],
    });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ success: false, messageKey: 'NOT_COLLECTED' }));
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('does not refund a registration that moved on between reading and writing', async () => {
    const client = createClient({ rows: [buyerTicket()], changedIds: [] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ changedCount: 0, refundedCount: 0 }));
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('records a refund Stripe refuses as FAILED and still cancels', async () => {
    const client = createClient({ rows: [buyerTicket()] });
    const stripe = createStripe({ createError: new Error('charge_already_refunded') });

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result).toEqual(
      expect.objectContaining({ success: true, changedCount: 1, failedRefundCount: 1, messageKey: 'REFUND_FAILED' })
    );
    expect(calls(client, 'RecordFailedRefund')).toEqual([{ id: 501, failureMessage: 'charge_already_refunded' }]);
  });

  it('retries the refund of a cancelled Ticket and adopts the one Stripe already made', async () => {
    const client = createClient({
      rows: [buyerTicket({ status: 'CANCELLED', Order: order({ Refunds: [{ id: 501, courseEnrollmentId: 101, amount: 4900, status: 'FAILED' }] }) })],
    });
    const stripe = createStripe({ existingRefunds: [{ id: 're_earlier', status: 'succeeded', metadata: { refundId: '501' } }] });

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(calls(client, 'RecordStripeRefund')).toEqual([{ id: 501, status: 'SUCCEEDED', stripeRefundId: 're_earlier', amount: 4900 }]);
    expect(result.refundedCount).toBe(1);
  });

  it('makes a refund Stripe gave up on anew, under a fresh key', async () => {
    const client = createClient({
      rows: [buyerTicket({ status: 'CANCELLED', Order: order({ Refunds: [{ id: 501, courseEnrollmentId: 101, amount: 4900, status: 'FAILED' }] }) })],
    });
    const stripe = createStripe({ existingRefunds: [{ id: 're_failed', status: 'failed', metadata: { refundId: '501' } }] });

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(stripe.refunds.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 4900 }), {
      idempotencyKey: 'eduhub-refund-501-1-4900',
    });
    expect(calls(client, 'RecordStripeRefund')).toEqual([{ id: 501, status: 'SUCCEEDED', stripeRefundId: 're_test_1', amount: 4900 }]);
    expect(result.refundedCount).toBe(1);
  });

  it('does not refund again a Ticket whose refund failed after its credit note was issued', async () => {
    const settled = order({
      Refunds: [{ id: 501, courseEnrollmentId: 101, amount: 4900, status: 'FAILED', stripeRefundId: 're_1', stripeCreditNoteId: 'cn_1' }],
    });
    const client = createClient({ rows: [buyerTicket({ status: 'CANCELLED', Order: settled })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundedCount).toBe(0);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(calls(client, 'UpsertTicketRefund')).toEqual([]);
  });

  it('does not refund a Ticket twice', async () => {
    const client = createClient({
      rows: [buyerTicket({ status: 'CANCELLED', Order: order({ Refunds: [{ id: 501, courseEnrollmentId: 101, amount: 4900, status: 'SUCCEEDED' }] }) })],
    });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundedCount).toBe(0);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('reads the payment from the checkout when the invoice has none', async () => {
    const client = createClient({
      rows: [buyerTicket({ Order: order({ Invoices: [{ id: INVOICE_ID, status: 'PAID', grossTotal: 4900, stripePaymentIntentId: null }] }) })],
    });
    const stripe = createStripe();

    await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(stripe.checkout.sessions.retrieve).toHaveBeenCalledWith('cs_test_1');
    expect(stripe.refunds.create.mock.calls[0][0].payment_intent).toBe('pi_from_session');
  });

  it('refuses callers who do not organize the course', async () => {
    const client = createClient({ rows: [buyerTicket()], instructor: false });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ success: false, messageKey: 'UNAUTHORIZED' }));
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
  });

  it('refuses participants and any other status', async () => {
    const client = createClient({ rows: [buyerTicket()] });
    expect((await cancelEnrollments(request({ enrollmentIds: [101] }, 'user_access'), logger, { client })).messageKey).toBe(
      'UNAUTHORIZED'
    );
    expect((await cancelEnrollments(request({ enrollmentIds: [101], status: 'CONFIRMED' }), logger, { client })).messageKey).toBe(
      'INVALID_INPUT'
    );
  });
});

describe('the refund is recorded together with the status (#2368)', () => {
  const recorded = (client) => calls(client, 'CancelEnrollmentsWithRefund')[0].due.map((r) => [r.courseEnrollmentId, r.amount, r.status]);

  it('so none is lost when the function dies before asking Stripe', async () => {
    const client = createClient({ rows: [buyerTicket(), secondTicket()] });
    await cancelEnrollments(
      request({ enrollmentIds: [101, 102], refundAmounts: [{ enrollmentId: 101, amount: 3000 }] }),
      logger,
      { client, stripe: createStripe() }
    );
    expect(recorded(client)).toEqual([[101, 3000, 'REQUESTED'], [102, 2900, 'REQUESTED']]);
  });

  it('but only when something is to be refunded', async () => {
    const free = enrollment(103, { priceAtPurchase: 0 });
    const client = createClient({ rows: [buyerTicket(), free] });
    await cancelEnrollments(
      request({ enrollmentIds: [101, 103], refundAmounts: [{ enrollmentId: 101, amount: 0 }] }),
      logger,
      { client, stripe: createStripe() }
    );
    expect(recorded(client)).toEqual([]);

    const unticked = createClient({ rows: [buyerTicket()] });
    await cancelEnrollments(request({ enrollmentIds: [101], refund: false }), logger, { client: unticked, stripe: createStripe() });
    expect(recorded(unticked)).toEqual([]);
  });

  it('and taken back in the same write for someone who moved on meanwhile and was not cancelled', async () => {
    const client = createClient({ rows: [buyerTicket(), secondTicket()], changedIds: [101] });
    const stripe = createStripe();
    await cancelEnrollments(request({ enrollmentIds: [101, 102] }), logger, { client, stripe });
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([
      expect.objectContaining({ dueEnrollmentIds: [101, 102], dueOrderIds: [ORDER_ID, ORDER_ID] }),
    ]);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
  });

  it('and adopts a refund that was made just before it got the row', async () => {
    // Another organizer's attempt pays, times out and is recorded FAILED while this one is at the first Ticket.
    const failed = [{ id: 502, courseEnrollmentId: 102, status: 'FAILED', amount: 2900 }];
    const client = createClient({ rows: [buyerTicket({ Order: order({ Refunds: failed }) }), secondTicket({ Order: order({ Refunds: failed }) })] });
    const stripe = createStripe();
    const create = stripe.refunds.create.getMockImplementation();
    stripe.refunds.create.mockImplementation(async (params, options) => {
      const made = await create(params, options);
      stripe.refunds.list.mockResolvedValue({ data: [made, { id: 're_other', status: 'succeeded', amount: 2900, metadata: { refundId: '502' } }] });
      return made;
    });

    await cancelEnrollments(
      request({ enrollmentIds: [101, 102], refundAmounts: [{ enrollmentId: 102, amount: 1000 }] }),
      logger,
      { client, stripe }
    );
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(calls(client, 'RecordStripeRefund')).toContainEqual(expect.objectContaining({ id: 502, stripeRefundId: 're_other', amount: 2900 }));
  });
});

describe('applications with payment (#2364)', () => {
  const PAID_APPLICATION = 'APPROVAL_WITH_INPUT_AND_PAYMENT';
  const applicationOrder = (id, fields = {}) =>
    order({
      id,
      Course: { id: COURSE_ID, title: 'Design Thinking', registrationType: PAID_APPLICATION },
      Invoices: [{ id: id * 10, status: 'PAID', grossTotal: 4900, stripePaymentIntentId: `pi_${id}`, stripeInvoiceId: `in_${id}` }],
      ...fields,
    });
  /** Everyone applies with their own Order: enrollment 201 has Order 1, 202 has Order 2 and so on. */
  const applicant = (id, fields = {}) => enrollment(id, { status: 'APPLIED', Order: applicationOrder(id - 200), ...fields });
  const collecting = (id) =>
    applicationOrder(id - 200, { Invoices: [{ id: 1, status: 'ISSUED', grossTotal: 4900, stripePaymentIntentId: `pi_${id - 200}` }] });

  it('declines several and refunds each in full; one refund failing does not stop the others', async () => {
    const dinner = { orderId: 3, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } };
    const client = createClient({ rows: [applicant(201), applicant(202), applicant(203, { TicketAddons: [dinner] })] });
    const stripe = createStripe();
    const accept = stripe.refunds.create.getMockImplementation();
    stripe.refunds.create.mockImplementation(async (params) => {
      if (params.payment_intent === 'pi_2') throw new Error('charge_disputed');
      return accept(params);
    });

    const result = await cancelEnrollments(
      request({ enrollmentIds: [201, 202, 203], status: 'REJECTED', refund: true }),
      logger,
      { client, stripe }
    );

    expect(result).toEqual({
      success: true,
      changedCount: 3,
      refundedCount: 2,
      refundTotal: 4900 + 5900,
      failedRefundCount: 1,
      owedRefundCount: 0,
      owedRefundTotal: 0,
      messageKey: 'REFUND_FAILED',
    });
    expect(calls(client, 'RecordFailedRefund')).toEqual([{ id: 502, failureMessage: 'charge_disputed' }]);
  });

  it.each(['UpsertTicketRefund', 'MarkTicketInvoiceRefunded'])('goes on with the others when Hasura fails at %s', async (operation) => {
    const client = createClient({ rows: [applicant(201), applicant(202)] });
    const answer = client.request.getMockImplementation();
    let failures = 0;
    client.request.mockImplementation(async (document, variables, headers) => {
      if (operationName(document) === operation && failures++ === 0) throw new Error('timeout');
      return answer(document, variables, headers);
    });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [201, 202], status: 'REJECTED' }), logger, { client, stripe });

    // Without its row a refund is not made, and told as failed; the invoice mark only follows the money.
    const failed = operation === 'UpsertTicketRefund' ? 1 : 0;
    expect(result).toEqual(
      expect.objectContaining({ success: true, changedCount: 2, refundedCount: 2 - failed, failedRefundCount: failed })
    );
    expect(stripe.refunds.create).toHaveBeenCalledTimes(2 - failed);
  });

  it('still owes the full amount when the refund of a cancelled application failed', async () => {
    const failed = applicationOrder(1, { Refunds: [{ id: 501, courseEnrollmentId: 201, amount: 4900, status: 'FAILED' }] });
    const rows = [applicant(201, { status: 'CANCELLED', Order: failed })];

    const lowered = await cancelEnrollments(
      request({ enrollmentIds: [201], refundAmounts: [{ enrollmentId: 201, amount: 2000 }] }),
      logger,
      { client: createClient({ rows }), stripe: createStripe() }
    );
    expect(lowered.messageKey).toBe('UNDECIDED_REFUNDS_IN_FULL');

    const retried = await cancelEnrollments(request({ enrollmentIds: [201], refund: false }), logger, {
      client: createClient({ rows }),
      stripe: createStripe(),
    });
    expect(retried).toEqual(expect.objectContaining({ changedCount: 0, refundedCount: 1, refundTotal: 4900 }));
  });

  it('leaves an unfinished checkout alone after payment was switched off for the course', async () => {
    const Course = { title: 'Design Thinking', registrationType: 'APPROVAL_WITH_INPUT' };
    const client = createClient({ rows: [applicant(201, { Order: applicationOrder(1, { status: 'OPEN', Invoices: [], Course }) })] });
    const result = await cancelEnrollments(request({ enrollmentIds: [201], status: 'REJECTED' }), logger, {
      client,
      stripe: createStripe(),
    });
    expect(result.changedCount).toBe(0);
  });

  it('declines a free tier, and someone who applied before payment was switched on, without a refund call', async () => {
    const free = applicant(201, { priceAtPurchase: 0, Order: applicationOrder(1, { Invoices: [] }) });
    const beforePayment = applicant(202, { priceAtPurchase: null, Order: null });
    const client = createClient({ rows: [free, beforePayment] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [201, 202], status: 'REJECTED' }), logger, { client, stripe });

    expect(result).toEqual(expect.objectContaining({ success: true, changedCount: 2, refundedCount: 0, failedRefundCount: 0 }));
    expect(stripe.refunds.list).not.toHaveBeenCalled();
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('refunds an undecided application in full when it is cancelled without a refund', async () => {
    const client = createClient({ rows: [applicant(201), buyerTicket()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [201, 101], refund: false }), logger, { client, stripe });

    // The confirmed one is the organizer's decision; the undecided one is not.
    expect(result).toEqual(expect.objectContaining({ changedCount: 2, refundedCount: 1, refundTotal: 4900 }));
    expect(calls(client, 'UpsertTicketRefund')).toEqual([expect.objectContaining({ courseEnrollmentId: 201, amount: 4900 })]);
  });

  it.each([[0], [2000]])('refuses to refund an undecided application only %p cents', async (amount) => {
    const client = createClient({ rows: [applicant(201)] });
    const result = await cancelEnrollments(
      request({ enrollmentIds: [201], refundAmounts: [{ enrollmentId: 201, amount }] }),
      logger,
      { client, stripe: createStripe() }
    );
    expect(result).toEqual(expect.objectContaining({ success: false, messageKey: 'UNDECIDED_REFUNDS_IN_FULL' }));
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
  });

  describe('while the direct debit is still being collected (#2365)', () => {
    const owed = (id, fields = {}) => ({
      ...collecting(id),
      Refunds: [{ id: 501, courseEnrollmentId: id, amount: 4900, status: 'OWED' }],
      ...fields,
    });

    it.each(['REJECTED', 'CANCELLED'])('ends the application at once (%s) and records the full refund as owed', async (status) => {
      const dinner = { orderId: 1, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } };
      const client = createClient({ rows: [applicant(201, { Order: collecting(201), TicketAddons: [dinner] })] });
      const stripe = createStripe();

      const result = await cancelEnrollments(request({ enrollmentIds: [201], status, refund: false }), logger, { client, stripe });

      expect(result).toEqual({
        success: true,
        changedCount: 1,
        refundedCount: 0,
        refundTotal: 0,
        failedRefundCount: 0,
        owedRefundCount: 1,
        owedRefundTotal: 5900,
        messageKey: null,
      });
      // In the same write as the status: neither can happen without the other.
      const [write] = calls(client, 'CancelEnrollmentsWithRefund');
      expect(write).toMatchObject({ enrollmentIds: [201], status, owedOrderIds: [1], owedEnrollmentIds: [201] });
      expect(write.owed).toEqual([
        {
          orderId: 1,
          courseEnrollmentId: 201,
          invoiceId: 1,
          amount: 5900,
          ticketParts: [
            { name: 'Regular', price: 4900, vatRate: 19 },
            { name: 'Dinner', price: 1000, vatRate: 7 },
          ],
          createdById: ORGANIZER_ID,
          status: 'OWED',
        },
      ]);
      expect(stripe.refunds.create).not.toHaveBeenCalled();
      // The money may have arrived, or the debit bounced, while this was written.
      expect(calls(client, 'SettleOwedRefunds')).toEqual([{ orderIds: [1] }]);
    });

    it('declines and refunds the others of a mixed batch', async () => {
      const client = createClient({ rows: [applicant(201), applicant(202, { Order: collecting(202) }), applicant(203)] });
      const stripe = createStripe();

      const result = await cancelEnrollments(request({ enrollmentIds: [201, 202, 203], status: 'REJECTED' }), logger, { client, stripe });

      expect(result).toEqual(
        expect.objectContaining({ success: true, changedCount: 3, refundedCount: 2, refundTotal: 9800, owedRefundCount: 1, owedRefundTotal: 4900 })
      );
      expect(stripe.refunds.create.mock.calls.map(([params]) => params.payment_intent)).toEqual(['pi_1', 'pi_3']);
    });

    it('owes nothing to someone who was accepted at the same moment', async () => {
      const client = createClient({ rows: [applicant(201, { Order: collecting(201) })], changedIds: [] });
      const result = await cancelEnrollments(request({ enrollmentIds: [201], status: 'REJECTED' }), logger, { client, stripe: createStripe() });
      expect(result).toEqual(expect.objectContaining({ changedCount: 0, owedRefundCount: 0 }));
      // Nor asks whether anything is due; the write itself drops the row again.
      expect(calls(client, 'SettleOwedRefunds')).toEqual([]);
    });

    // Both read the application while it was undecided; the first write has ended it with its refund owed.
    it.each([
      ['withdrawn by the applicant', 'CANCELLED', 'REJECTED', 1],
      ['declined by an organizer', 'REJECTED', 'CANCELLED', 1],
      ['accepted by an organizer', 'CONFIRMED', 'REJECTED', 0],
    ])('when it was %s at the same moment, only that decision counts', async (_, statusNow, status, owedRows) => {
      const client = createClient({ rows: [applicant(201, { Order: collecting(201) })], changedIds: [] });
      let refunds = statusNow === 'CONFIRMED' ? [] : [{ courseEnrollmentId: 201, orderId: 1, status: 'OWED' }];
      const answer = client.request.getMockImplementation();
      client.request.mockImplementation(async (document, variables, headers) => {
        if (operationName(document) === 'CancelEnrollmentsWithRefund') {
          if (refunds.length === 0) refunds = variables.owed;
          // The database's part: whom the write takes the owed refund back from, as the mutation says.
          const source = typeof document === 'string' ? document : document.loc.source.body;
          const [, operator, value] = source.match(/_in: \$owedOrderIds[\s\S]*?CourseEnrollment: \{ status: \{ (_neq|_nin): ([^}]+?) \} \}/);
          const spared = operator === '_neq' ? [variables.status] : value.match(/\w+/g);
          refunds = refunds.filter(() => spared.includes(statusNow));
        }
        return answer(document, variables, headers);
      });

      const result = await cancelEnrollments(request({ enrollmentIds: [201], status }), logger, { client, stripe: createStripe() });

      expect(refunds).toHaveLength(owedRows);
      expect(result).toEqual(expect.objectContaining({ changedCount: 0, owedRefundCount: 0, owedRefundTotal: 0 }));
    });

    it('owes nothing to an accepted person cancelled without a refund', async () => {
      const client = createClient({ rows: [applicant(201, { status: 'CONFIRMED', Order: collecting(201) })] });
      const result = await cancelEnrollments(request({ enrollmentIds: [201], refund: false }), logger, { client, stripe: createStripe() });
      expect(result).toEqual(expect.objectContaining({ changedCount: 1, owedRefundCount: 0 }));
      expect(calls(client, 'CancelEnrollmentsWithRefund')[0].owed).toEqual([]);
    });

    it('still refuses to refund an accepted person before the money is in', async () => {
      const client = createClient({ rows: [applicant(201, { status: 'CONFIRMED', Order: collecting(201) }), applicant(202, { Order: collecting(202) })] });
      const result = await cancelEnrollments(request({ enrollmentIds: [201, 202] }), logger, { client, stripe: createStripe() });
      expect(result.messageKey).toBe('NOT_COLLECTED');
      expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
    });

    it('ends nobody when the owed refund cannot be recorded with it', async () => {
      const client = createClient({ rows: [applicant(201, { Order: collecting(201) })] });
      const answer = client.request.getMockImplementation();
      client.request.mockImplementation(async (document, variables, headers) => {
        if (operationName(document) === 'CancelEnrollmentsWithRefund') throw new Error('timeout');
        return answer(document, variables, headers);
      });
      const failed = await cancelEnrollments(request({ enrollmentIds: [201], status: 'REJECTED' }), logger, { client, stripe: createStripe() });
      expect(failed).toEqual(expect.objectContaining({ success: false, messageKey: 'CANCELLATION_ERROR' }));
    });

    it('leaves a refund alone that is owed already, and never lets it be lowered', async () => {
      const rows = [applicant(201, { status: 'CANCELLED', Order: owed(201) })];
      const client = createClient({ rows });
      const again = await cancelEnrollments(request({ enrollmentIds: [201] }), logger, { client, stripe: createStripe() });
      expect(again).toEqual(expect.objectContaining({ success: true, changedCount: 0, owedRefundCount: 0 }));
      expect(calls(client, 'UpsertTicketRefund')).toEqual([]);

      const lowered = await cancelEnrollments(
        request({ enrollmentIds: [201], refundAmounts: [{ enrollmentId: 201, amount: 100 }] }),
        logger,
        { client: createClient({ rows }), stripe: createStripe() }
      );
      expect(lowered.messageKey).toBe('UNDECIDED_REFUNDS_IN_FULL');
    });

    it('tells the dialog that the refund is owed already', async () => {
      const client = createClient({ rows: [applicant(201, { status: 'REJECTED', Order: owed(201) })] });
      const { refunds } = await enrollmentRefunds(request({ enrollmentIds: [201] }), logger, { client });
      expect(refunds).toEqual([{ enrollmentId: 201, amount: 4900, refundable: false, reason: 'REFUND_OWED', fullRefundOnly: true }]);
    });
  });

  it.each(['REJECTED', 'CANCELLED'])('leaves an unfinished checkout alone (%s): it can still be paid', async (status) => {
    const client = createClient({ rows: [applicant(201), applicant(202, { Order: applicationOrder(2, { status: 'OPEN', Invoices: [] }) })] });

    await cancelEnrollments(request({ enrollmentIds: [201, 202], status }), logger, { client, stripe: createStripe() });

    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([expect.objectContaining({ enrollmentIds: [201] })]);
  });

  it('tells the database guard that the refund is taken care of', async () => {
    const client = createClient({ rows: [applicant(201)] });
    await cancelEnrollments(request({ enrollmentIds: [201], status: 'REJECTED' }), logger, { client, stripe: createStripe() });

    const write = client.request.mock.calls.find(([doc]) => operationName(doc) === 'CancelEnrollmentsWithRefund');
    expect(write[2]).toEqual({ 'x-hasura-user-id': ORGANIZER_ID, 'x-hasura-refunds-ticket': 'true' });
  });

  it('tells the dialog who can only be refunded in full', async () => {
    const free = applicant(203, { priceAtPurchase: 0, Order: applicationOrder(3, { Invoices: [] }) });
    // The applicant withdrew (#2366), but the refund never got as far as its row.
    const withdrawn = applicant(204, { status: 'CANCELLED', withdrawnAt: '2026-12-23T10:00:00Z' });
    const client = createClient({ rows: [buyerTicket(), applicant(201), applicant(202, { Order: collecting(202) }), free, withdrawn] });

    const { refunds } = await enrollmentRefunds(request({ enrollmentIds: [101, 201, 202, 203, 204] }), logger, { client });

    expect(refunds.map(({ enrollmentId, fullRefundOnly }) => [enrollmentId, fullRefundOnly])).toEqual([
      [101, false],
      [201, true],
      [202, true],
      [203, false],
      [204, true],
    ]);
  });
});

describe('cancellation fee and credit note', () => {
  const withAddon = (fields = {}) =>
    buyerTicket({
      // 49 € tier at 19 % and a 10 € dinner at 7 %; an add-on of an earlier purchase is history.
      TicketAddons: [
        { orderId: ORDER_ID, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } },
        { orderId: 3, priceAtPurchase: 500, vatRateAtPurchase: '19.00', TicketOption: { name: 'Old' } },
      ],
      ...fields,
    });

  it('refunds a Ticket with its add-ons in full, leaving the credit note to the success trigger', async () => {
    const client = createClient({ rows: [withAddon()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundTotal).toBe(5900);
    expect(stripe.refunds.create.mock.calls[0][0].amount).toBe(5900);
    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
  });

  it('keeps a cancellation fee: refunds the lower amount', async () => {
    const client = createClient({ rows: [withAddon()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(
      request({ enrollmentIds: [101], refundAmounts: [{ enrollmentId: 101, amount: 2950 }] }),
      logger,
      { client, stripe }
    );

    expect(result.refundTotal).toBe(2950);
    expect(stripe.refunds.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 2950 }), {
      idempotencyKey: 'eduhub-refund-501-0-2950',
    });
    expect(calls(client, 'UpsertTicketRefund')[0].amount).toBe(2950);
  });

  it('refunds a declined application in full and refuses a lower amount', async () => {
    const applied = () => withAddon({ status: 'APPLIED' });
    const refused = await cancelEnrollments(
      request({ enrollmentIds: [101], status: 'REJECTED', refundAmounts: [{ enrollmentId: 101, amount: 2950 }] }),
      logger,
      { client: createClient({ rows: [applied()] }), stripe: createStripe() }
    );
    expect(refused).toEqual(expect.objectContaining({ success: false, messageKey: 'UNDECIDED_REFUNDS_IN_FULL' }));

    const client = createClient({ rows: [applied()] });
    const declined = await cancelEnrollments(
      request({ enrollmentIds: [101], status: 'REJECTED', refund: false, refundAmounts: [{ enrollmentId: 101, amount: 5900 }] }),
      logger,
      { client, stripe: createStripe() }
    );
    expect(declined.refundTotal).toBe(5900);
  });

  it('refunds nothing for an amount of 0 but still cancels', async () => {
    const client = createClient({ rows: [withAddon()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(
      request({ enrollmentIds: [101], refundAmounts: [{ enrollmentId: 101, amount: 0 }] }),
      logger,
      { client, stripe }
    );

    expect(result).toEqual(expect.objectContaining({ changedCount: 1, refundedCount: 0 }));
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('refuses a refund above what the Ticket cost, changing nothing', async () => {
    const client = createClient({ rows: [withAddon()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(
      request({ enrollmentIds: [101], refundAmounts: [{ enrollmentId: 101, amount: 5901 }] }),
      logger,
      { client, stripe }
    );

    expect(result).toEqual(expect.objectContaining({ success: false, messageKey: 'REFUND_TOO_HIGH' }));
    expect(calls(client, 'CancelEnrollmentsWithRefund')).toEqual([]);
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it.each([[-1], [1.5], ['100']])('refuses the amount %p', async (amount) => {
    const client = createClient({ rows: [withAddon()] });
    const result = await cancelEnrollments(
      request({ enrollmentIds: [101], refundAmounts: [{ enrollmentId: 101, amount }] }),
      logger,
      { client, stripe: createStripe() }
    );
    expect(result.messageKey).toBe('INVALID_INPUT');
  });

  it('documents the amount Stripe really refunded when it adopts an earlier refund', async () => {
    const client = createClient({ rows: [buyerTicket()] });
    // The first request refunded 49 € and timed out; the retry asks for 29,50 €.
    const stripe = createStripe({ existingRefunds: [{ id: 're_earlier', status: 'succeeded', amount: 4900, metadata: { refundId: '501' } }] });

    const result = await cancelEnrollments(
      request({ enrollmentIds: [101], refundAmounts: [{ enrollmentId: 101, amount: 2950 }] }),
      logger,
      { client, stripe }
    );

    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(calls(client, 'RecordStripeRefund')[0].amount).toBe(4900);
    expect(result.refundTotal).toBe(4900);
  });

  it('issues the credit note it could not issue before, without refunding again', async () => {
    const paidBack = order({
      Refunds: [{ id: 501, courseEnrollmentId: 101, amount: 4900, status: 'SUCCEEDED', stripeRefundId: 're_earlier', stripeCreditNoteId: null }],
    });
    const client = createClient({ rows: [buyerTicket({ status: 'CANCELLED', Order: paidBack })] });
    const stripe = createStripe();

    await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(stripe.creditNotes.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({ refunds: [{ refund: 're_earlier', amount_refunded: 4900 }] })
    );
    expect(calls(client, 'RecordRefundCreditNote')).toHaveLength(1);
  });

  it('still refunds when the Order has no Stripe invoice yet, leaving the credit note for later', async () => {
    const noDocument = order({ Invoices: [{ id: INVOICE_ID, status: 'PAID', grossTotal: 4900, stripePaymentIntentId: 'pi_test_1', stripeInvoiceId: null }] });
    const client = createClient({ rows: [buyerTicket({ Order: noDocument })] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundedCount).toBe(1);
    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
    expect(calls(client, 'RecordRefundCreditNote')).toEqual([]);
  });

  it('marks the status change with the organizer, so mails can tell who cancelled', async () => {
    const client = createClient({ rows: [buyerTicket()] });

    await cancelEnrollments(request({ enrollmentIds: [101], refund: false }), logger, { client, stripe: createStripe() });

    const [, , headers] = client.request.mock.calls.find(([doc]) => operationName(doc) === 'CancelEnrollmentsWithRefund');
    expect(headers).toEqual(expect.objectContaining({ 'x-hasura-user-id': ORGANIZER_ID }));
  });
});

describe('enrollmentRefunds', () => {
  it('says what each registration would pay back', async () => {
    const client = createClient({
      rows: [
        buyerTicket(),
        secondTicket({ status: 'CANCELLED', Order: order({ Refunds: [{ id: 500, courseEnrollmentId: 102, amount: 2900, status: 'PENDING' }] }) }),
        enrollment(103, { priceAtPurchase: 0 }),
        enrollment(104, { Order: order({ Invoices: [{ id: 71, status: 'ISSUED', grossTotal: 4900, stripePaymentIntentId: null }] }) }),
      ],
    });

    const result = await enrollmentRefunds(request({ enrollmentIds: [101, 102, 103, 104] }), logger, { client });

    expect(result).toEqual({
      success: true,
      refunds: [
        { enrollmentId: 101, amount: 4900, refundable: true, reason: null, fullRefundOnly: false },
        { enrollmentId: 102, amount: 2900, refundable: false, reason: 'ALREADY_REFUNDED', fullRefundOnly: false },
        { enrollmentId: 103, amount: 0, refundable: false, reason: 'NOTHING_PAID', fullRefundOnly: false },
        { enrollmentId: 104, amount: 4900, refundable: false, reason: 'NOT_COLLECTED', fullRefundOnly: false },
      ],
    });
  });
});
