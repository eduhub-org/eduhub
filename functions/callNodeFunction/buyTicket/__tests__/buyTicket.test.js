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

const addon = (id, fields = {}) => tier(id, { kind: 'ADDON', name: `Add-on ${id}`, price: 1500, ...fields });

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
 * A Hasura stand-in that answers by operation name. `taken` is what the recount after creating
 * the Order sees per option id (every place taken, this Order's included; 1 when not given).
 */
function createClient({
  courseRow = course(),
  taken = {},
  upsertedRows = 1,
  openTicketCheckouts = 0,
  // The buyer's own open checkouts, and how many course places all open checkouts hold at the recount.
  ownCheckouts = [],
  recountedCheckouts = 1,
  usersByEmail = {},
  peopleEnrollments = [],
  recentOthers = 0,
  recentMailTo = [],
  // What another tab of the buyer did meanwhile.
  openedSince = null,
  superseded = [],
  endedMeanwhile = false,
} = {}) {
  let guestCount = 0;
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'CountRecentTicketOrderActivity':
        return {
          recentOthers: (Array.isArray(recentOthers) ? recentOthers : Array.from({ length: recentOthers }, (_, i) => `old${i}@example.org`)).map(
            (email) => ({ User: { email } })
          ),
          recentMail: recentMailTo.map((to) => ({ to })),
        };
      case 'FindGuestUsersByEmail': {
        const email = variables.email.replace(/\\(.)/g, '$1');
        return { User: usersByEmail[email] ?? [] };
      }
      case 'InsertTicketGuestUser':
        guestCount += 1;
        return { insert_User_one: { id: `guest-${guestCount}` } };
      case 'GetTicketPeopleEnrollments':
        return { CourseEnrollment: peopleEnrollments };
      case 'GetTicketPurchase':
        return {
          Course_by_pk: courseRow && { ...courseRow, openTicketCheckouts: { aggregate: { count: openTicketCheckouts } } },
          User_by_pk: { email: 'buyer@example.org', firstName: 'Bea', lastName: 'Buyer' },
          ownCheckouts,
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
      case 'CountTakenCoursePlaces':
        return { Course_by_pk: { ...courseRow, openTicketCheckouts: { aggregate: { count: recountedCheckouts } } } };
      case 'CountTakenTicketPlaces':
        return {
          TicketOption: variables.optionIds.map((id) => ({
            id,
            capacity: courseRow.Ticket.TicketOptions.find((o) => o.id === id).capacity,
            soldCount: 0,
            inCheckoutCount: taken[id] ?? 1,
          })),
        };
      case 'InsertTicketAddons':
        return { insert_CourseEnrollmentTicketAddon: { affected_rows: variables.addons.length } };
      case 'SetTicketOrderStatus':
        return { update_Order: { affected_rows: 1, returning: [{ stripeCheckoutSessionId: openedSince }] } };
      case 'ExpireSupersededTicketOrders':
        return { update_Order: { returning: superseded } };
      case 'SetTicketOrderSession':
        return { update_Order: { affected_rows: endedMeanwhile ? 0 : 1 } };
      case 'CompleteFreeTicketApplication':
        return { update_Order: { affected_rows: 1 } };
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
      create: jest.fn(async ({ percentage }) => ({ id: `txr_${percentage}` })),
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
    input: { courseId: COURSE_ID, tierId: 1, acceptTerms: true, acceptEarlyStart: true, ...input },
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

  it.each([
    ['en', '/en'],
    ['de', ''],
    ['//evil.example', ''],
  ])('comes back from Stripe to the pages of language %s', async (locale, prefix) => {
    const stripe = createStripe();

    await buy({ locale }, { stripe });

    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.success_url).toMatch(`https://edu.example.org${prefix}/course/${COURSE_ID}/payment-success?`);
    expect(config.cancel_url).toMatch(`https://edu.example.org${prefix}/course/${COURSE_ID}/payment-cancelled?`);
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

  it('releases its own Order when a concurrent checkout took the last place meanwhile', async () => {
    // Both saw one place left; the recount finds the other Order holding it as well.
    const client = createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { capacity: 3, soldCount: 2 })] },
      }),
      taken: { 1: 4 },
    });
    const stripe = createStripe();

    const result = await buy({}, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT' });
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
    expect(variablesOf(client, 'CountTakenTicketPlaces')[0]).toEqual({ optionIds: [1] });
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

describe("buyTicket: the last place of the course", () => {
  const lastPlace = { maxParticipants: 3, activeParticipantCount: 2 };

  it('sells it', async () => {
    const client = createClient({ courseRow: course(lastPlace) });

    expect(await buy({}, { client })).toMatchObject({ success: true });
    expect(operations(client).indexOf('CountTakenCoursePlaces')).toBeGreaterThan(operations(client).indexOf('UpsertTicketEnrollment'));
  });

  it('releases its own Order when a concurrent checkout took it, before Stripe is asked', async () => {
    const client = createClient({ courseRow: course(lastPlace), recountedCheckouts: 2 });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: false, messageKey: 'COURSE_FULL' });
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  const heldByBuyer = {
    ownCheckouts: [{ heldOptionIds: [1], CourseEnrollments_aggregate: { aggregate: { count: 1 } } }],
    openTicketCheckouts: 1,
  };
  const unpaid = { id: ENROLLMENT_ID, status: 'APPLIED', Order: { id: 3, status: 'OPEN', stripeCheckoutSessionId: 'cs_old' } };

  it('is not taken by the unpaid checkout of the buyer who tries again', async () => {
    const Ticket = { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { capacity: 1, inCheckoutCount: 1 })] };
    const client = createClient({ courseRow: course({ ...lastPlace, Ticket, CourseEnrollments: [unpaid] }), ...heldByBuyer });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: true });
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_old');
  });

  it('keeps the earlier checkout when there are too few places for more people', async () => {
    const client = createClient({ courseRow: course({ ...lastPlace, CourseEnrollments: [unpaid] }), ...heldByBuyer });
    const stripe = createStripe();
    const order = {
      buyerAttends: true,
      people: [{ tierId: '1' }, { tierId: '1', name: 'Ada Lovelace', email: 'ada@example.org' }],
    };

    expect(await buy({ order }, { client, stripe })).toMatchObject({ success: false, messageKey: 'COURSE_FULL' });
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled();
  });
});

