/**
 * @jest-environment node
 */
import type { GraphQLClient } from 'graphql-request';
import type Stripe from 'stripe';

import {
  handleTicketOrderAsyncPaymentFailed,
  handleTicketOrderAsyncPaymentSucceeded,
  handleTicketOrderCompleted,
  handleTicketOrderExpired,
  handleRefundUpdated,
  parseOrderId,
  refundReleasedTicketOrder,
} from './stripeTicketOrder';
import { linkCheckoutInvoice } from './stripeInvoice';

const BUYER_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ID = 7;

type Call = { operation: string; variables: Record<string, unknown> };

/**
 * A Hasura stand-in that answers by operation name and remembers what was written, so repeated
 * deliveries see the state the first one left.
 */
const makeClient = ({
  orderStatus = 'OPEN',
  enrollmentStatus = 'APPLIED',
  registrationType = 'DIRECT_WITH_INPUT_AND_PAYMENT',
  holdsSomeone = true,
} = {}) => {
  const calls: Call[] = [];
  const state = {
    orderStatus,
    enrollmentStatus,
    invoices: [] as Array<Record<string, unknown>>,
    refunds: [] as Array<Record<string, unknown>>,
  };
  const request = jest.fn(async (query: unknown, variables: Record<string, unknown> = {}) => {
    const text = String((query as { loc?: { source: { body: string } } })?.loc?.source.body ?? query);
    const operation = text.match(/\b(?:query|mutation)\s+(\w+)/)?.[1] ?? '';
    calls.push({ operation, variables });
    switch (operation) {
      case 'GetTicketOrderForWebhook':
        return {
          Order_by_pk: {
            id: ORDER_ID,
            status: state.orderStatus,
            userId: BUYER_ID,
            Course: { registrationType, Program: { organizationId: 3, Organization: { invoiceNumberPrefix: 'OC' } } },
            CourseEnrollments: holdsSomeone
              ? [
                  {
                    id: 99,
                    userId: BUYER_ID,
                    status: state.enrollmentStatus,
                    priceAtPurchase: 3900,
                    vatRateAtPurchase: 19,
                    TicketOption: { name: 'Regular' },
                    TicketAddons: [
                      { priceAtPurchase: 1000, vatRateAtPurchase: '7', TicketOption: { name: 'Dinner' } },
                      { priceAtPurchase: 0, vatRateAtPurchase: 0, TicketOption: { name: 'Lunch' } },
                    ],
                  },
                ]
              : [],
          },
          Invoice: state.invoices.filter((i) => i.stripeCheckoutSessionId === variables.sessionId),
        };
      case 'CompleteTicketOrder':
        if (state.orderStatus === 'FAILED') throw new Error('CompleteTicketOrder on a FAILED Order');
        state.orderStatus = 'COMPLETED';
        if (['APPLIED', 'INVITED', 'EXPIRED'].includes(state.enrollmentStatus)) state.enrollmentStatus = 'CONFIRMED';
        if (['CANCELLED', 'REJECTED', 'ABORTED'].includes(state.enrollmentStatus)) {
          state.refunds.push(...(variables.refunds as Array<Record<string, unknown>>));
        }
        return { update_Order_by_pk: { id: ORDER_ID }, update_CourseEnrollment: { affected_rows: 1 } };
      case 'ReleaseTicketOrder':
        state.orderStatus = 'FAILED';
        return { update_Order: { affected_rows: 1 } };
      case 'CompleteTicketApplication':
        if (['OPEN', 'EXPIRED'].includes(state.orderStatus)) state.orderStatus = 'COMPLETED';
        return { update_Order: { affected_rows: 1 } };
      case 'InsertTicketOrderInvoice':
        state.invoices.push(variables);
        return { insert_Invoice_one: { id: 1 } };
      case 'ExpireTicketOrder':
        if (state.orderStatus === 'OPEN') state.orderStatus = 'EXPIRED';
        return { update_Order: { affected_rows: 1 } };
      case 'SetTicketOrderInvoiceStatus':
        state.invoices.filter((i) => i.status === 'ISSUED').forEach((i) => (i.status = variables.status));
        return { update_Invoice: { affected_rows: state.invoices.length } };
      case 'SettleOwedRefunds':
        // What the money of the Order's owed refunds has become, as the where clauses read it.
        if (state.orderStatus === 'COMPLETED' && state.invoices.some((i) => i.status === 'PAID')) {
          state.refunds.filter((r) => r.status === 'OWED').forEach((r) => (r.status = 'REQUESTED'));
        }
        if (state.orderStatus === 'FAILED') state.refunds = state.refunds.filter((r) => r.status !== 'OWED');
        return { update_Refund: { affected_rows: 0 }, delete_Refund: { affected_rows: 0 } };
      case 'GetTicketOrderStatus':
        return { Order_by_pk: { id: ORDER_ID, status: state.orderStatus } };
      case 'RecordReleasedOrderRefund':
        if (!state.refunds.some((r) => r.stripeRefundId === variables.stripeRefundId)) state.refunds.push(variables);
        return { insert_Refund_one: null };
      case 'GetRefusedReleasedRefund':
        return { Refund: state.refunds.filter((r) => r.orderId === variables.orderId && r.status === 'FAILED' && !r.stripeRefundId) };
      case 'RecordRefusedReleasedRefund':
        state.refunds.push({ ...variables, status: 'FAILED' });
        return { insert_Refund_one: { id: 1 } };
      case 'UpdateRefundStatus':
        return { update_Refund: { affected_rows: 1, returning: [{ id: 1, orderId: ORDER_ID, courseEnrollmentId: 99 }] } };
      case 'FailTicketOrder':
        if (
          state.orderStatus === 'COMPLETED' &&
          ['CONFIRMED', 'APPLIED'].includes(state.enrollmentStatus) &&
          !state.refunds.some((r) => r.status === 'OWED')
        ) {
          state.enrollmentStatus = 'ABORTED';
        }
        if (state.orderStatus === 'COMPLETED') state.orderStatus = 'FAILED';
        state.invoices.forEach((i) => (i.status = 'CANCELLED'));
        return { update_Order_by_pk: { id: ORDER_ID } };
      default:
        throw new Error(`Unexpected operation ${operation}`);
    }
  });
  return { client: { request } as unknown as GraphQLClient, calls, state };
};

