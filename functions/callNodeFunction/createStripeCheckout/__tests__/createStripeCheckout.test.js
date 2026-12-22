import { jest } from '@jest/globals';

process.env.FRONTEND_URL = 'https://edu.example.org';
process.env.STRIPE_SECRET_KEY = 'sk_test_fake';

const { default: createStripeCheckout } = await import('../index.js');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

// The enrollment is on the waitlist, which no course lets pay: whatever passes the course's own
// check ends there, before Stripe is asked for anything.
const checkout = (registrationType) => {
  const client = {
    request: jest.fn(async (document) =>
      document.includes('GetCourseAndAddons')
        ? { Course_by_pk: { id: 42, title: 'Coding', basePrice: 4900, maxParticipants: null, registrationType } }
        : { CourseEnrollment_by_pk: { courseId: 42, userId: USER_ID, status: 'WAITLIST', User: { email: 'a@example.org' } } }
    ),
  };
  const req = {
    body: { session_variables: { 'x-hasura-user-id': USER_ID }, input: { courseId: 42, enrollmentId: 99 } },
  };
  return createStripeCheckout(req, logger, { client });
};

describe('createStripeCheckout', () => {
  it('sells no base price on a course with application and payment', async () => {
    expect(await checkout('APPROVAL_WITH_INPUT_AND_PAYMENT')).toMatchObject({
      success: false,
      messageKey: 'TICKET_REQUIRED',
    });
  });

  it('leaves direct registration with payment to the enrollment check', async () => {
    expect(await checkout('DIRECT_WITH_INPUT_AND_PAYMENT')).toMatchObject({ success: false, messageKey: 'NOT_PAYABLE' });
  });
});
