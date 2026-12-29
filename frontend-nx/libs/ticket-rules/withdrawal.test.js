import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asksForEarlyStart, isRevocable, publishProblems, rightOfWithdrawalOf, ticketFromRow } from './index.js';

const now = new Date('2027-01-20T12:00:00Z');
const session = (startDateTime, endDateTime = startDateTime) => ({ startDateTime, endDateTime });
const ticket = (price, rightOfWithdrawal = null) =>
  ticketFromRow({
    maxPerOrder: 10,
    rightOfWithdrawal,
    TicketOptions: [
      { id: 1, kind: 'TIER', name: 'Regular', description: '', price, capacity: null, vat: 'org', hidden: false, onlyWith: [], sortOrder: 0 },
    ],
  });
const codes = (t, isEvent) => publishProblems(t, { isEvent }).map((p) => p.code);

test('the right applies to courses unless excluded, and events must choose', () => {
  assert.equal(rightOfWithdrawalOf(ticket(4900), { isEvent: false }), true);
  assert.equal(rightOfWithdrawalOf(ticket(4900, false), { isEvent: false }), false);
  assert.equal(rightOfWithdrawalOf(ticket(4900), { isEvent: true }), null);
  assert.equal(rightOfWithdrawalOf(ticket(4900, true), { isEvent: true }), true);
});

test('only a paid event without a choice cannot be published', () => {
  assert.deepEqual(codes(ticket(4900), true), ['withdrawalUndecided']);
  assert.deepEqual(codes(ticket(4900, false), true), []);
  assert.deepEqual(codes(ticket(0), true), []);
  assert.deepEqual(codes(ticket(4900), false), []);
});

test('an early start is asked for when the course may start within the period', () => {
  const asks = (sessions, selection = false) => asksForEarlyStart({ selection, sessions, now });
  assert.equal(asks([session('2027-01-25T10:00:00Z')]), true);
  assert.equal(asks([session('2027-03-01T10:00:00Z')]), false);
  assert.equal(asks([session('2027-03-01T10:00:00Z'), session('2027-01-25T10:00:00Z')]), true);
  assert.equal(asks([]), true);
  assert.equal(asks([session('2027-03-01T10:00:00Z')], true), true);
});

const order = (fields = {}) => ({
  status: 'COMPLETED',
  rightOfWithdrawal: true,
  contractFormedAt: '2027-01-15T10:00:00Z',
  earlyStartAcceptedAt: null,
  revokedAt: null,
  ...fields,
});
const revocable = (fields, sessions = []) => isRevocable(order(fields), { sessions, now });

test('an Order can be revoked for 14 days, and a few more for weekends and holidays', () => {
  assert.equal(revocable({}), true);
  assert.equal(revocable({ contractFormedAt: '2027-01-02T10:00:00Z' }), true);
  assert.equal(revocable({ contractFormedAt: '2026-12-31T10:00:00Z' }), false);
});

test('an Order without the right, a contract or a payment cannot be revoked, nor twice', () => {
  assert.equal(revocable({ rightOfWithdrawal: false }), false);
  assert.equal(revocable({ rightOfWithdrawal: null }), false);
  assert.equal(revocable({ contractFormedAt: null }), false);
  assert.equal(revocable({ status: 'FAILED' }), false);
  assert.equal(revocable({ revokedAt: '2027-01-16T10:00:00Z' }), false);
});

test('the right ends once the whole course is over, if the buyer accepted that', () => {
  const over = [session('2027-01-18T10:00:00Z'), session('2027-01-19T10:00:00Z')];
  const accepted = { earlyStartAcceptedAt: '2027-01-15T09:00:00Z' };
  assert.equal(revocable(accepted, over), false);
  assert.equal(revocable({}, over), true);
  assert.equal(revocable(accepted, [...over, session('2027-01-22T10:00:00Z')]), true);
});