const stripe = {
  invoices: {
    retrieve: jest.fn(async () => ({
      id: 'in_1',
      number: 'OC-0001',
      hosted_invoice_url: 'https://invoice.stripe.com/i/1',
      invoice_pdf: 'https://pay.stripe.com/invoice/1/pdf',
      status: 'paid',
    })),
  },
} as unknown as Stripe;

/** A Stripe double that remembers its refunds, so a repeated delivery finds the earlier one. */
const makeRefundingStripe = () => {
  const made: Stripe.Refund[] = [];
  const refunds = {
    list: jest.fn(async () => ({ data: made })),
    create: jest.fn(async (params: Stripe.RefundCreateParams) => {
      const refund = {
        id: `re_${made.length + 1}`,
        amount: 4900,
        currency: 'eur',
        status: 'succeeded',
        metadata: params.metadata,
      } as unknown as Stripe.Refund;
      made.push(refund);
      return refund;
    }),
  };
  return Object.assign(Object.create(stripe), { refunds }) as Stripe & { refunds: typeof refunds };
};

const session = (fields: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: 'cs_test_1',
    amount_total: 4900,
    total_details: { amount_tax: 782 },
    currency: 'eur',
    payment_status: 'paid',
    payment_intent: 'pi_1',
    invoice: 'in_1',
    metadata: { orderId: String(ORDER_ID), courseId: '42' },
    ...fields,
  } as unknown as Stripe.Checkout.Session);

describe('parseOrderId', () => {
  it.each([
    ['7', 7],
    [undefined, null],
    ['', null],
    ['0', null],
    ['7abc', null],
  ])('reads %p as %p', (value, expected) => {
    expect(parseOrderId(value)).toBe(expected);
  });
});

