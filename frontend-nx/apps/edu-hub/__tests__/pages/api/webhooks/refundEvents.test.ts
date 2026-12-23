/**
 * @jest-environment node
 */
import type { NextApiRequest, NextApiResponse } from 'next';

const mockEvent = { type: '', data: { object: { id: 're_9', status: 'failed' } } };
const mockHandleRefundUpdated = jest.fn();

jest.mock('raw-body', () => ({ __esModule: true, default: jest.fn(async () => Buffer.from('{}')) }));
jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({ webhooks: { constructEvent: () => mockEvent } })),
}));
jest.mock('../../../../lib/stripeTicketOrder', () => ({
  ...jest.requireActual('../../../../lib/stripeTicketOrder'),
  handleRefundUpdated: (...args: unknown[]) => mockHandleRefundUpdated(...args),
}));

import handler from '../../../../pages/api/webhooks/stripe';

const deliver = async (type: string) => {
  mockEvent.type = type;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), end: jest.fn(), setHeader: jest.fn() };
  await handler(
    { method: 'POST', headers: { 'stripe-signature': 'sig' } } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );
  return res;
};

describe('Stripe webhook: how a refund ended', () => {
  const env = process.env;

  beforeEach(() => {
    mockHandleRefundUpdated.mockClear();
    process.env = {
      ...env,
      STRIPE_SECRET_KEY: 'sk_test_x',
      STRIPE_WEBHOOK_SECRET: 'whsec_x',
      HASURA_ADMIN_SECRET: 'secret',
      GRAPHQL_URI: 'http://hasura.test/v1/graphql',
    };
  });
  afterEach(() => {
    process.env = env;
  });

  // Stripe reports a refund that fails after it succeeded through refund.failed only.
  it.each(['refund.updated', 'refund.failed'])('records it on %s', async (type) => {
    const res = await deliver(type);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(mockHandleRefundUpdated).toHaveBeenCalledWith(expect.anything(), mockEvent.data.object);
  });
});
