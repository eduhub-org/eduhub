// Run: node --test frontend-nx/libs/ticket-rules/*.test.js (CI: functions-code-checks.yml)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ticketFromRow, withoutCheckouts } from './index.js';

const row = (id, fields = {}) => ({
  id,
  kind: 'TIER',
  name: `Option ${id}`,
  description: '',
  price: 1000,
  capacity: null,
  vat: 'org',
  hidden: false,
  freeConfirmed: false,
  onlyWith: [],
  sortOrder: 0,
  ...fields,
});

describe('ticketFromRow', () => {
  it('gives an empty Ticket for a course without one', () => {
    assert.deepEqual(ticketFromRow(null), { tiers: [], addons: [], questions: [], maxPerOrder: 10, rightOfWithdrawal: null });
  });

  it('splits tiers from add-ons, in sort order, with string ids', () => {
    const ticket = ticketFromRow({
      maxPerOrder: 4,
      TicketOptions: [
        row(3, { sortOrder: 1 }),
        row(1, { sortOrder: 2 }),
        row(2, { kind: 'ADDON', onlyWith: [3] }),
      ],
    });
    assert.deepEqual(
      ticket.tiers.map((t) => t.id),
      ['3', '1']
    );
    assert.deepEqual(ticket.addons[0].onlyWith, ['3']);
    assert.equal(ticket.maxPerOrder, 4);
  });

  it('takes sold and in-checkout counts when the row has them, else 0', () => {
    const ticket = ticketFromRow({
      maxPerOrder: 10,
      TicketOptions: [row(1, { soldCount: 3, inCheckoutCount: 2 }), row(2)],
    });
    assert.deepEqual(
      ticket.tiers.map((t) => [t.sold, t.inCheckout]),
      [
        [3, 2],
        [0, 0],
      ]
    );
  });
});

describe('ticketFromRow: questions', () => {
  const question = (id, fields = {}) => ({
    id,
    label: `Question ${id}`,
    type: 'SHORT',
    choices: [],
    required: false,
    onlyWith: [],
    sortOrder: 0,
    ...fields,
  });

  it('reads the questions in sort order, with lower-case types and string ids', () => {
    const ticket = ticketFromRow({
      maxPerOrder: 10,
      TicketOptions: [row(7)],
      TicketQuestions: [
        question(5, { sortOrder: 2, type: 'CHECKBOX', required: true }),
        question(4, { sortOrder: 1, type: 'MULTI', choices: ['Veggie', 'Vegan'], onlyWith: [7] }),
      ],
    });
    assert.deepEqual(ticket.questions, [
      { id: '4', label: 'Question 4', type: 'multi', options: ['Veggie', 'Vegan'], required: false, onlyWith: ['7'] },
      { id: '5', label: 'Question 5', type: 'checkbox', options: [], required: true, onlyWith: [] },
    ]);
  });

  it('reads a Ticket without questions as having none', () => {
    assert.deepEqual(ticketFromRow({ maxPerOrder: 10, TicketOptions: [row(1)] }).questions, []);
  });

  it('ignores choices that are not text', () => {
    const ticket = ticketFromRow({ maxPerOrder: 10, TicketOptions: [], TicketQuestions: [question(1, { choices: ['a', 3, null] })] });
    assert.deepEqual(ticket.questions[0].options, ['a']);
  });
});

describe('withoutCheckouts', () => {
  it("frees one place per entry, never below what others hold", () => {
    const ticket = ticketFromRow({
      maxPerOrder: 10,
      TicketOptions: [row(1, { inCheckoutCount: 3, soldCount: 1 }), row(2, { inCheckoutCount: 1 }), row(3, { kind: 'ADDON', inCheckoutCount: 1 })],
    });
    const freed = withoutCheckouts(ticket, [1, 1, 3, 3]);
    assert.deepEqual([...freed.tiers, ...freed.addons].map((o) => [o.id, o.sold, o.inCheckout]), [['1', 1, 1], ['2', 0, 1], ['3', 0, 0]]);
  });
});
