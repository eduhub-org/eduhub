import { jest } from '@jest/globals';

process.env.FRONTEND_URL = 'https://edu.example.org';
process.env.STRIPE_SECRET_KEY = 'sk_test_fake';

const { default: buyTicket } = await import('../index.js');

const BUYER_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = 42;
const ORDER_ID = 7;
const ENROLLMENT_ID = 99;
const NOW = new Date('2026-12-19T10:00:00Z');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

function operationName(document) {
  const source = typeof document === 'string' ? document : document?.loc?.source?.body ?? '';
  return source.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
}

const tier = (id, fields = {}) => ({
  id,
  kind: 'TIER',
  name: `Tier ${id}`,
  description: '',
  price: 4900,
  capacity: null,
  vat: 'org',
  hidden: false,
  freeConfirmed: false,
  onlyWith: [],
  sortOrder: id,
  soldCount: 0,
  inCheckoutCount: 0,
  stripePriceId: null,
  ...fields,
});

const course = (fields = {}) => ({
  id: COURSE_ID,
  title: 'Design Thinking',
  published: true,
  registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT',
  externalRegistrationLink: null,
  applicationEnd: '2027-01-31',
  maxParticipants: null,
  activeParticipantCount: 0,
  waitlistCount: 0,
  Program: {
    type: 'COURSES',
    published: true,
    lectureStart: '2027-02-01',
    lectureEnd: '2027-03-31',
    allowedReturnOrigins: ['https://partner.example.com'],
    Organization: {
      id: 3,
      name: 'opencampus',
      defaultVatRate: 19,
      defaultTaxExemptionNote: null,
      invoiceFooterText: null,
    },
  },
  Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1), tier(2, { price: 2900 })] },
  CourseEnrollments: [],
  ...fields,
});

/**
 * A Hasura stand-in that answers by operation name. `takenAfterInsert` is what the recount after
 * creating the Order sees (places taken up to and including this Order).
 */
function createClient({ courseRow = course(), takenAfterInsert = 1, upsertedRows = 1, openTicketCheckouts = 0 } = {}) {
  const request = jest.fn(async (document) => {
    switch (operationName(document)) {
      case 'GetTicketPurchase':
        return {
          Course_by_pk: courseRow && { ...courseRow, openTicketCheckouts: { aggregate: { count: openTicketCheckouts } } },
          User_by_pk: { email: 'buyer@example.org', firstName: 'Bea', lastName: 'Buyer' },
        };
      case 'InsertTicketOrder':
        return { insert_Order_one: { id: ORDER_ID } };
      case 'UpsertTicketEnrollment':
        return {
          insert_CourseEnrollment: {
            affected_rows: upsertedRows,
            returning: upsertedRows ? [{ id: ENROLLMENT_ID }] : [],
          },
        };
      case 'CountTakenTicketPlaces':
        return { CourseEnrollment_aggregate: { aggregate: { count: takenAfterInsert } } };
      case 'SetTicketOrderStatus':
        return { update_Order_by_pk: { id: ORDER_ID } };
      case 'SetTicketOrderSession':
        return { update_Order_by_pk: { id: ORDER_ID } };
      case 'CompleteFreeTicketOrder':
        return { update_Order_by_pk: { id: ORDER_ID }, update_CourseEnrollment: { affected_rows: 1 } };
      default:
        throw new Error('Unexpected operation: ' + operationName(document));
    }
  });
  return { request };
}