describe('handleTicketOrderCompleted', () => {
  it("confirms the Order's enrollment and writes one paid invoice", async () => {
    const { client, calls, state } = makeClient();

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state.orderStatus).toBe('COMPLETED');
    expect(state.enrollmentStatus).toBe('CONFIRMED');
    expect(state.invoices).toHaveLength(1);
    expect(state.invoices[0]).toMatchObject({
      orderId: ORDER_ID,
      courseEnrollmentId: 99,
      userId: BUYER_ID,
      organizationId: 3,
      invoiceNumber: 'OC-cs_test_1',
      status: 'PAID',
      grossTotal: 4900,
      vatTotal: 782,
      netTotal: 4118,
      currency: 'EUR',
      stripeCheckoutSessionId: 'cs_test_1',
      stripePaymentIntentId: 'pi_1',
      stripeInvoiceId: 'in_1',
      stripeInvoiceNumber: 'OC-0001',
    });
    expect(calls.map((c) => c.operation)).toEqual([
      'GetTicketOrderForWebhook',
      'CompleteTicketOrder',
      'InsertTicketOrderInvoice',
      'SettleOwedRefunds',
    ]);
    expect(state.refunds).toEqual([]);
  });

  it.each(['INVITED', 'EXPIRED'])('confirms someone from the waitlist who paid in time (%s)', async (enrollmentStatus) => {
    const { client, state } = makeClient({ enrollmentStatus });

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state.enrollmentStatus).toBe('CONFIRMED');
  });

  it('refunds the Ticket of someone cancelled while the checkout was open', async () => {
    const { client, state } = makeClient({ enrollmentStatus: 'CANCELLED' });

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state.enrollmentStatus).toBe('CANCELLED');
    expect(state.refunds).toEqual([
      {
        orderId: ORDER_ID,
        courseEnrollmentId: 99,
        amount: 4900,
        ticketParts: [
          { name: 'Regular', price: 3900, vatRate: 19 },
          { name: 'Dinner', price: 1000, vatRate: 7 },
        ],
        status: 'REQUESTED',
      },
    ]);
  });

  it('refunds it for a direct debit only once the money is in', async () => {
    const { client, state } = makeClient({ enrollmentStatus: 'CANCELLED' });

    await handleTicketOrderCompleted(client, stripe, session({ payment_status: 'unpaid' }), ORDER_ID);
    expect(state.refunds).toEqual([expect.objectContaining({ status: 'OWED' })]);

    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);
    expect(state.refunds).toEqual([expect.objectContaining({ status: 'REQUESTED' })]);
  });

  it('decides no refund for someone cancelled after the purchase when the event arrives again', async () => {
    const { client, state } = makeClient();
    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);
    state.enrollmentStatus = 'CANCELLED';

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state.refunds).toEqual([]);
  });

  it('refunds the whole payment when another Order took everyone over', async () => {
    const { client, state } = makeClient({ holdsSomeone: false });
    const refundingStripe = makeRefundingStripe();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);

    expect(state.orderStatus).toBe('FAILED');
    expect(refundingStripe.refunds.create).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('changes nothing when the same event arrives again', async () => {
    const { client, state } = makeClient();

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);
    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state.invoices).toHaveLength(1);
    expect(state.enrollmentStatus).toBe('CONFIRMED');
  });

  it('grants the place for a direct debit at once, with the invoice issued until the money arrives', async () => {
    const { client, state } = makeClient();

    await handleTicketOrderCompleted(client, stripe, session({ payment_status: 'unpaid', invoice: null }), ORDER_ID);

    expect(state.enrollmentStatus).toBe('CONFIRMED');
    expect(state.invoices[0]).toMatchObject({ status: 'ISSUED', stripeInvoiceId: null });
  });

  it('does not revive an Order that was released, confirms nobody and refunds the payment', async () => {
    const { client, state, calls } = makeClient({ orderStatus: 'FAILED' });
    const refundingStripe = makeRefundingStripe();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);

    expect(state.orderStatus).toBe('FAILED');
    expect(state.enrollmentStatus).toBe('APPLIED');
    expect(state.invoices).toHaveLength(0);
    expect(refundingStripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_1', metadata: { releasedOrderId: String(ORDER_ID) } },
      { idempotencyKey: 'eduhub-released-order-7-pi_1' }
    );
    expect(state.refunds).toEqual([
      expect.objectContaining({ orderId: ORDER_ID, amount: 4900, currency: 'EUR', status: 'SUCCEEDED', stripeRefundId: 're_1' }),
    ]);
    expect(calls.map((c) => c.operation)).not.toContain('CompleteTicketOrder');
    expect(calls.map((c) => c.operation)).not.toContain('InsertTicketOrderInvoice');
    warn.mockRestore();
  });

  it('refunds a released Order only once when the event is delivered again', async () => {
    const { client, state } = makeClient({ orderStatus: 'FAILED' });
    const refundingStripe = makeRefundingStripe();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);
    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);

    expect(refundingStripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(state.refunds).toHaveLength(1);
    jest.restoreAllMocks();
  });

  it('records once that Stripe refused the refund of a released Order, so the organizers are mailed (#2368)', async () => {
    const { client, state } = makeClient({ orderStatus: 'FAILED' });
    const refusingStripe = makeRefundingStripe();
    const refusal = Object.assign(new Error('insufficient_funds'), { type: 'StripeInvalidRequestError' });
    refusingStripe.refunds.create.mockRejectedValueOnce(refusal);

    await handleTicketOrderCompleted(client, refusingStripe, session(), ORDER_ID);
    // Delivered again: the organizers settle it by hand now, so it is not tried again either.
    await handleTicketOrderCompleted(client, refusingStripe, session(), ORDER_ID);

    expect(state.refunds).toEqual([
      { orderId: ORDER_ID, amount: 4900, currency: 'EUR', failureMessage: 'insufficient_funds', status: 'FAILED' },
    ]);
    expect(refusingStripe.refunds.create).toHaveBeenCalledTimes(1);
  });

  it('lets Stripe deliver the event again when it could not be reached for that refund', async () => {
    const { client, state } = makeClient({ orderStatus: 'FAILED' });
    const downStripe = makeRefundingStripe();
    downStripe.refunds.create.mockRejectedValueOnce(new Error('ECONNRESET'));

    await expect(handleTicketOrderCompleted(client, downStripe, session(), ORDER_ID)).rejects.toThrow('ECONNRESET');
    expect(state.refunds).toEqual([]);
  });

  it('refunds a released Order paid by direct debit only once the debit is collected', async () => {
    const { client, state } = makeClient({ orderStatus: 'FAILED' });
    const refundingStripe = makeRefundingStripe();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await handleTicketOrderCompleted(client, refundingStripe, session({ payment_status: 'unpaid' }), ORDER_ID);
    expect(refundingStripe.refunds.create).not.toHaveBeenCalled();

    await refundReleasedTicketOrder(client, refundingStripe, session(), ORDER_ID);
    expect(refundingStripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(state.refunds).toHaveLength(1);
    jest.restoreAllMocks();
  });

  it('refunds nothing when a debit is collected for an Order that holds its places', async () => {
    const { client } = makeClient({ orderStatus: 'COMPLETED' });
    const refundingStripe = makeRefundingStripe();

    await refundReleasedTicketOrder(client, refundingStripe, session(), ORDER_ID);

    expect(refundingStripe.refunds.create).not.toHaveBeenCalled();
  });

  it('fails loudly for an unknown Order so Stripe retries', async () => {
    const { client } = makeClient();
    (client.request as jest.Mock).mockResolvedValueOnce({ Order_by_pk: null, Invoice: [] });

    await expect(handleTicketOrderCompleted(client, stripe, session(), ORDER_ID)).rejects.toThrow(/Order 7/);
  });
});