describe('buyTicket: someone invited from the waitlist', () => {
  const invitedCourse = (fields = {}, enrollment = {}) =>
    course({
      maxParticipants: 3,
      activeParticipantCount: 3,
      applicationEnd: '2026-12-01',
      CourseEnrollments: [{ id: ENROLLMENT_ID, status: 'INVITED', invitationExpirationDate: '2026-12-20', Order: null, ...enrollment }],
      ...fields,
    });

  it('buys the Ticket for the place they hold, on a full course and after the deadline', async () => {
    const client = createClient({ courseRow: invitedCourse() });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: true });
    const [upsert] = variablesOf(client, 'UpsertTicketEnrollment');
    // Still invited, so an unpaid checkout costs them neither the place nor the invitation.
    expect(upsert.updateColumns).not.toContain('status');
    expect(upsert.replaceable).toMatchObject({ status: { _eq: 'INVITED' } });
    expect(stripe.checkout.sessions.create.mock.calls[0][0].line_items[0].price_data.unit_amount).toBe(4900);
  });

  it('is refused once the invitation has expired', async () => {
    const client = createClient({ courseRow: invitedCourse({}, { invitationExpirationDate: '2026-12-18' }) });

    expect(await buy({}, { client })).toMatchObject({ success: false, messageKey: 'INVITATION_EXPIRED' });
  });

  it('brings nobody else into a full course', async () => {
    const client = createClient({ courseRow: invitedCourse({ applicationEnd: '2027-01-31' }) });
    const order = {
      buyerAttends: true,
      people: [{ tierId: '1' }, { tierId: '1', name: 'Ada Lovelace', email: 'ada@example.org' }],
    };

    expect(await buy({ order }, { client })).toMatchObject({ success: false, messageKey: 'COURSE_FULL' });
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

describe('buyTicket: add-ons', () => {
  const withAddons = (...addons) =>
    course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1), tier(2, { price: 2900 }), ...addons] } });

  it('stores each add-on with its price and VAT at purchase and bills it with its own VAT', async () => {
    const client = createClient({ courseRow: withAddons(addon(10, { vat: '7' }), addon(11, { price: 800 })) });
    const stripe = createStripe();

    const result = await buy({ addonIds: [10, 11] }, { client, stripe });

    expect(result.success).toBe(true);
    expect(variablesOf(client, 'InsertTicketAddons')).toEqual([
      {
        addons: [
          { courseEnrollmentId: ENROLLMENT_ID, orderId: ORDER_ID, ticketOptionId: 10, priceAtPurchase: 1500, vatRateAtPurchase: 7 },
          { courseEnrollmentId: ENROLLMENT_ID, orderId: ORDER_ID, ticketOptionId: 11, priceAtPurchase: 800, vatRateAtPurchase: 19 },
        ],
      },
    ]);
    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.line_items.map((item) => [item.price_data.product_data.name, item.price_data.unit_amount, item.tax_rates])).toEqual([
      ['Design Thinking: Tier 1', 4900, ['txr_19']],
      ['Design Thinking: Add-on 10', 1500, ['txr_7']],
      ['Design Thinking: Add-on 11', 800, ['txr_19']],
    ]);
  });

  it('stores no add-ons when none were chosen', async () => {
    const client = createClient({ courseRow: withAddons(addon(10)) });

    await buy({}, { client });

    expect(operations(client)).not.toContain('InsertTicketAddons');
  });

  it('refuses an add-on that is not offered with the chosen tier', async () => {
    const client = createClient({ courseRow: withAddons(addon(10, { onlyWith: [2] })) });

    const result = await buy({ tierId: 1, addonIds: [10] }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'ADDON_NOT_AVAILABLE' });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('refuses add-ons that are not a list of ids', async () => {
    const client = createClient({ courseRow: withAddons(addon(10)) });

    const result = await buy({ addonIds: ['10'] }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'INVALID_INPUT' });
    expect(client.request).not.toHaveBeenCalled();
  });

  it('refuses an add-on whose places are all sold or held by open checkouts', async () => {
    const client = createClient({ courseRow: withAddons(addon(10, { capacity: 2, soldCount: 1, inCheckoutCount: 1 })) });

    const result = await buy({ addonIds: [10] }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT' });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('releases its own Order when a concurrent checkout took the last place of an add-on', async () => {
    // Both saw one dinner seat left; the recount, made after this Order's rows are written,
    // finds the other open Order holding it too.
    const client = createClient({
      courseRow: withAddons(addon(10, { capacity: 5, soldCount: 4 })),
      taken: { 10: 6 },
    });
    const stripe = createStripe();

    const result = await buy({ addonIds: [10] }, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT' });
    expect(variablesOf(client, 'CountTakenTicketPlaces')[0]).toEqual({ optionIds: [10] });
    expect(operations(client).indexOf('InsertTicketAddons')).toBeLessThan(operations(client).indexOf('CountTakenTicketPlaces'));
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([{ id: ORDER_ID, status: 'FAILED' }]);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('keeps the place when the recount finds every place within the capacity', async () => {
    const client = createClient({
      courseRow: withAddons(addon(10, { capacity: 5, soldCount: 4 })),
      taken: { 10: 5 },
    });

    const result = await buy({ addonIds: [10] }, { client });

    expect(result.success).toBe(true);
  });

  it('recounts only the options that have a capacity', async () => {
    const client = createClient({ courseRow: withAddons(addon(10), addon(11, { capacity: 9 })) });

    await buy({ addonIds: [10, 11] }, { client });

    expect(variablesOf(client, 'CountTakenTicketPlaces')).toEqual([{ optionIds: [11] }]);
  });

  it('recounts nothing when no chosen option has a capacity', async () => {
    const client = createClient({ courseRow: withAddons(addon(10)) });

    await buy({ addonIds: [10] }, { client });

    expect(operations(client)).not.toContain('CountTakenTicketPlaces');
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

describe('buyTicket: application with payment (#2361)', () => {
  const application = (fields = {}) => course({ registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', ...fields });
  const me = { tierId: '1', addonIds: [], answers: {}, name: '', email: '' };
  const bo = { tierId: '1', addonIds: [], answers: {}, name: 'Bo Berg', email: 'bo@example.org' };

  it('opens the checkout for the buyer, applied and not yet decided', async () => {
    const client = createClient({ courseRow: application() });

    const result = await buy({}, { client });

    expect(result).toMatchObject({ success: true, checkoutUrl: 'https://checkout.stripe.com/c/cs_test_1' });
    expect(variablesOf(client, 'UpsertTicketEnrollment')).toEqual([
      expect.objectContaining({ userId: BUYER_ID, orderId: ORDER_ID, ticketOptionId: 1 }),
    ]);
  });

  it.each([
    ['two people', { buyerAttends: true, people: [me, bo] }],
    ["a buyer who doesn't take part", { buyerAttends: false, people: [bo] }],
  ])('refuses %s', async (_label, order) => {
    const client = createClient({ courseRow: application() });
    const stripe = createStripe();

    const result = await buy({ order }, { client, stripe });

    expect(result).toMatchObject({ success: false, messageKey: 'SELECTION_ONLY_BUYER' });
    expect(operations(client)).not.toContain('InsertTicketGuestUser');
    expect(operations(client)).not.toContain('InsertTicketOrder');
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('completes a free tier without confirming the applicant', async () => {
    const client = createClient({
      courseRow: application({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { price: 0 })] } }),
    });

    const result = await buy({}, { client });

    expect(result.success).toBe(true);
    expect(operations(client)).toContain('CompleteFreeTicketApplication');
    expect(operations(client)).not.toContain('CompleteFreeTicketOrder');
  });

  it.each([
    ['course', { maxParticipants: 2, activeParticipantCount: 2 }],
    [
      'tier and add-on',
      {
        Ticket: {
          id: 5,
          maxPerOrder: 10,
          TicketOptions: [tier(1, { capacity: 1, soldCount: 1 }), addon(10, { capacity: 1, soldCount: 1 })],
        },
      },
    ],
  ])('takes an application when every place of the %s is taken', async (label, fields) => {
    const client = createClient({ courseRow: application(fields), taken: { 1: 2, 10: 2 } });

    const result = await buy(label === 'course' ? {} : { addonIds: [10] }, { client });

    expect(result.success).toBe(true);
    expect(operations(client)).not.toContain('SetTicketOrderStatus');
  });

  it('refuses an application after the deadline', async () => {
    const client = createClient({ courseRow: application({ applicationEnd: '2026-12-18' }) });

    expect(await buy({}, { client })).toMatchObject({ success: false, messageKey: 'REGISTRATION_CLOSED' });
  });

  it.each([
    ['applied and paid', { status: 'APPLIED', Order: { id: 3, status: 'COMPLETED', stripeCheckoutSessionId: 'cs_old' } }, 'ALREADY_APPLIED'],
    ['applied before the course asked for payment', { status: 'APPLIED', Order: null }, 'ALREADY_APPLIED'],
    ['was declined', { status: 'REJECTED', Order: { id: 3, status: 'COMPLETED', stripeCheckoutSessionId: 'cs_old' } }, 'APPLICATION_DECLINED'],
    ['was accepted', { status: 'CONFIRMED', Order: { id: 3, status: 'COMPLETED', stripeCheckoutSessionId: 'cs_old' } }, 'ALREADY_ENROLLED'],
  ])('refuses someone who %s', async (_label, enrollment, messageKey) => {
    const client = createClient({ courseRow: application({ CourseEnrollments: [{ id: 1, ...enrollment }] }) });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: false, messageKey });
    expect(operations(client)).not.toContain('InsertTicketOrder');
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('lets someone who left the checkout unpaid try again', async () => {
    const client = createClient({
      courseRow: application({
        CourseEnrollments: [{ id: 1, status: 'APPLIED', Order: { id: 3, status: 'EXPIRED', stripeCheckoutSessionId: 'cs_old' } }],
      }),
    });

    expect(await buy({}, { client })).toMatchObject({ success: true });
  });

  it('lets someone who withdrew apply and pay again, on a new Order (#2366)', async () => {
    const client = createClient({
      courseRow: application({
        CourseEnrollments: [{ id: 1, status: 'CANCELLED', Order: { id: 3, status: 'COMPLETED', stripeCheckoutSessionId: 'cs_old' } }],
      }),
    });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: true, checkoutUrl: 'https://checkout.stripe.com/c/cs_test_1' });
    expect(variablesOf(client, 'UpsertTicketEnrollment')[0]).toMatchObject({ orderId: ORDER_ID });
    // The first Order keeps its payment and refund.
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([]);
  });

  it('ends the other checkouts of an applicant who applies in two tabs', async () => {
    const client = createClient({
      courseRow: application(),
      superseded: [
        { id: 5, stripeCheckoutSessionId: 'cs_other_tab' },
        { id: 6, stripeCheckoutSessionId: null },
      ],
    });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: true });
    expect(variablesOf(client, 'ExpireSupersededTicketOrders')).toEqual([{ userId: BUYER_ID, courseId: COURSE_ID, orderId: ORDER_ID }]);
    expect(stripe.checkout.sessions.expire.mock.calls).toEqual([['cs_other_tab']]);
  });

  it('ends the earlier checkout that opened after it was read', async () => {
    const client = createClient({
      courseRow: application({
        CourseEnrollments: [{ id: 1, status: 'APPLIED', Order: { id: 3, status: 'OPEN', stripeCheckoutSessionId: null } }],
      }),
      openedSince: 'cs_just_opened',
    });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: true });
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_just_opened');
  });

  it('hands out no checkout for an Order another tab ended meanwhile', async () => {
    const client = createClient({ courseRow: application(), endedMeanwhile: true });
    const stripe = createStripe();

    expect(await buy({}, { client, stripe })).toMatchObject({ success: false, messageKey: 'CHECKOUT_CREATION_ERROR' });
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_test_1');
  });
});

describe('buyTicket: several Tickets in one Order', () => {
  const person = (fields = {}) => ({ tierId: '1', addonIds: [], answers: {}, name: '', email: '', ...fields });
  const orderOf = (people, buyerAttends = true) => ({ buyerAttends, people });

  it('creates a guest for a new email and an existing user for a known one, all in the Order', async () => {
    const client = createClient({
      usersByEmail: {
        'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'Known' }],
      },
    });
    const stripe = createStripe();

    const result = await buy(
      {
        tierId: undefined,
        order: orderOf([
          person(),
          person({ tierId: '2', name: 'Anna Maria Neu', email: ' Anna@Example.org ' }),
          person({ name: 'Ken Known', email: 'ken@example.org' }),
        ]),
      },
      { client, stripe }
    );

    expect(result).toMatchObject({ success: true, orderId: ORDER_ID });
    expect(variablesOf(client, 'InsertTicketGuestUser')).toEqual([
      { firstName: 'Anna Maria', lastName: 'Neu', email: 'anna@example.org' },
    ]);
    expect(variablesOf(client, 'UpsertTicketEnrollment')).toEqual([
      expect.objectContaining({ userId: BUYER_ID, orderId: ORDER_ID, ticketOptionId: 1, priceAtPurchase: 4900 }),
      expect.objectContaining({ userId: 'guest-1', orderId: ORDER_ID, ticketOptionId: 2, priceAtPurchase: 2900 }),
      expect.objectContaining({ userId: 'user-ken', orderId: ORDER_ID, ticketOptionId: 1, priceAtPurchase: 4900 }),
    ]);
    expect(variablesOf(client, 'InsertTicketOrder')).toEqual([expect.objectContaining({ userId: BUYER_ID })]);
    const [config] = stripe.checkout.sessions.create.mock.calls[0];
    expect(config.line_items.map((item) => item.price_data.unit_amount)).toEqual([4900, 2900, 4900]);
  });

  it('reuses an existing guest record for its email', async () => {
    const client = createClient({
      usersByEmail: { 'gus@example.org': [{ id: 'guest-gus', status: 'GUEST', firstName: 'Gus', lastName: 'Guest' }] },
    });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'Gus Guest', email: 'gus@example.org' })]) },
      { client }
    );

    expect(result.success).toBe(true);
    expect(operations(client)).not.toContain('InsertTicketGuestUser');
    expect(variablesOf(client, 'UpsertTicketEnrollment').map((v) => v.userId)).toEqual([BUYER_ID, 'guest-gus']);
  });

  it('lets the buyer pay without taking a place', async () => {
    const client = createClient({
      courseRow: course({ CourseEnrollments: [{ id: 1, status: 'CONFIRMED', Order: null }] }),
    });

    const result = await buy(
      { order: orderOf([person({ name: 'Kim Kind', email: 'kim@example.org' })], false) },
      { client }
    );

    expect(result.success).toBe(true);
    expect(variablesOf(client, 'UpsertTicketEnrollment').map((v) => v.userId)).toEqual(['guest-1']);
    expect(variablesOf(client, 'InsertTicketOrder')[0].userId).toBe(BUYER_ID);
  });

  it('refuses more Tickets than the course allows in one Order', async () => {
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 2, TicketOptions: [tier(1)] } }),
    });

    const result = await buy(
      {
        order: orderOf([
          person(),
          person({ name: 'A B', email: 'a@example.org' }),
          person({ name: 'C D', email: 'c@example.org' }),
        ]),
      },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'TOO_MANY_TICKETS' });
    expect(operations(client)).not.toContain('InsertTicketOrder');
    expect(operations(client)).not.toContain('InsertTicketGuestUser');
  });

  it('counts the places chosen earlier in the Order against the capacity', async () => {
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { capacity: 1 }), tier(2)] } }),
    });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'A B', email: 'a@example.org' })]) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'SOLD_OUT', personIndex: 1 });
  });

  it('refuses when the course has fewer places left than people in the Order', async () => {
    const client = createClient({ courseRow: course({ maxParticipants: 3, activeParticipantCount: 2 }) });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'A B', email: 'a@example.org' })]) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'COURSE_FULL' });
  });

  it.each([
    ['a missing name', person({ email: 'a@example.org' }), 'NAME_MISSING'],
    ['an invalid email', person({ name: 'A B', email: 'a@example' }), 'EMAIL_INVALID'],
  ])('refuses %s with the person it concerns', async (_label, other, messageKey) => {
    const client = createClient();

    const result = await buy({ order: orderOf([person(), other]) }, { client });

    expect(result).toMatchObject({ success: false, messageKey, personIndex: 1 });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it("refuses the buyer's own email for another person when the buyer takes part", async () => {
    const client = createClient({
      usersByEmail: { 'buyer@example.org': [{ id: BUYER_ID, status: 'ACTIVE', firstName: 'Bea', lastName: 'Buyer' }] },
    });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'Bea Buyer', email: 'buyer@example.org' })]) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'DUPLICATE_EMAIL', personIndex: 1 });
  });

  it('refuses a person who already has a place in the course', async () => {
    const client = createClient({
      usersByEmail: { 'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'K' }] },
      peopleEnrollments: [{ id: 5, userId: 'user-ken', status: 'CONFIRMED', Order: null }],
    });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'Ken K', email: 'ken@example.org' })]) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'ALREADY_ENROLLED', personIndex: 1 });
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('creates no guest when another person of the Order is refused', async () => {
    const client = createClient({
      usersByEmail: { 'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'K' }] },
      peopleEnrollments: [{ id: 5, userId: 'user-ken', status: 'CONFIRMED', Order: null }],
    });

    const result = await buy(
      {
        order: orderOf([
          person(),
          person({ name: 'Nina Neu', email: 'nina@example.org' }),
          person({ name: 'Ken K', email: 'ken@example.org' }),
        ]),
      },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'ALREADY_ENROLLED', personIndex: 2 });
    expect(operations(client)).not.toContain('InsertTicketGuestUser');
  });

  it("refuses a person held by someone else's open checkout", async () => {
    const client = createClient({
      usersByEmail: { 'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'K' }] },
      peopleEnrollments: [
        {
          id: 5,
          userId: 'user-ken',
          status: 'APPLIED',
          Order: { id: 4, status: 'OPEN', userId: 'someone-else', expiresAt: '2026-12-19T11:00:00Z', stripeCheckoutSessionId: 'cs_4' },
        },
      ],
    });

    const result = await buy(
      { order: orderOf([person(), person({ name: 'Ken K', email: 'ken@example.org' })]) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'ALREADY_ENROLLED', personIndex: 1 });
  });

  it("ends the buyer's own earlier checkout that holds another person", async () => {
    const client = createClient({
      usersByEmail: { 'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'K' }] },
      peopleEnrollments: [
        {
          id: 5,
          userId: 'user-ken',
          status: 'APPLIED',
          Order: { id: 4, status: 'OPEN', userId: BUYER_ID, expiresAt: '2026-12-19T11:00:00Z', stripeCheckoutSessionId: 'cs_4' },
        },
      ],
    });
    const stripe = createStripe();

    const result = await buy(
      { order: orderOf([person({ name: 'Ken K', email: 'ken@example.org' })], false) },
      { client, stripe }
    );

    expect(result.success).toBe(true);
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_4');
    expect(variablesOf(client, 'SetTicketOrderStatus')).toContainEqual({ id: 4, status: 'EXPIRED' });
  });

  it("takes over a person whose earlier checkout by someone else has run out, without touching it", async () => {
    const client = createClient({
      usersByEmail: { 'ken@example.org': [{ id: 'user-ken', status: 'ACTIVE', firstName: 'Ken', lastName: 'K' }] },
      peopleEnrollments: [
        {
          id: 5,
          userId: 'user-ken',
          status: 'APPLIED',
          Order: { id: 4, status: 'OPEN', userId: 'someone-else', expiresAt: '2026-12-19T09:00:00Z', stripeCheckoutSessionId: 'cs_4' },
        },
      ],
    });
    const stripe = createStripe();

    const result = await buy(
      { order: orderOf([person(), person({ name: 'Ken K', email: 'ken@example.org' })]) },
      { client, stripe }
    );

    expect(result.success).toBe(true);
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(variablesOf(client, 'SetTicketOrderStatus')).toEqual([]);
  });

  it('checks the place of a buyer who names themself instead of taking part', async () => {
    const client = createClient({
      courseRow: course({ CourseEnrollments: [{ id: 1, status: 'CONFIRMED', Order: null }] }),
      usersByEmail: { 'buyer@example.org': [{ id: BUYER_ID, status: 'ACTIVE', firstName: 'Bea', lastName: 'Buyer' }] },
    });

    const result = await buy(
      { order: orderOf([person({ name: 'Bea Buyer', email: 'buyer@example.org' })], false) },
      { client }
    );

    expect(result).toMatchObject({ success: false, messageKey: 'ALREADY_ENROLLED', personIndex: 0 });
  });

  it("stores each person's own add-ons and answers with their enrollment", async () => {
    const question = { id: 20, label: 'Shirt size', type: 'SHORT', choices: [], required: false, onlyWith: [], sortOrder: 1 };
    const client = createClient({
      courseRow: course({
        Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1), addon(10, { vat: '7' })], TicketQuestions: [question] },
      }),
    });

    const result = await buy(
      {
        order: orderOf([
          person({ answers: { 20: 'M' } }),
          person({ name: 'Kim Kind', email: 'kim@example.org', addonIds: ['10'], answers: { 20: 'S' } }),
        ]),
      },
      { client }
    );

    expect(result.success).toBe(true);
    expect(variablesOf(client, 'UpsertTicketEnrollment').map((v) => [v.userId, v.ticketAnswers])).toEqual([
      [BUYER_ID, { 20: 'M' }],
      ['guest-1', { 20: 'S' }],
    ]);
    expect(variablesOf(client, 'InsertTicketAddons')).toEqual([
      {
        addons: [
          { courseEnrollmentId: ENROLLMENT_ID, orderId: ORDER_ID, ticketOptionId: 10, priceAtPurchase: 1500, vatRateAtPurchase: 7 },
        ],
      },
    ]);
  });

  it('refuses an Order that is not one', async () => {
    const client = createClient();

    const result = await buy({ tierId: undefined, order: { people: 'everyone' } }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'INVALID_INPUT' });
    expect(client.request).not.toHaveBeenCalled();
  });
});

