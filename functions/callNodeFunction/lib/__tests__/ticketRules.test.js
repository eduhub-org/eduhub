// The Ticket rules live in frontend-nx/libs/ticket-rules and reach this unit
// through the ./ticketRules symlink (the zip carries a real copy). Their own
// tests run with node --test; this only checks the unit can import them.
import { orderProblems, orderTotal } from '../../ticketRules/index.js';

describe('ticket rules import', () => {
  it('prices an Order through the shared module', () => {
    const tier = {
      id: 't1', name: 'Regular', description: '', price: 9900, capacity: null, sold: 0,
      inCheckout: 0, hidden: false, vat: 'org', onlyWith: [],
    };
    const ticket = { tiers: [tier], addons: [], questions: [], maxPerOrder: 10 };
    const order = {
      buyerAttends: true,
      people: [{ tierId: 't1', addonIds: [], answers: {}, name: '', email: '' }],
    };
    expect(orderProblems(ticket, order, { selection: false })).toEqual([]);
    expect(orderTotal(ticket, order)).toBe(9900);
  });
});
