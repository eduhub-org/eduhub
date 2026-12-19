// Run: node --test frontend-nx/libs/ticket-rules/*.test.js (CI: functions-code-checks.yml)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ticketFromRow } from './index.js';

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
    assert.deepEqual(ticketFromRow(null), { tiers: [], addons: [], questions: [], maxPerOrder: 10 });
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