// The guest forms are throttled (GUEST_THROTTLE); an Order must not be the way around that: any
// account could otherwise make EduHub mail, or register as guests, people of its choosing.
describe('buyTicket: throttling the people put into Orders', () => {
  const person = (fields = {}) => ({ tierId: '1', addonIds: [], answers: {}, name: '', email: '', ...fields });
  const others = (count) =>
    Array.from({ length: count }, (_, i) => person({ name: `Person ${i}`, email: `p${i}@example.org` }));
  const orderOf = (people, buyerAttends = true) => ({ buyerAttends, people });

  beforeEach(() => logger.warn.mockClear());

  it('counts the other people this account put into Orders, and the mail to each address, in the last hour', async () => {
    const client = createClient();

    const result = await buy({ order: orderOf([person(), ...others(2)]) }, { client });

    expect(result.success).toBe(true);
    const [variables] = variablesOf(client, 'CountRecentTicketOrderActivity');
    expect(variables.buyerId).toBe(BUYER_ID);
    expect(new Date(variables.since)).toEqual(new Date(NOW.getTime() - 60 * 60 * 1000));
    expect(variables.mailWhere).toEqual({
      created_at: { _gt: variables.since },
      _or: [{ to: { _ilike: 'p0@example.org' } }, { to: { _ilike: 'p1@example.org' } }],
    });
  });

  it.each([
    ['a free tier', 0],
    ['a paid tier', 4900],
  ])('refuses an account that put too many people into Orders lately, on %s', async (_label, price) => {
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 10, TicketOptions: [tier(1, { price })] } }),
      recentOthers: 28,
    });

    const result = await buy({ order: orderOf([person(), ...others(3)]) }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'TOO_MANY_PEOPLE_RECENTLY' });
    expect(operations(client)).not.toContain('FindGuestUsersByEmail');
    expect(operations(client)).not.toContain('InsertTicketOrder');
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Ticket Order throttled'));
  });

  it('counts the same people once when the buyer tries again', async () => {
    // A cancelled checkout of the same 29 people: trying again is not 58 people.
    const same = others(29);
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 30, TicketOptions: [tier(1)] } }),
      recentOthers: same.map((p) => p.email.toUpperCase()),
    });

    const result = await buy({ order: orderOf([person(), ...same]) }, { client });

    expect(result.success).toBe(true);
  });

  it('lets one full Order through even when the course allows more per Order than the hourly limit', async () => {
    const client = createClient({
      courseRow: course({ Ticket: { id: 5, maxPerOrder: 40, TicketOptions: [tier(1)] } }),
    });

    const result = await buy({ order: orderOf([person(), ...others(39)]) }, { client });

    expect(result.success).toBe(true);
  });

  it('refuses an address that has had a lot of mail from EduHub lately, whoever sent it', async () => {
    const client = createClient({ recentMailTo: Array(5).fill('P1@Example.org') });

    const result = await buy({ order: orderOf([person(), ...others(2)]) }, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'TOO_MANY_PEOPLE_RECENTLY' });
    // Which address, or which limit, is not said: that would tell how much mail it got.
    expect(result.personIndex).toBeUndefined();
    expect(operations(client)).not.toContain('InsertTicketOrder');
  });

  it('counts nothing for an Order of the buyer alone', async () => {
    const client = createClient();

    await buy({}, { client });

    expect(operations(client)).not.toContain('CountRecentTicketOrderActivity');
  });
});

