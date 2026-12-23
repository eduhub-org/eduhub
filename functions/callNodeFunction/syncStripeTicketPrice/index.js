import Stripe from 'stripe';
import { gql } from 'graphql-request';

import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * Keeps one Stripe product and its current price per Ticket Tier or Add-on (ADR 0015), from the
 * `ticket_option_stripe_price` event trigger on TicketOption (insert, delete, and updates of name,
 * price and hidden). A changed price gets a new Stripe price and the old one is archived; a hidden
 * or deleted option has both archived; a free option has no price.
 *
 * The prices are for the Stripe dashboard and reporting: buyTicket charges the stored price and
 * uses the Stripe price only while it still matches, so a lagging sync never charges a wrong
 * amount. Writing the ids back does not fire the trigger again (they are not among its columns).
 */

const GET_TICKET_OPTION_COURSE = gql`
  query GetTicketOptionCourse($id: Int!) {
    TicketOption_by_pk(id: $id) {
      Ticket {
        programId
        Course {
          id
          title
        }
      }
    }
  }
`;

const SET_TICKET_OPTION_STRIPE_IDS = gql`
  mutation SetTicketOptionStripeIds($id: Int!, $stripeProductId: String, $stripePriceId: String) {
    update_TicketOption_by_pk(
      pk_columns: { id: $id }
      _set: { stripeProductId: $stripeProductId, stripePriceId: $stripePriceId }
    ) {
      id
    }
  }
`;

async function archive(stripe, { stripeProductId, stripePriceId }, logger) {
  for (const [kind, id] of [
    ['prices', stripePriceId],
    ['products', stripeProductId],
  ]) {
    if (!id) continue;
    try {
      await stripe[kind].update(id, { active: false });
    } catch (error) {
      if (error.code !== 'resource_missing') throw error;
      logger.warn('Stripe object of a Ticket option already gone', { id });
    }
  }
}

/**
 * The option's product, created when it has none (or it is gone). Stripe assigns the id: local
 * and staging share one test-mode account, so ids derived from our row ids would collide.
 * @returns {Promise<string>} product id
 */
async function ensureProduct(stripe, productId, name, metadata) {
  if (productId) {
    try {
      const product = await stripe.products.retrieve(productId);
      if (product.name !== name || !product.active) {
        await stripe.products.update(productId, { name, active: true, metadata });
      }
      return productId;
    } catch (error) {
      if (error.code !== 'resource_missing') throw error;
    }
  }
  const created = await stripe.products.create({ name, metadata });
  return created.id;
}

async function priceStillMatches(stripe, priceId, amount) {
  if (!priceId) return false;
  try {
    const price = await stripe.prices.retrieve(priceId);
    return Boolean(price?.active) && price.unit_amount === amount;
  } catch {
    return false;
  }
}

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function syncStripeTicketPrice(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const { op, data } = req.body?.event ?? {};
  const before = data?.old ?? null;
  const after = data?.new ?? null;
  if (!op || !(before || after)) return { success: false, error: 'Not a TicketOption event', messageKey: 'INVALID_EVENT' };

  let stripe = providedStripe;
  if (!stripe) {
    const key = config.stripeSecretKey();
    if (!key) {
      logger.warn('Stripe not configured; Ticket option prices are not synced');
      return { success: true, messageKey: 'STRIPE_NOT_CONFIGURED' };
    }
    // At most five calls in a row, each tried twice, stay within the trigger's 60 seconds.
    stripe = new Stripe(key, { timeout: 5000, maxNetworkRetries: 1 });
  }

  if (op === 'DELETE') {
    await archive(stripe, before, logger);
    return { success: true, messageKey: 'ARCHIVED' };
  }

  const client = providedClient ?? createHasuraClient();
  if (after.hidden) {
    await archive(stripe, { stripeProductId: after.stripeProductId, stripePriceId: after.stripePriceId }, logger);
    if (after.stripePriceId) {
      await client.request(SET_TICKET_OPTION_STRIPE_IDS, {
        id: after.id,
        stripeProductId: after.stripeProductId ?? null,
        stripePriceId: null,
      });
    }
    return { success: true, messageKey: 'ARCHIVED' };
  }

  const { TicketOption_by_pk: option } = await client.request(GET_TICKET_OPTION_COURSE, { id: after.id });
  // A Program's Ticket Template (#2340) sells nothing; its copies in courses get their own products.
  if (option?.Ticket?.programId) return { success: true, messageKey: 'TEMPLATE' };
  const course = option?.Ticket?.Course;
  const metadata = { ticketOptionId: String(after.id), courseId: String(course?.id ?? ''), source: 'eduhub' };
  const productId = await ensureProduct(stripe, after.stripeProductId ?? null, `${course?.title ?? 'Ticket'}: ${after.name}`, metadata);

  let priceId = after.stripePriceId ?? null;
  if (after.price === 0) {
    if (priceId) await archive(stripe, { stripePriceId: priceId }, logger);
    priceId = null;
  } else if (!(await priceStillMatches(stripe, priceId, after.price))) {
    const created = await stripe.prices.create({ product: productId, unit_amount: after.price, currency: 'eur', metadata });
    if (priceId) await archive(stripe, { stripePriceId: priceId }, logger);
    priceId = created.id;
  }

  if (priceId !== (after.stripePriceId ?? null) || productId !== after.stripeProductId) {
    await client.request(SET_TICKET_OPTION_STRIPE_IDS, { id: after.id, stripeProductId: productId, stripePriceId: priceId });
  }
  logger.info('Ticket option synced to Stripe', { optionId: after.id, productId, priceId });
  return { success: true, messageKey: 'SYNCED' };
}
