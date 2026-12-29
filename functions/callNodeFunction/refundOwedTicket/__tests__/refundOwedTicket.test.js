import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';

const { default: refundOwedTicket } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

/** The refund of a declined application, 59 €, whose direct debit was just collected. */
const owedRefund = (fields = {}) => ({
  id: 501,
  status: 'REQUESTED',
  amount: 5900,
  courseEnrollmentId: 201,
  Order: {
    id: 1,
    stripeCheckoutSessionId: 'cs_1',
    Invoices: [{ id: 10, status: 'PAID', grossTotal: 5900, stripePaymentIntentId: 'pi_1' }],
    Refunds: [{ id: 501, amount: 5900, status: 'REQUESTED' }],
  },
  ...fields,
});

/** A Hasura stand-in that keeps the refund's status, so a repeated event sees what the first one left. */
function createClient(refund) {
  const state = { refund, invoiceRefunded: false };
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetRecordedRefund':
        return { Refund_by_pk: state.refund };
      case 'RecordStripeRefund':
        state.refund = { ...state.refund, status: variables.status, stripeRefundId: variables.stripeRefundId };
        return { update_Refund: { affected_rows: 1 } };
      case 'RecordFailedRefund':
        state.refund = { ...state.refund, status: 'FAILED', failureMessage: variables.failureMessage };
        return { update_Refund: { affected_rows: 1 } };
      case 'MarkTicketInvoiceRefunded':
        state.invoiceRefunded = true;
        return { update_Invoice: { affected_rows: 1 } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { client: { request }, state };
}

function createStripe({ made = [], createError = null } = {}) {
  return {
    refunds: {
      list: jest.fn(async () => ({ data: made })),
      create: jest.fn(async (params) => {
        if (createError) throw createError;
        const refund = { id: `re_${made.length + 1}`, status: 'pending', amount: params.amount, metadata: params.metadata };
        made.push(refund);
        return refund;
      }),
    },
  };
}

const event = (oldStatus = 'OWED', newStatus = 'REQUESTED', retry = 0) => ({
  body: { delivery_info: { current_retry: retry, max_retries: 12 }, event: { op: 'UPDATE', data: { old: { id: 501, status: oldStatus }, new: { id: 501, status: newStatus } } } },
});

/** How Stripe says no, as opposed to not answering. */
const refusal = (message) => Object.assign(new Error(message), { type: 'StripeInvalidRequestError' });

beforeEach(() => jest.clearAllMocks());

describe('refundOwedTicket', () => {
  it('refunds the owed amount from the payment of its own Order', async () => {
    const { client, state } = createClient(owedRefund());
    const stripe = createStripe();

    const result = await refundOwedTicket(event(), logger, { client, stripe });

    expect(result).toMatchObject({ success: true, messageKey: 'REFUND_MADE' });
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_1', amount: 5900, metadata: { refundId: '501', orderId: '1', enrollmentId: '201' } },
      { idempotencyKey: 'eduhub-refund-501-0-5900' }
    );
    expect(state).toMatchObject({ refund: { status: 'PENDING', stripeRefundId: 're_1' }, invoiceRefunded: true });
  });

  it('refunds once when the event is delivered again', async () => {
    const { client } = createClient(owedRefund());
    const stripe = createStripe();
    await refundOwedTicket(event(), logger, { client, stripe });
    const again = await refundOwedTicket(event(), logger, { client, stripe });
    expect(again.messageKey).toBe('NO_ACTION_NEEDED');
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
  });

  it('adopts the refund Stripe already made when recording it failed', async () => {
    const { client, state } = createClient(owedRefund());
    const stripe = createStripe({ made: [{ id: 're_earlier', status: 'succeeded', amount: 5900, metadata: { refundId: '501' } }] });
    await refundOwedTicket(event(), logger, { client, stripe });
    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(state.refund).toMatchObject({ status: 'SUCCEEDED', stripeRefundId: 're_earlier' });
  });

  it('refunds although the enrollment is gone', async () => {
    const { client, state } = createClient(owedRefund({ courseEnrollmentId: null }));
    const stripe = createStripe();
    await refundOwedTicket(event(), logger, { client, stripe });
    expect(stripe.refunds.create.mock.calls[0][0].metadata).toEqual({ refundId: '501', orderId: '1' });
    expect(state.refund.status).toBe('PENDING');
  });

  it('records a refund Stripe refuses as FAILED', async () => {
    const { client, state } = createClient(owedRefund());
    const result = await refundOwedTicket(event(), logger, { client, stripe: createStripe({ createError: refusal('charge_disputed') }) });
    expect(result).toMatchObject({ success: false, messageKey: 'REFUND_FAILED' });
    expect(result.retryable).toBeFalsy();
    expect(state).toMatchObject({ refund: { status: 'FAILED', failureMessage: 'charge_disputed' }, invoiceRefunded: false });
  });

  it('stays due while Stripe cannot be reached, and is made at the next delivery', async () => {
    const { client, state } = createClient(owedRefund());
    const down = createStripe({ createError: Object.assign(new Error('ECONNRESET'), { type: 'StripeConnectionError' }) });
    expect(await refundOwedTicket(event(), logger, { client, stripe: down })).toMatchObject({ success: false, retryable: true });
    expect(state.refund.status).toBe('REQUESTED');

    expect((await refundOwedTicket(event('OWED', 'REQUESTED', 1), logger, { client, stripe: createStripe() })).messageKey).toBe('REFUND_MADE');
  });

  it('is FAILED when Stripe cannot be reached at the last delivery either', async () => {
    const { client, state } = createClient(owedRefund());
    const down = createStripe({ createError: new Error('ECONNRESET') });
    await refundOwedTicket(event('OWED', 'REQUESTED', 12), logger, { client, stripe: down });
    expect(state.refund).toMatchObject({ status: 'FAILED', failureMessage: 'ECONNRESET' });
  });

  it('keeps a refund Stripe made but Hasura did not record, and records it at the next delivery', async () => {
    const { client, state } = createClient(owedRefund());
    const stripe = createStripe();
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'RecordStripeRefund') throw new Error('timeout');
      return answer(document, variables);
    });
    expect(await refundOwedTicket(event(), logger, { client, stripe })).toMatchObject({ retryable: true });
    expect(state.refund.status).toBe('REQUESTED');

    client.request.mockImplementation(answer);
    await refundOwedTicket(event('OWED', 'REQUESTED', 1), logger, { client, stripe });
    expect(stripe.refunds.create).toHaveBeenCalledTimes(1);
    expect(state.refund).toMatchObject({ status: 'PENDING', stripeRefundId: 're_1' });
  });

  it('asks Hasura to try again when nothing could be read or recorded', async () => {
    const unreadable = { request: jest.fn(async () => { throw new Error('timeout'); }) };
    expect(await refundOwedTicket(event(), logger, { client: unreadable, stripe: createStripe() })).toMatchObject({ success: false, retryable: true });

    const { client } = createClient(owedRefund());
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document).startsWith('Record')) throw new Error('timeout');
      return answer(document, variables);
    });
    expect(await refundOwedTicket(event(), logger, { client, stripe: createStripe() })).toMatchObject({ success: false, retryable: true });
  });

  it.each([
    ['a refund an organizer asked for', event('FAILED', 'REQUESTED')],
    ['a refund under way', event('REQUESTED', 'PENDING')],
  ])('does nothing for %s', async (_, ev) => {
    const { client } = createClient(owedRefund());
    const stripe = createStripe();
    expect((await refundOwedTicket(ev, logger, { client, stripe })).messageKey).toBe('NO_ACTION_NEEDED');
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });
});

// Whichever comes second, the decline or the money, settles the refund: with one rule.
it('settles owed refunds as the Stripe webhook does', () => {
  const mutationIn = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').match(/mutation SettleOwedRefunds[\s\S]*?`/)[0];
  expect(mutationIn('../../lib/ticketRefunds.js')).toBe(mutationIn('../../../../frontend-nx/apps/edu-hub/lib/stripeTicketOrder.ts'));
});