describe('an application with payment (#2361)', () => {
  const registrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT';

  it('completes the Order and writes the invoice, and leaves the decision to the organizer', async () => {
    const { client, state } = makeClient({ registrationType });

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(state).toMatchObject({ orderStatus: 'COMPLETED', enrollmentStatus: 'APPLIED' });
    expect(state.invoices).toEqual([expect.objectContaining({ status: 'PAID', grossTotal: 4900, courseEnrollmentId: 99 })]);
  });

  it('changes nothing when the same events arrive again', async () => {
    const { client, state } = makeClient({ registrationType });
    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);
    const first = JSON.parse(JSON.stringify(state));

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);
    await handleTicketOrderExpired(client, ORDER_ID);

    expect(state).toEqual(first);
  });

  it('refunds a second checkout paid after another one took over the application', async () => {
    const { client, state } = makeClient({ registrationType, orderStatus: 'EXPIRED', holdsSomeone: false });
    const refundingStripe = makeRefundingStripe();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);
    await handleTicketOrderCompleted(client, refundingStripe, session(), ORDER_ID);

    expect(state.orderStatus).toBe('FAILED');
    expect(refundingStripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(state.invoices).toHaveLength(0);
    warn.mockRestore();
  });

  it('counts as applied while a direct debit settles, and ends when it bounces', async () => {
    const { client, state } = makeClient({ registrationType });

    await handleTicketOrderCompleted(client, stripe, session({ payment_status: 'unpaid' }), ORDER_ID);
    expect(state).toMatchObject({ orderStatus: 'COMPLETED', enrollmentStatus: 'APPLIED' });
    expect(state.invoices[0].status).toBe('ISSUED');

    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);
    expect(state).toMatchObject({ orderStatus: 'FAILED', enrollmentStatus: 'ABORTED' });
    expect(state.invoices[0].status).toBe('CANCELLED');
  });
});