function createStripe({ prices = {}, failCreate = false, earlierSessionStatus = 'open' } = {}) {
  return {
    checkout: {
      sessions: {
        create: jest.fn(async () => {
          if (failCreate) throw new Error('Stripe is down');
          return { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/cs_test_1' };
        }),
        expire: jest.fn(async () => ({})),
        retrieve: jest.fn(async (id) => ({ id, status: earlierSessionStatus })),
      },
    },
    prices: {
      retrieve: jest.fn(async (id) => {
        if (!prices[id]) throw Object.assign(new Error('No such price'), { code: 'resource_missing' });
        return prices[id];
      }),
    },
    taxRates: {
      list: jest.fn(async () => ({ data: [{ id: 'txr_19', percentage: 19, inclusive: true, country: 'DE' }] })),
      create: jest.fn(),
    },
    customers: {
      list: jest.fn(async () => ({ data: [{ id: 'cus_1', preferred_locales: ['de'] }] })),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
}

const request = (input = {}) => ({
  body: {
    input: { courseId: COURSE_ID, tierId: 1, acceptTerms: true, ...input },
    session_variables: { 'x-hasura-user-id': BUYER_ID, 'x-hasura-role': 'user' },
  },
});

const buy = (input, { client = createClient(), stripe = createStripe() } = {}) =>
  buyTicket(request(input), logger, { client, stripe, now: () => NOW });

const operations = (client) => client.request.mock.calls.map(([document]) => operationName(document));
const variablesOf = (client, name) =>
  client.request.mock.calls.filter(([document]) => operationName(document) === name).map(([, variables]) => variables);

describe('buyTicket: one Ticket', () => {
  it('creates the Order and the enrollment and returns the checkout of the chosen tier', async () => {
    const client = createClient();
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result).toEqual({ success: true, checkoutUrl: 'https://checkout.stripe.com/c/cs_test_1', orderId: ORDER_ID });
    const [order] = variablesOf(client, 'InsertTicketOrder');
    expect(order).toMatchObject({ userId: BUYER_ID, courseId: COURSE_ID, returnUrl: null });
    const [enrollment] = variablesOf(client, 'UpsertTicketEnrollment');
    expect(enrollment).toMatchObject({
      userId: BUYER_ID,
      courseId: COURSE_ID,
      orderId: ORDER_ID,
      ticketOptionId: 1,
      priceAtPurchase: 4900,
      vatRateAtPurchase: 19,
    });
    expect(new Date(enrollment.termsAcceptedAt)).toEqual(NOW);
    expect(variablesOf(client, 'SetTicketOrderSession')).toEqual([{ id: ORDER_ID, sessionId: 'cs_test_1' }]);
  });

  it('sends the line items of the rules module to Stripe, gross with the VAT rate of the tier', async () => {
    const stripe = createStripe();

    await buy({ tierId: 2 }, { stripe });

    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.line_items).toEqual([
      {
        price_data: { currency: 'eur', product_data: { name: 'Design Thinking: Tier 2' }, unit_amount: 2900 },
        quantity: 1,
        tax_rates: ['txr_19'],
      },
    ]);
    expect(config.metadata).toMatchObject({ orderId: String(ORDER_ID), courseId: String(COURSE_ID) });
    expect(config.metadata.enrollmentId).toBeUndefined();
    expect(config.customer).toBe('cus_1');
    expect(config.payment_method_types).toEqual(['card', 'sepa_debit']);
    expect(config.success_url).toBe(
      `https://edu.example.org/course/${COURSE_ID}/payment-success?session_id={CHECKOUT_SESSION_ID}&order=${ORDER_ID}`
    );
    expect(config.cancel_url).toBe(`https://edu.example.org/course/${COURSE_ID}/payment-cancelled?order=${ORDER_ID}`);
    expect(config.expires_at).toBeGreaterThanOrEqual(Math.floor(NOW.getTime() / 1000) + 30 * 60);
  });

  it("uses the tier's Stripe price when it still matches the price", async () => {
    const client = createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { stripePriceId: 'price_1' })] },
      }),
    });
    const stripe = createStripe({
      prices: { price_1: { id: 'price_1', active: true, type: 'one_time', currency: 'eur', unit_amount: 4900 } },
    });

    await buy({}, { client, stripe });

    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.line_items).toEqual([{ price: 'price_1', quantity: 1, tax_rates: ['txr_19'] }]);
  });

  it('charges the stored price, not a Stripe price that went stale', async () => {
    const client = createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { stripePriceId: 'price_old' })] },
      }),
    });
    const stripe = createStripe({
      prices: { price_old: { id: 'price_old', active: true, type: 'one_time', currency: 'eur', unit_amount: 3900 } },
    });

    await buy({}, { client, stripe });

    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.line_items[0].price_data.unit_amount).toBe(4900);
  });

  it('confirms a free tier at once, without Stripe', async () => {
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { price: 0 })] } }),
    });
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result).toEqual({
      success: true,
      checkoutUrl: `https://edu.example.org/course/${COURSE_ID}/payment-success?order=${ORDER_ID}`,
      orderId: ORDER_ID,
    });
    expect(operations(client)).toContain('CompleteFreeTicketOrder');
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe('buyTicket: what the server refuses', () => {
  const refusals = [
    ['an unpublished course', { courseRow: course({ published: false }) }, {}, 'NOT_ON_SALE'],
    ['a course without a Ticket', { courseRow: course({ Ticket: null }) }, {}, 'NOT_ON_SALE'],
    [
      'a course with selection',
      { courseRow: course({ registrationType: 'APPROVAL_WITH_INPUT' }) },
      {},
      'NOT_ON_SALE',
    ],
    [
      'a Ticket that would not pass the publish checks',
      { courseRow: course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { name: ' ' })] } }) },
      {},
      'TICKET_NOT_READY',
    ],
    ['a closed registration', { courseRow: course({ applicationEnd: '2026-12-18' }) }, {}, 'REGISTRATION_CLOSED'],
    ['a full course', { courseRow: course({ maxParticipants: 2, activeParticipantCount: 2 }) }, {}, 'COURSE_FULL'],
    [
      'a course whose last places are held by open Ticket checkouts',
      { courseRow: course({ maxParticipants: 3, activeParticipantCount: 2 }), openTicketCheckouts: 1 },
      {},
      'COURSE_FULL',
    ],
    ['terms not accepted', {}, { acceptTerms: false }, 'TERMS_NOT_ACCEPTED'],
    ['a hidden tier', { courseRow: course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1), tier(2, { hidden: true })] } }) }, { tierId: 2 }, 'TIER_MISSING'],
    [
      'someone already in the course',
      { courseRow: course({ CourseEnrollments: [{ id: 1, status: 'CONFIRMED', Order: null }] }) },
      {},
      'ALREADY_ENROLLED',
    ],
  ];

  it.each(refusals)('refuses %s', async (_label, clientOptions, input, messageKey) => {
    const client = createClient(clientOptions);
    const stripe = createStripe();

    const result = await buy(input, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey });
    expect(operations(client)).not.toContain('InsertTicketOrder');
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('refuses a caller without a session', async () => {
    const client = createClient();
    const result = await buyTicket({ body: { input: { courseId: COURSE_ID, tierId: 1, acceptTerms: true } } }, logger, {
      client,
      stripe: createStripe(),
    });
    expect(result).toMatchObject({ success: false, messageKey: 'UNAUTHORIZED' });
    expect(client.request).not.toHaveBeenCalled();
  });
});

