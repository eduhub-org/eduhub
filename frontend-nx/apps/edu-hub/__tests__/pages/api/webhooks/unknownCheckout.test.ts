/**
 * @jest-environment node
 */
import type { NextApiRequest, NextApiResponse } from 'next';

const session = { id: 'cs_1', object: 'checkout.session', amount_total: 2500, metadata: { enrollmentId: '1', courseId: '2' } };
const mockEvent = { type: 'checkout.session.completed', data: { object: session } };

jest.mock('raw-body', () => ({ __esModule: true, default: jest.fn(async () => '{}') }));
jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    webhooks: { constructEvent: () => mockEvent },
    checkout: { sessions: { retrieve: async () => mockEvent.data.object } },
  })),
}));

import handler from '../../../../pages/api/webhooks/stripe';

describe('Stripe webhook: a payment for neither a Ticket Order nor a job posting', () => {
  const env = process.env;
  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it('is refused, so that it shows as failed in Stripe instead of getting lost', async () => {
    process.env = { ...env, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', HASURA_ADMIN_SECRET: 'secret' };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

    await handler(
      { method: 'POST', headers: { 'stripe-signature': 'sig' } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(error).toHaveBeenCalledWith(expect.any(String), { sessionId: 'cs_1' });
  });
});