describe('an application that ended while its direct debit was being collected (#2365)', () => {
  const registrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT';
  /** Paid by direct debit, then ended by the organizer: with its refund owed, or without one. */
  const ended = async (enrollmentStatus: string, refunds: Array<Record<string, unknown>> = []) => {
    const made = makeClient({ registrationType });
    await handleTicketOrderCompleted(made.client, stripe, session({ payment_status: 'unpaid' }), ORDER_ID);
    made.state.enrollmentStatus = enrollmentStatus;
    made.state.refunds = refunds;
    return made;
  };
  const owed = () => [{ id: 501, orderId: ORDER_ID, amount: 4900, status: 'OWED' }];

  it('makes the owed refund due when the money arrives', async () => {
    const { client, state } = await ended('REJECTED', owed());
    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);
    expect(state.invoices[0].status).toBe('PAID');
    expect(state.refunds).toEqual([expect.objectContaining({ id: 501, amount: 4900, status: 'REQUESTED' })]);
    expect(state.enrollmentStatus).toBe('REJECTED');
  });

  it('changes nothing when the event is repeated after the refund was made', async () => {
    const { client, state } = await ended('REJECTED', owed());
    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);
    state.refunds[0].status = 'SUCCEEDED';
    state.invoices[0].status = 'REFUNDED';

    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);

    expect(state.refunds[0].status).toBe('SUCCEEDED');
    expect(state.invoices[0].status).toBe('REFUNDED');
  });

  it('settles the refund only after the payment is recorded, so a decline at that moment sees it', async () => {
    const { client, calls } = await ended('REJECTED', owed());
    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);
    expect(calls.slice(-2)).toEqual([
      { operation: 'SetTicketOrderInvoiceStatus', variables: { sessionId: 'cs_test_1', status: 'PAID' } },
      { operation: 'SettleOwedRefunds', variables: { orderIds: [ORDER_ID] } },
    ]);
  });

  it('refunds nobody who was cancelled without a refund', async () => {
    const { client, state } = await ended('CANCELLED');
    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);
    expect(state.refunds).toEqual([]);
  });

  it('drops the owed refund when the debit bounces, and the decline stands', async () => {
    const { client, state } = await ended('REJECTED', owed());
    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);
    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);
    expect(state).toMatchObject({ orderStatus: 'FAILED', enrollmentStatus: 'REJECTED', refunds: [] });
    expect(state.invoices[0].status).toBe('CANCELLED');
  });

  it('keeps the place of someone declined and then added by hand when the debit bounces', async () => {
    const { client, state } = await ended('CONFIRMED', owed());
    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);
    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);
    expect(state).toMatchObject({ enrollmentStatus: 'CONFIRMED', refunds: [] });
  });

  it('makes a refund due that was owed before the invoice of a paid checkout was written', async () => {
    const { client, state } = makeClient({ registrationType, orderStatus: 'COMPLETED', enrollmentStatus: 'REJECTED' });
    state.refunds = owed();
    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);
    expect(state.refunds[0].status).toBe('REQUESTED');
  });
});