describe('buyTicket: capacity', () => {
  it('refuses a tier whose places are all sold or held by open checkouts', async () => {
    const client = createClient({
      courseRow: course({
        Ticket: {
          id: 5,
          maxPerOrder: 10,
          TicketOptions: [tier(1, { capacity: 3, soldCount: 1, inCheckoutCount: 2 })],
        },
      }),
    });

    const result = await buy({}, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT' });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('gives the last place to the earlier of two concurrent checkouts and releases its own Order', async () => {
    // Both saw one place left; the recount finds the other, earlier Order holding it as well.
    const client = createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { capacity: 3, soldCount: 2 })] },
      }),
      takenAfterInsert: 4,
    });
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT' });
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
    expect(variablesOf(client, 'CountTakenTicketPlaces')[0]).toMatchObject({ optionId: 1, orderId: ORDER_ID });
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe('buyTicket: trying again', () => {
  it('reuses a cancelled enrollment', async () => {
    const client = createClient({
      courseRow: course({ CourseEnrollments: [{ id: ENROLLMENT_ID, status: 'CANCELLED', Order: null }] }),
    });

    const result = await buy({}, { client });

    expect(result.success).toBe(true);
    expect(variablesOf(client, 'UpsertTicketEnrollment')[0]).toMatchObject({ orderId: ORDER_ID });
  });

  it('ends the checkout of an earlier, still open Order before opening a new one', async () => {
    const client = createClient({
      courseRow: course({
        CourseEnrollments: [
          { id: ENROLLMENT_ID, status: 'APPLIED', Order: { id: 3, status: 'OPEN', stripeCheckoutSessionId: 'cs_old' } },
        ],
      }),
    });
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result.success).toBe(true);
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_old');
    expect(variablesOf(client, 'SetTicketOrderStatus')).toContainEqual({ id: 3, status: 'EXPIRED' });
  });

  it('opens a new checkout when the earlier one already expired at Stripe', async () => {
    const client = createClient({
      courseRow: course({
        CourseEnrollments: [
          { id: ENROLLMENT_ID, status: 'APPLIED', Order: { id: 3, status: 'OPEN', stripeCheckoutSessionId: 'cs_old' } },
        ],
      }),
    });
    const stripe = createStripe({ earlierSessionStatus: 'expired' });

    const result = await buy({}, { client, stripe });

    expect(result.success).toBe(true);
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(variablesOf(client, 'SetTicketOrderStatus')).toContainEqual({ id: 3, status: 'EXPIRED' });
  });

  it('refuses when the earlier Order was paid after all', async () => {
    const client = createClient({
      courseRow: course({
        CourseEnrollments: [
          { id: ENROLLMENT_ID, status: 'APPLIED', Order: { id: 3, status: 'OPEN', stripeCheckoutSessionId: 'cs_old' } },
        ],
      }),
    });
    const stripe = createStripe({ earlierSessionStatus: 'complete' });

    const result = await buy({}, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'ALREADY_ENROLLED' });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('releases the Order at once when storing the enrollment fails', async () => {
    const client = createClient();
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'UpsertTicketEnrollment') throw new Error('constraint violation');
      return answer(document, variables);
    });

    const result = await buy({}, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'CHECKOUT_CREATION_ERROR' });
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
  });

  it('ends a checkout whose session could not be stored, so it cannot be paid for a released place', async () => {
    const client = createClient();
    const answer = client.request.getMockImplementation();
    client.request.mockImplementation(async (document, variables) => {
      if (operationName(document) === 'SetTicketOrderSession') throw new Error('Hasura unavailable');
      return answer(document, variables);
    });
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'CHECKOUT_CREATION_ERROR' });
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_test_1');
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
  });

  it('marks the Order failed when Stripe cannot open the checkout', async () => {
    const client = createClient();

    const result = await buy({}, { client, stripe: createStripe({ failCreate: true }) });

    expect(result).toMatchObject({ success: false, messageKey: 'CHECKOUT_CREATION_ERROR' });
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
  });
});

