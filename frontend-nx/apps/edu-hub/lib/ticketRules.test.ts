/**
 * @jest-environment node
 */
// The rules themselves are tested in libs/ticket-rules (node --test). This
// checks that edu-hub resolves the shared module and its JSDoc types.
import { orderTotal, publishProblems, type Ticket } from '@opencampus/ticket-rules';

const ticket: Ticket = {
  tiers: [
    {
      id: 't1',
      name: 'Regular',
      description: '',
      price: 9900,
      capacity: null,
      sold: 0,
      inCheckout: 0,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
  ],
  addons: [],
  questions: [],
  maxPerOrder: 10,
};

describe('ticket rules import', () => {
  it('checks and prices a Ticket through the shared module', () => {
    expect(publishProblems(ticket, { isEvent: false })).toEqual([]);
    const order = { buyerAttends: true, people: [{ tierId: 't1', addonIds: [], answers: {}, name: '', email: '' }] };
    expect(orderTotal(ticket, order)).toBe(9900);
  });
});
