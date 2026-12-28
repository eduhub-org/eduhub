import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

const request = jest.fn();
const createSession = jest.fn();

jest.unstable_mockModule('../../lib/hasura.js', () => ({ createHasuraClient: () => ({ request }) }));
jest.unstable_mockModule('stripe', () => ({
  default: jest.fn(() => ({ checkout: { sessions: { create: createSession } } })),
}));

const { default: createStripeCheckout } = await import('../index.js');

const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };

const checkout = (input = {}) =>
  createStripeCheckout(
    {
      body: {
        session_variables: { 'x-hasura-user-id': 'user-1' },
        input: { courseId: 42, enrollmentId: 7, ...input },
      },
    },
    logger
  );

describe('createStripeCheckout: where Stripe sends the user back to', () => {
  const savedKey = process.env.STRIPE_SECRET_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
    createSession.mockResolvedValue({ id: 'cs_test_1', url: 'https://checkout.stripe.com/cs_test_1' });
    request.mockImplementation(async (query) => {
      if (query.includes('GetCourseForCheckout')) {
        return { Course_by_pk: { id: 42, title: 'Course', basePrice: 5000, currency: 'eur' } };
      }
      if (query.includes('GetEnrollmentUser')) {
        return { CourseEnrollment_by_pk: { courseId: 42, userId: 'user-1', status: 'APPLIED', User: null } };
      }
      throw new Error(`Unexpected request: ${query}`);
    });
  });

  afterAll(() => {
    if (savedKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = savedKey;
  });

  it.each([
    ['en', '/en'],
    ['de', ''],
    [undefined, ''],
    [null, ''],
    ['EN', ''],
    ['//evil.example', ''],
  ])('comes back to the pages of language %s', async (locale, prefix) => {
    const result = await checkout({ locale });

    expect(result.success).toBe(true);
    const [config] = createSession.mock.calls[0];
    const courseUrl = `https://test.edu.opencampus.sh${prefix}/course/42`;
    expect(config.success_url).toBe(`${courseUrl}/payment-success?session_id={CHECKOUT_SESSION_ID}`);
    expect(config.cancel_url).toBe(`${courseUrl}/payment-cancelled`);
  });

  it('charges the base price and nothing else', async () => {
    await checkout();

    const [config] = createSession.mock.calls[0];
    expect(config.line_items).toHaveLength(1);
    expect(config.line_items[0]).toMatchObject({ quantity: 1, price_data: { currency: 'eur', unit_amount: 5000 } });
  });
});
