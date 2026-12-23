import { jest } from '@jest/globals';

const { default: retryRefund } = await import('../index.js');

const ORGANIZER_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = 42;
const ENROLLMENT_ID = 201;

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

/** A refund of 59 € that failed; `orderId` is the Order it was paid with. */
const failedRefund = (id, orderId, fields = {}) => ({
  id,
  status: 'FAILED',
  amount: 5900,
  refusedCount: 0,
  stripeRefundId: null,
  stripeCreditNoteId: null,
  updatedAt: '2026-12-01T10:00:00Z',
  courseId: COURSE_ID,
  courseEnrollmentId: ENROLLMENT_ID,
  Order: {
    id: orderId,
    stripeCheckoutSessionId: `cs_${orderId}`,
    Invoices: [{ id: orderId * 10, status: 'PAID', grossTotal: 5900, stripePaymentIntentId: `pi_${orderId}` }],
    Refunds: [],
  },
  ...fields,
});

/** A Hasura stand-in that keeps the refunds, applying the conditions of each write to them. */
function createClient(refunds, { instructor = true } = {}) {
  const request = jest.fn(async (document, variables) => {
    const row = refunds.find((r) => r.id === (variables.refundId ?? variables.id));
    const record = (fields) => {
      const hit = row?.status === 'REQUESTED';
      if (hit) Object.assign(row, fields);
      return { update_Refund: { affected_rows: hit ? 1 : 0 } };
    };
    switch (operationName(document)) {
      case 'GetRefundCourseInstructor':
        return { Course_by_pk: { id: COURSE_ID, CourseInstructors: instructor ? [{ courseId: COURSE_ID }] : [] } };
      case 'ClaimFailedRefunds': {
        const claimed = refunds.filter(
          (r) =>
            r.courseId === variables.courseId &&
            r.courseEnrollmentId === variables.enrollmentId &&
            !r.stripeCreditNoteId &&
            (r.status === 'FAILED' || (r.status === 'REQUESTED' && r.updatedAt < variables.stuckSince))
        );
        claimed.forEach((r) => Object.assign(r, { status: 'REQUESTED', updatedAt: new Date().toISOString() }));
        return { update_Refund: { returning: claimed.map(({ id }) => ({ id })) } };
      }
      case 'GetRecordedRefund':
        return { Refund_by_pk: row ? { ...row } : null };
      case 'RecordStripeRefund':
        return record({ status: variables.status, stripeRefundId: variables.stripeRefundId, failureMessage: variables.failureMessage ?? null });
      case 'RecordFailedRefund':
        return record({ status: 'FAILED', failureMessage: variables.failureMessage, refusedCount: (row?.refusedCount ?? 0) + (variables.refused ?? 0) });
      case 'MarkTicketInvoiceRefunded':
        return { update_Invoice: { affected_rows: 1 } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { request };
}

const refusal = (message) => Object.assign(new Error(message), { type: 'StripeInvalidRequestError' });

/**
 * A Stripe stand-in that keeps its refunds and, as Stripe does for a day, answers a repeated
 * idempotency key with what it answered the first time, refusals included.
 */
function createStripe({ made = [] } = {}) {
  const answers = new Map();
  const stripe = {
    made,
    refusal: null,
    status: 'succeeded',
    refunds: {
      list: jest.fn(async ({ payment_intent }) => ({ data: made.filter((r) => r.payment_intent === payment_intent) })),
      create: jest.fn(async (params, { idempotencyKey }) => {
        if (!answers.has(idempotencyKey)) {
          if (stripe.refusal) answers.set(idempotencyKey, { error: stripe.refusal });
          else {
            const refund = { id: `re_${made.length + 1}`, status: stripe.status, ...params };
            made.push(refund);
            answers.set(idempotencyKey, { refund });
          }
        }
        const { error, refund } = answers.get(idempotencyKey);
        if (error) throw error;
        return refund;
      }),
    },
  };
  return stripe;
}

const request = (role = 'instructor_access', input = {}) => ({
  body: {
    session_variables: { 'x-hasura-role': role, 'x-hasura-user-id': ORGANIZER_ID },
    input: { courseId: COURSE_ID, enrollmentId: ENROLLMENT_ID, ...input },
  },
});

beforeEach(() => jest.clearAllMocks());

describe('retryRefund (#2368)', () => {
  it('refunds the amount owed from the payment it was paid with', async () => {
    const refund = failedRefund(501, 1, { amount: 3000 });
    const stripe = createStripe();

    const result = await retryRefund(request(), logger, { client: createClient([refund]), stripe });

    expect(result).toEqual({ success: true, refundedCount: 1, refundTotal: 3000, failedRefundCount: 0, messageKey: null });
    expect(stripe.made).toEqual([expect.objectContaining({ payment_intent: 'pi_1', amount: 3000 })]);
    expect(refund).toMatchObject({ status: 'SUCCEEDED', stripeRefundId: 're_1' });
  });

  it('asks Stripe again after a refusal, instead of getting the old answer back', async () => {
    const refund = failedRefund(501, 1);
    const client = createClient([refund]);
    const stripe = createStripe();
    stripe.refusal = refusal('insufficient_funds');

    expect(await retryRefund(request(), logger, { client, stripe })).toMatchObject({ failedRefundCount: 1, messageKey: 'REFUND_FAILED' });
    expect(refund).toMatchObject({ status: 'FAILED', failureMessage: 'insufficient_funds' });

    stripe.refusal = null;
    expect(await retryRefund(request(), logger, { client, stripe })).toMatchObject({ refundedCount: 1, messageKey: null });
    expect(stripe.made).toHaveLength(1);
  });

  it('makes a refund anew that Stripe accepted and that failed later', async () => {
    const earlier = { id: 're_1', status: 'failed', payment_intent: 'pi_1', amount: 5900, metadata: { refundId: '501' } };
    const refund = failedRefund(501, 1, { stripeRefundId: 're_1' });

    await retryRefund(request(), logger, { client: createClient([refund]), stripe: createStripe({ made: [earlier] }) });

    expect(refund).toMatchObject({ status: 'SUCCEEDED', stripeRefundId: 're_2' });
  });

  it('keeps the reason when the new attempt fails at once', async () => {
    const refund = failedRefund(501, 1);
    const stripe = createStripe();
    stripe.status = 'failed';
    const create = stripe.refunds.create.getMockImplementation();
    stripe.refunds.create.mockImplementation(async (...args) => ({ ...(await create(...args)), failure_reason: 'declined' }));

    const result = await retryRefund(request(), logger, { client: createClient([refund]), stripe });

    expect(result).toMatchObject({ success: true, refundedCount: 0, failedRefundCount: 1 });
    expect(refund).toMatchObject({ status: 'FAILED', failureMessage: 'declined' });
  });

  it('pays once when two organizers try at the same moment, or one clicks again', async () => {
    const client = createClient([failedRefund(501, 1)]);
    const stripe = createStripe();

    const results = await Promise.all([1, 2].map(() => retryRefund(request(), logger, { client, stripe })));
    results.push(await retryRefund(request(), logger, { client, stripe }));

    expect(stripe.made).toHaveLength(1);
    expect(results.map((r) => r.messageKey)).toEqual([null, 'NOTHING_TO_RETRY', 'NOTHING_TO_RETRY']);
  });

  it('adopts the refund Stripe made although its answer never arrived', async () => {
    const paid = { id: 're_1', status: 'succeeded', payment_intent: 'pi_1', amount: 5900, metadata: { refundId: '501' } };
    const refund = failedRefund(501, 1, { failureMessage: 'timeout' });
    const stripe = createStripe({ made: [paid] });

    await retryRefund(request(), logger, { client: createClient([refund]), stripe });

    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(refund).toMatchObject({ status: 'SUCCEEDED', stripeRefundId: 're_1' });
  });

  it('refunds each failed refund from its own Order after the person applied again', async () => {
    const stripe = createStripe();
    const client = createClient([failedRefund(501, 1), failedRefund(502, 2, { amount: 1000 })]);

    const result = await retryRefund(request(), logger, { client, stripe });

    expect(result).toMatchObject({ refundedCount: 2, refundTotal: 6900 });
    expect(stripe.made.map((r) => [r.payment_intent, r.amount])).toEqual([['pi_1', 5900], ['pi_2', 1000]]);
  });

  it('takes up a refund that got stuck, but not one under way', async () => {
    const stuck = failedRefund(501, 1, { status: 'REQUESTED' });
    const underWay = failedRefund(502, 2, { status: 'REQUESTED', updatedAt: new Date().toISOString() });
    const stripe = createStripe();

    await retryRefund(request(), logger, { client: createClient([stuck, underWay]), stripe });

    expect(stripe.made.map((r) => r.payment_intent)).toEqual(['pi_1']);
  });

  it.each([
    ['settled by its credit note', { stripeRefundId: 're_1', stripeCreditNoteId: 'cn_1' }],
    ['paid back', { status: 'SUCCEEDED' }],
    ["another course's", { courseId: 43 }],
  ])('leaves a refund alone that is %s', async (_, fields) => {
    const stripe = createStripe();
    const result = await retryRefund(request(), logger, { client: createClient([failedRefund(501, 1, fields)]), stripe });
    expect(result).toMatchObject({ success: false, messageKey: 'NOTHING_TO_RETRY' });
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('is FAILED again, not lost, when it cannot be read', async () => {
    const refund = failedRefund(501, 1);
    const client = createClient([refund]);
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'GetRecordedRefund') throw new Error('timeout');
      return answer(document, variables);
    });
    expect(await retryRefund(request(), logger, { client, stripe: createStripe() })).toMatchObject({ failedRefundCount: 1 });
    expect(refund).toMatchObject({ status: 'FAILED', refusedCount: 0 });
  });

  it.each([
    ['a participant', 'user_access', {}, true, 'UNAUTHORIZED'],
    ["someone who isn't an instructor of the course", 'instructor_access', {}, false, 'UNAUTHORIZED'],
    ['a request without an enrollment', 'instructor_access', { enrollmentId: null }, true, 'INVALID_INPUT'],
  ])('refuses %s', async (_, role, input, instructor, messageKey) => {
    const stripe = createStripe();
    const client = createClient([failedRefund(501, 1)], { instructor });
    expect(await retryRefund(request(role, input), logger, { client, stripe })).toMatchObject({ success: false, messageKey });
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });
});