describe('buyTicket: return address', () => {
  it("keeps a return address on the Program's list", async () => {
    const client = createClient();

    await buy({ returnUrl: 'https://partner.example.com/events/42' }, { client });

    expect(variablesOf(client, 'InsertTicketOrder')[0].returnUrl).toBe('https://partner.example.com/events/42');
  });

  it.each([
    'https://evil.example.net/phish',
    'https://partner.example.com.evil.net/',
    'javascript:alert(1)',
    'not a url',
  ])('ignores %s', async (returnUrl) => {
    const client = createClient();

    const result = await buy({ returnUrl }, { client });

    expect(result.success).toBe(true);
    expect(variablesOf(client, 'InsertTicketOrder')[0].returnUrl).toBeNull();
  });
});

describe('buyTicket: Ticket Questions', () => {
  const question = (id, fields = {}) => ({
    id,
    label: `Question ${id}`,
    type: 'SHORT',
    choices: [],
    required: false,
    onlyWith: [],
    sortOrder: id,
    ...fields,
  });
  const withQuestions = (...TicketQuestions) =>
    createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1), tier(2, { price: 2900 })], TicketQuestions },
      }),
    });

  it('stores the answers with the enrollment, without answers to questions not asked', async () => {
    const client = withQuestions(
      question(10, { required: true }),
      question(11, { type: 'MULTI', choices: ['Veggie', 'Vegan', 'Meat'] }),
      question(12, { onlyWith: [2] })
    );

    const result = await buy(
      { answers: { 10: 'Kiel', 11: ['Vegan'], 12: 'only for tier 2', 99: 'unknown question' } },
      { client }
    );

    expect(result).toMatchObject({ success: true });
    const [enrollment] = variablesOf(client, 'UpsertTicketEnrollment');
    expect(enrollment.ticketAnswers).toEqual({ 10: 'Kiel', 11: ['Vegan'] });
  });

  it('stores no answers when the Ticket asks nothing', async () => {
    const client = createClient();

    await buy({}, { client });

    const [enrollment] = variablesOf(client, 'UpsertTicketEnrollment');
    expect(enrollment.ticketAnswers).toEqual({});
  });

  it.each([
    ['a missing required answer', [question(10, { required: true })], {}, 'ANSWER_MISSING'],
    ['a blank required answer', [question(10, { required: true })], { 10: '  ' }, 'ANSWER_MISSING'],
    ['an unticked required checkbox', [question(10, { type: 'CHECKBOX', required: true })], { 10: false }, 'ANSWER_MISSING'],
    ['a choice that is not offered', [question(10, { type: 'SINGLE', choices: ['A', 'B'] })], { 10: 'C' }, 'INVALID_ANSWER'],
    ['a required answer missing for the chosen tier', [question(10, { required: true, onlyWith: [1] })], {}, 'ANSWER_MISSING'],
  ])('refuses %s', async (_label, questions, answers, messageKey) => {
    const client = withQuestions(...questions);

    const result = await buy({ answers }, { client });

    expect(result).toMatchObject({ success: false, messageKey });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('asks nothing a question limited to another tier would ask', async () => {
    const client = withQuestions(question(10, { required: true, onlyWith: [2] }));

    const result = await buy({ answers: {} }, { client });

    expect(result).toMatchObject({ success: true });
  });

  it('refuses answers that are not an object', async () => {
    const client = createClient();

    const result = await buy({ answers: ['Kiel'] }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'INVALID_INPUT' });
    expect(client.request).not.toHaveBeenCalled();
  });
});
