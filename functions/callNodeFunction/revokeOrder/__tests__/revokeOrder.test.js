import { jest } from '@jest/globals';

const { default: revokeOrder } = await import('../index.js');

const BUYER = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2027-01-20T12:00:00Z');
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const order = (fields = {}) => ({
  id: 7,
  userId: BUYER,
  status: 'COMPLETED',
  rightOfWithdrawal: true,
  contractFormedAt: '2027-01-15T10:00:00Z',
  earlyStartAcceptedAt: '2027-01-15T09:00:00Z',
  revokedAt: null,
  Course: { Sessions: [], Program: { Sessions: [] } },
  ...fields,
});

function createClient(row, { beforeWrite = () => {} } = {}) {
  const request = jest.fn(async (document, variables) => {
    if (operationName(document) === 'GetOrderToRevoke') {
      return { Order: row.id === variables.orderId && row.userId === variables.userId ? [{ ...row }] : [] };
    }
    beforeWrite();
    const writes = row.status === 'COMPLETED' && !row.revokedAt;
    if (writes) row.revokedAt = variables.revokedAt;
    return { update_Order: { affected_rows: writes ? 1 : 0 } };
  });
  return { request };
}

const revoke = (client, { userId = BUYER, orderId = 7 } = {}) =>
  revokeOrder(
    { body: { session_variables: userId ? { 'x-hasura-user-id': userId } : {}, input: { orderId } } },
    logger,
    { client, now: () => NOW }
  );

describe('revokeOrder', () => {
  it('records when the withdrawal arrived', async () => {
    const row = order();
    expect(await revoke(createClient(row))).toEqual({ success: true, revokedAt: NOW.toISOString() });
    expect(row.revokedAt).toBe(NOW.toISOString());
  });

  it('keeps the first time when it is sent again', async () => {
    const client = createClient(order({ revokedAt: '2027-01-16T10:00:00Z' }));
    expect(await revoke(client)).toEqual({ success: true, revokedAt: '2027-01-16T10:00:00Z' });
    expect(client.request).toHaveBeenCalledTimes(1);
  });

  it('answers with the first time when two arrive at the same moment', async () => {
    const row = order();
    const client = createClient(row, { beforeWrite: () => { row.revokedAt = '2027-01-20T11:59:59Z'; } });
    expect(await revoke(client)).toEqual({ success: true, revokedAt: '2027-01-20T11:59:59Z' });
  });

  it.each([
    ['without the right', { rightOfWithdrawal: false }],
    ['after the period', { contractFormedAt: '2026-12-01T10:00:00Z' }],
    ['of an application nobody accepted', { contractFormedAt: null }],
    ['when the whole course is over', { Course: { Sessions: [{ startDateTime: '2027-01-18T10:00:00Z', endDateTime: '2027-01-18T12:00:00Z' }], Program: null } }],
  ])('refuses an Order %s', async (_, fields) => {
    const row = order(fields);
    expect(await revoke(createClient(row))).toMatchObject({ success: false, messageKey: 'NOT_REVOCABLE' });
    expect(row.revokedAt).toBeNull();
  });

  it('refuses when the direct debit bounced meanwhile', async () => {
    const row = order();
    const client = createClient(row, { beforeWrite: () => { row.status = 'FAILED'; } });
    expect(await revoke(client)).toMatchObject({ success: false, messageKey: 'NOT_REVOCABLE' });
  });

  it("does not tell someone else's Order from one that does not exist", async () => {
    expect(await revoke(createClient(order()), { userId: 'someone-else' })).toMatchObject({ messageKey: 'ORDER_NOT_FOUND' });
    expect(await revoke(createClient(order()), { userId: null })).toMatchObject({ messageKey: 'UNAUTHORIZED' });
  });
});