describe('direct debit settling later', () => {
  it('marks the invoice paid when the money arrives', async () => {
    const { client, state } = makeClient();
    await handleTicketOrderCompleted(client, stripe, session({ payment_status: 'unpaid' }), ORDER_ID);

    await handleTicketOrderAsyncPaymentSucceeded(client, session(), ORDER_ID);

    expect(state.invoices[0].status).toBe('PAID');
  });

  it('takes the place back and cancels the invoice when the debit fails', async () => {
    const { client, state, calls } = makeClient();
    await handleTicketOrderCompleted(client, stripe, session({ payment_status: 'unpaid' }), ORDER_ID);

    await handleTicketOrderAsyncPaymentFailed(client, session(), ORDER_ID);

    expect(state.orderStatus).toBe('FAILED');
    expect(state.enrollmentStatus).toBe('ABORTED');
    expect(state.invoices[0].status).toBe('CANCELLED');
    expect(calls.find((c) => c.operation === 'FailTicketOrder')?.variables).toMatchObject({ orderId: ORDER_ID, sessionId: 'cs_test_1' });
  });
});

describe('handleTicketOrderExpired', () => {
  it('releases the places of an open Order and writes no invoice', async () => {
    const { client, state, calls } = makeClient();

    await handleTicketOrderExpired(client, ORDER_ID);

    expect(state.orderStatus).toBe('EXPIRED');
    expect(state.enrollmentStatus).toBe('APPLIED');
    expect(state.invoices).toHaveLength(0);
    expect(calls).toEqual([{ operation: 'ExpireTicketOrder', variables: { orderId: ORDER_ID } }]);
  });

  it('leaves a completed Order alone', async () => {
    const { client, state } = makeClient({ orderStatus: 'COMPLETED', enrollmentStatus: 'CONFIRMED' });

    await handleTicketOrderExpired(client, ORDER_ID);

    expect(state.orderStatus).toBe('COMPLETED');
  });
});

describe('linking the invoice of a direct debit later', () => {
  it("finds the Order's invoice row by the orderId in the invoice metadata", async () => {
    const request = jest.fn<Promise<unknown>, [unknown, Record<string, unknown>?]>(async (query) => {
      const text = String((query as { loc?: { source: { body: string } } })?.loc?.source.body ?? query);
      if (text.includes('GetUnlinkedCheckoutInvoice')) return { Invoice: [{ id: 5 }], linked: [] };
      return { update_Invoice: { affected_rows: 1 } };
    });
    const invoiceDoc = { id: 'in_2', total: 4900, metadata: { orderId: String(ORDER_ID), courseId: '42' } };

    const linked = await linkCheckoutInvoice({ request } as unknown as GraphQLClient, invoiceDoc as unknown as Stripe.Invoice);

    expect(linked).toBe(true);
    expect(request.mock.calls[0][1]).toMatchObject({ where: { orderId: { _eq: ORDER_ID }, grossTotal: { _eq: 4900 } } });
  });
});

