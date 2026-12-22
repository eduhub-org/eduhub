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
        };
      case 'UpsertTicketRefund':
        return { insert_Refund: { returning: [{ id: ids.shift() }] } };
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
      expect.objectContaining({ enrollmentIds: [102], status: 'CANCELLED' }),
    ]);
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_test_1', amount: 2900, metadata: { refundId: '501', orderId: '7', enrollmentId: '102' } },
      { idempotencyKey: 'eduhub-refund-501-0-2900' }
    );
    // Recorded on the Order's invoice, which stays PAID: only part of it went back.
    expect(calls(client, 'UpsertTicketRefund')).toEqual([
      { orderId: ORDER_ID, courseEnrollmentId: 102, invoiceId: INVOICE_ID, amount: 2900, createdById: ORGANIZER_ID },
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

  it('refunds a Ticket with its add-ons in full and documents it with a credit note per VAT rate', async () => {
    const client = createClient({ rows: [withAddon()] });
    const stripe = createStripe();

    const result = await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(result.refundTotal).toBe(5900);
    expect(stripe.refunds.create.mock.calls[0][0].amount).toBe(5900);
    expect(stripe.creditNotes.create).toHaveBeenCalledWith(
      {
        invoice: 'in_test_1',
        lines: [
          { type: 'custom_line_item', description: 'Ticket Gabi Guest, Design Thinking', quantity: 1, unit_amount: 4900, tax_rates: ['txr_19'] },
          { type: 'custom_line_item', description: 'Ticket Gabi Guest, Design Thinking', quantity: 1, unit_amount: 1000, tax_rates: ['txr_7'] },
        ],
        refunds: [{ refund: 're_test_1', amount_refunded: 5900 }],
        reason: 'order_change',
        memo: 'Erstattung / Refund: Ticket Gabi Guest, Design Thinking',
        metadata: { refundId: '501', stripeRefundId: 're_test_1', orderId: '7', enrollmentId: '101' },
      },
      { idempotencyKey: 'eduhub-credit-note-501-re_test_1' }
    );
    expect(calls(client, 'RecordRefundCreditNote')).toEqual([
      { id: 501, stripeCreditNoteId: 'cn_test_1', creditNoteNumber: 'OC-0001-CN-01', creditNotePdfUrl: 'https://pay.stripe.com/cn/1' },
    ]);
  });

  it('keeps a cancellation fee: refunds the lower amount, split over the VAT rates', async () => {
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
    const { lines, refunds } = stripe.creditNotes.create.mock.calls[0][0];
    expect(lines.map((l) => [l.unit_amount, l.tax_rates])).toEqual([
      [2450, ['txr_19']],
      [500, ['txr_7']],
    ]);
    expect(refunds).toEqual([{ refund: 're_test_1', amount_refunded: 2950 }]);
    expect(calls(client, 'UpsertTicketRefund')[0].amount).toBe(2950);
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
    expect(stripe.creditNotes.create.mock.calls[0][0].refunds).toEqual([{ refund: 're_earlier', amount_refunded: 4900 }]);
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

  it('adopts a credit note Stripe already made for the refund', async () => {
    const client = createClient({ rows: [buyerTicket()] });
    const stripe = createStripe({
      existingCreditNotes: [{ id: 'cn_earlier', number: 'OC-0001-CN-01', pdf: null, status: 'issued', metadata: { refundId: '501', stripeRefundId: 're_test_1' } }],
    });

    await cancelEnrollments(request({ enrollmentIds: [101] }), logger, { client, stripe });

    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
    expect(calls(client, 'RecordRefundCreditNote')[0].stripeCreditNoteId).toBe('cn_earlier');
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
    expect(headers).toEqual({ 'x-hasura-user-id': ORGANIZER_ID });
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
        { enrollmentId: 101, amount: 4900, refundable: true, reason: null },
        { enrollmentId: 102, amount: 2900, refundable: false, reason: 'ALREADY_REFUNDED' },
        { enrollmentId: 103, amount: 0, refundable: false, reason: 'NOTHING_PAID' },
        { enrollmentId: 104, amount: 4900, refundable: false, reason: 'NOT_COLLECTED' },
      ],
    });
  });
});