describe('buyTicket: the right of withdrawal (#2358)', () => {
  const event = (rightOfWithdrawal, options = [tier(1)]) =>
    course({
      Program: { ...course().Program, type: 'EVENTS' },
      Ticket: { id: 5, maxPerOrder: 10, rightOfWithdrawal, TicketOptions: options },
    });
  const storedOrder = async (courseRow, input) => {
    const client = createClient({ courseRow });
    const result = await buy(input, { client });
    return { result, order: variablesOf(client, 'InsertTicketOrder')[0] };
  };

  it('records that the right applies and when an early start was asked for', async () => {
    const { order } = await storedOrder(course(), {});
    expect(order).toMatchObject({ rightOfWithdrawal: true, earlyStartAcceptedAt: NOW.toISOString() });
  });

  it('refuses without the early start when the course may begin within the period', async () => {
    const { result, order } = await storedOrder(course(), { acceptEarlyStart: undefined });
    expect(result).toMatchObject({ success: false, messageKey: 'EARLY_START_NOT_ACCEPTED' });
    expect(order).toBeUndefined();
  });

  it('does not need or record it when the course begins later', async () => {
    const start = new Date(NOW.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString();
    const later = course({ Sessions: [{ startDateTime: start, endDateTime: start }] });
    const { result, order } = await storedOrder(later, { acceptEarlyStart: undefined });
    expect(result.success).toBe(true);
    expect(order).toMatchObject({ rightOfWithdrawal: true, earlyStartAcceptedAt: null });
  });

  it('records an event that is exempt, without asking for anything', async () => {
    const { result, order } = await storedOrder(event(false), { acceptEarlyStart: undefined });
    expect(result.success).toBe(true);
    expect(order).toMatchObject({ rightOfWithdrawal: false, earlyStartAcceptedAt: null });
  });

  it('does not sell a paid event whose organizers have not chosen', async () => {
    const { result } = await storedOrder(event(null), {});
    expect(result).toMatchObject({ success: false, messageKey: 'TICKET_NOT_READY' });
  });

  it('knows no right of withdrawal for a free Order', async () => {
    const { result, order } = await storedOrder(event(null, [tier(1, { price: 0 })]), { acceptEarlyStart: undefined });
    expect(result.success).toBe(true);
    expect(order).toMatchObject({ rightOfWithdrawal: false, earlyStartAcceptedAt: null });
  });
});
