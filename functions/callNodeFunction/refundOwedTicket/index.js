import Stripe from 'stripe';

import { makeRecordedRefund } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * Event trigger refund_owed_ticket on Refund (UPDATE of status), issue #2365.
 *
 * An application ended while its direct debit was still being collected, so its refund was only
 * recorded (OWED). Now the money is in and the row is REQUESTED: the refund is made, in full. So is
 * that of an undecided applicant whose data was deleted (issue #2367), however they paid.
 *
 * Safe to repeat: a refund under way is left alone, and one Stripe made before is found by the row's
 * id. One Stripe refuses is recorded FAILED and not tried again by itself. While Stripe or Hasura
 * can't be reached the row stays REQUESTED and the event is `retryable`: Hasura delivers it again
 * for an hour (retry_conf). When the last delivery fails too, the row is FAILED.
 */

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function refundOwedTicket(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const { op, data } = req.body?.event ?? {};
  if (op !== 'UPDATE' || data?.old?.status !== 'OWED' || data?.new?.status !== 'REQUESTED') {
    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Not an owed refund that just became due' };
  }

  const refundId = data.new.id;
  const { current_retry: retry = 0, max_retries: maxRetries = 0 } = req.body.delivery_info ?? {};
  try {
    let stripe = providedStripe ?? null;
    if (!stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return { success: false, retryable: true, messageKey: 'STRIPE_NOT_CONFIGURED', error: 'Stripe secret key not configured' };
      stripe = new Stripe(stripeSecretKey, { timeout: 20000 });
    }
    const client = providedClient ?? createHasuraClient();
    const { outcome, recorded } = await makeRecordedRefund({ client, stripe, logger, refundId, willRetry: retry < maxRetries });
    if (outcome === 'NOT_DUE') return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The refund is under way already' };
    if (outcome === 'REFUNDED') return { success: true, messageKey: 'REFUND_MADE' };
    return { success: false, retryable: !recorded, messageKey: 'REFUND_FAILED', error: 'The refund could not be made; see the log' };
  } catch (error) {
    logger.error(`Could not make an owed refund: ${error.message}`, { refundId });
    return { success: false, retryable: true, messageKey: 'REFUND_FAILED', error: error.message };
  }
}