// Several Tickets in one Order (#2337): one payment confirms every person's enrollment, which is
// what queues each person's mail (sendEnrollmentEmail on APPLIED -> CONFIRMED), and the buyer gets
// the one invoice whether or not they take a place.
describe('handleTicketOrderCompleted: an Order for several people', () => {
  const makeOrderClient = (enrollments: Array<{ id: number; userId: string; status: string }>) => {
    const documents: Record<string, string> = {};
    const invoices: Array<Record<string, unknown>> = [];
    const request = jest.fn(async (query: unknown, variables: Record<string, unknown> = {}) => {
      const text = String((query as { loc?: { source: { body: string } } })?.loc?.source.body ?? query);
      const operation = text.match(/\b(?:query|mutation)\s+(\w+)/)?.[1] ?? '';
      documents[operation] = text;
      switch (operation) {
        case 'GetTicketOrderForWebhook':
          return {
            Order_by_pk: {
              id: ORDER_ID,
              status: 'OPEN',
              userId: BUYER_ID,
              Course: { Program: { organizationId: 3, Organization: { invoiceNumberPrefix: 'OC' } } },
              CourseEnrollments: enrollments.map((e) => ({ ...e, priceAtPurchase: 4900, vatRateAtPurchase: 19, TicketOption: null, TicketAddons: [] })),
            },
            Invoice: [],
          };
        case 'CompleteTicketOrder':
          enrollments.forEach((e) => {
            if (e.status === 'APPLIED') e.status = 'CONFIRMED';
          });
          return { update_Order: { affected_rows: 1 }, update_CourseEnrollment: { affected_rows: enrollments.length } };
        case 'InsertTicketOrderInvoice':
          invoices.push(variables);
          return { insert_Invoice_one: { id: 1 } };
        case 'SettleOwedRefunds':
          return { update_Refund: { affected_rows: 0 }, delete_Refund: { affected_rows: 0 } };
        default:
          throw new Error(`Unexpected operation ${operation}`);
      }
    });
    return { client: { request } as unknown as GraphQLClient, documents, invoices };
  };

  it("confirms every person's enrollment of the Order, which queues their mails", async () => {
    const enrollments = [
      { id: 99, userId: BUYER_ID, status: 'APPLIED' },
      { id: 100, userId: 'guest-1', status: 'APPLIED' },
      { id: 101, userId: 'user-ken', status: 'APPLIED' },
    ];
    const { client, documents, invoices } = makeOrderClient(enrollments);

    await handleTicketOrderCompleted(client, stripe, session({ amount_total: 12700 }), ORDER_ID);

    expect(documents.CompleteTicketOrder).toMatch(/orderId: \{ _eq: \$orderId \}, status: \{ _in: \[APPLIED, INVITED, EXPIRED\] \}/);
    expect(enrollments.map((e) => e.status)).toEqual(['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
    expect(invoices).toEqual([
      expect.objectContaining({ orderId: ORDER_ID, userId: BUYER_ID, courseEnrollmentId: 99, grossTotal: 12700 }),
    ]);
  });

  it('bills a buyer who takes no place, without an enrollment of their own', async () => {
    const enrollments = [{ id: 100, userId: 'guest-1', status: 'APPLIED' }];
    const { client, invoices } = makeOrderClient(enrollments);

    await handleTicketOrderCompleted(client, stripe, session(), ORDER_ID);

    expect(enrollments[0].status).toBe('CONFIRMED');
    expect(invoices).toEqual([expect.objectContaining({ userId: BUYER_ID, courseEnrollmentId: null })]);
  });
});

describe('handleRefundUpdated', () => {
  it('records a finished refund, moving only forward', async () => {
    const { client, calls } = makeClient();

    await handleRefundUpdated(client, { id: 're_9', status: 'succeeded' } as Stripe.Refund);

    expect(calls[0]).toEqual({
      operation: 'UpdateRefundStatus',
      variables: { stripeRefundId: 're_9', refundId: 0, status: 'SUCCEEDED', from: ['REQUESTED', 'PENDING', 'FAILED'], failureMessage: null },
    });
  });

  it('finds the row by its id when the event beats the action to the Stripe id', async () => {
    const { client, calls } = makeClient();

    await handleRefundUpdated(client, { id: 're_9', status: 'pending', metadata: { refundId: '501' } } as unknown as Stripe.Refund);

    expect(calls[0].variables).toMatchObject({ stripeRefundId: 're_9', refundId: 501, status: 'PENDING' });
  });

  it('writes the row of a released Order refund if the event comes first', async () => {
    const { client, state } = makeClient();

    await handleRefundUpdated(client, {
      id: 're_7',
      status: 'succeeded',
      amount: 4900,
      currency: 'eur',
      metadata: { releasedOrderId: '7' },
    } as unknown as Stripe.Refund);

    expect(state.refunds).toEqual([expect.objectContaining({ orderId: 7, stripeRefundId: 're_7', status: 'SUCCEEDED' })]);
  });

  it('keeps a released Order refund failed when a late event says it succeeded', async () => {
    const { client, calls } = makeClient();
    const refund = { id: 're_7', status: 'succeeded', amount: 4900, currency: 'eur', metadata: { releasedOrderId: '7' } };

    await handleRefundUpdated(client, refund as unknown as Stripe.Refund);

    expect(calls[0].variables.from).toEqual(['REQUESTED', 'PENDING']);
  });

  it('records a failed refund with its reason and tells a person', async () => {
    const { client, calls } = makeClient();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await handleRefundUpdated(client, { id: 're_9', status: 'failed', failure_reason: 'expired_or_canceled_card' } as Stripe.Refund);

    expect(calls[0].variables).toMatchObject({
      status: 'FAILED',
      from: ['REQUESTED', 'PENDING', 'SUCCEEDED'],
      failureMessage: 'expired_or_canceled_card',
    });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
