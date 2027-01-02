import { jest } from '@jest/globals';

const { default: syncStripeTicketPrice } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

function operationName(document) {
  const source = typeof document === 'string' ? document : document?.loc?.source?.body ?? '';
  return source.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
}

const row = (fields = {}) => ({
  id: 12,
  name: 'Regular',
  price: 4900,
  hidden: false,
  stripeProductId: null,
  stripePriceId: null,
  ...fields,
});

function createClient({ ticket = { programId: null, Course: { id: 42, title: 'Design Thinking' } } } = {}) {
  const request = jest.fn(async (document) => {
    switch (operationName(document)) {
      case 'GetTicketOptionCourse':
        return { TicketOption_by_pk: { Ticket: ticket } };
      case 'SetTicketOptionStripeIds':
        return { update_TicketOption_by_pk: { id: 12 } };
      default:
        throw new Error('Unexpected operation: ' + operationName(document));
    }
  });
  return { request };
}

function createStripe({ product = null, prices = {} } = {}) {
  return {
    products: {
      retrieve: jest.fn(async () => {
        if (!product) throw Object.assign(new Error('No such product'), { code: 'resource_missing' });
        return product;
      }),
      create: jest.fn(async (args) => ({ id: 'prod_new', ...args, active: true })),
      update: jest.fn(async (id, args) => ({ id, ...args })),
    },
    prices: {
      retrieve: jest.fn(async (id) => prices[id]),
      create: jest.fn(async () => ({ id: 'price_new' })),
      update: jest.fn(async (id, args) => ({ id, ...args })),
    },
  };
}

const event = (op, oldRow, newRow) => ({ body: { event: { op, data: { old: oldRow, new: newRow } } } });
const sync = (req, client, stripe) => syncStripeTicketPrice(req, logger, { client, stripe });
const storedIds = (client) =>
  client.request.mock.calls.filter(([d]) => operationName(d) === 'SetTicketOptionStripeIds').map(([, v]) => v);

describe('syncStripeTicketPrice', () => {
  it('leaves an option of a Program\'s Ticket Template out of Stripe', async () => {
    const client = createClient({ ticket: { programId: 7, Course: null } });
    const stripe = createStripe();

    const result = await sync(event('INSERT', null, row()), client, stripe);

    expect(result).toEqual({ success: true, messageKey: 'TEMPLATE' });
    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(storedIds(client)).toEqual([]);
  });

  it('creates a product and a price for a new tier and stores their ids', async () => {
    const client = createClient();
    const stripe = createStripe();

    await sync(event('INSERT', null, row()), client, stripe);

    expect(stripe.products.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Design Thinking: Regular' }));
    expect(stripe.products.create.mock.calls[0][0].id).toBeUndefined();
    expect(stripe.prices.create).toHaveBeenCalledWith(
      expect.objectContaining({ product: 'prod_new', unit_amount: 4900, currency: 'eur' })
    );
    expect(storedIds(client)).toEqual([{ id: 12, stripeProductId: 'prod_new', stripePriceId: 'price_new' }]);
  });

  it('replaces the price when it changes and archives the old one', async () => {
    const client = createClient();
    const stripe = createStripe({
      product: { id: 'ticket_option_12', name: 'Design Thinking: Regular', active: true },
      prices: { price_old: { id: 'price_old', unit_amount: 4900, active: true } },
    });
    const before = row({ stripeProductId: 'ticket_option_12', stripePriceId: 'price_old' });

    await sync(event('UPDATE', before, { ...before, price: 5900 }), client, stripe);

    expect(stripe.prices.create).toHaveBeenCalledWith(expect.objectContaining({ unit_amount: 5900 }));
    expect(stripe.prices.update).toHaveBeenCalledWith('price_old', { active: false });
    expect(storedIds(client)).toEqual([{ id: 12, stripeProductId: 'ticket_option_12', stripePriceId: 'price_new' }]);
  });

  it('keeps a price that still matches, renaming only the product', async () => {
    const client = createClient();
    const stripe = createStripe({
      product: { id: 'ticket_option_12', name: 'Design Thinking: Regular', active: true },
      prices: { price_old: { id: 'price_old', unit_amount: 4900, active: true } },
    });
    const before = row({ stripeProductId: 'ticket_option_12', stripePriceId: 'price_old' });

    await sync(event('UPDATE', before, { ...before, name: 'Standard' }), client, stripe);

    expect(stripe.products.update).toHaveBeenCalledWith('ticket_option_12', expect.objectContaining({ name: 'Design Thinking: Standard' }));
    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(storedIds(client)).toEqual([]);
  });

  it('archives price and product when the tier is hidden', async () => {
    const client = createClient();
    const stripe = createStripe();
    const before = row({ stripeProductId: 'ticket_option_12', stripePriceId: 'price_old' });

    await sync(event('UPDATE', before, { ...before, hidden: true }), client, stripe);

    expect(stripe.prices.update).toHaveBeenCalledWith('price_old', { active: false });
    expect(stripe.products.update).toHaveBeenCalledWith('ticket_option_12', { active: false });
    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(storedIds(client)).toEqual([{ id: 12, stripeProductId: 'ticket_option_12', stripePriceId: null }]);
  });

  it('archives price and product when the tier is deleted', async () => {
    const client = createClient();
    const stripe = createStripe();

    await sync(event('DELETE', row({ stripeProductId: 'ticket_option_12', stripePriceId: 'price_old' }), null), client, stripe);

    expect(stripe.prices.update).toHaveBeenCalledWith('price_old', { active: false });
    expect(stripe.products.update).toHaveBeenCalledWith('ticket_option_12', { active: false });
    expect(client.request).not.toHaveBeenCalled();
  });

  it('keeps no price for a free tier', async () => {
    const client = createClient();
    const stripe = createStripe();

    await sync(event('INSERT', null, row({ price: 0 })), client, stripe);

    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(storedIds(client)).toEqual([{ id: 12, stripeProductId: 'prod_new', stripePriceId: null }]);
  });
});
