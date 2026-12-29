import Stripe from 'stripe';

import { callerOf, organizerRefusal, refuse, retryFailedRefunds } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * An organizer tries the failed refund of a registration again (issue #2368), whatever has become of
 * the registration since: it is not changed. Pays back what is recorded as owed, from the payment
 * it belongs to, and never twice (lib/ticketRefunds.js). When it fails again, refund_failed_email
 * mails the organizers again.
 *
 * The action queries with the admin secret, so authorization lives here.
 */

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function retryRefund(req, logger, { client: providedClient, stripe: providedStripe } = {}) {
  const { courseId, enrollmentId } = req.body?.input ?? {};
  if (!Number.isInteger(courseId) || !Number.isInteger(enrollmentId)) {
    return refuse('INVALID_INPUT', 'courseId and enrollmentId are required');
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const refusal = await organizerRefusal(client, callerOf(req), courseId);
    if (refusal) return refusal;

    let stripe = providedStripe ?? null;
    if (!stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
      // A synchronous action: Hasura gives up after 30 s.
      stripe = new Stripe(stripeSecretKey, { timeout: 10000 });
    }

    const result = await retryFailedRefunds({ client, stripe, logger, courseId, enrollmentId });
    if (!result) return refuse('NOTHING_TO_RETRY', 'This registration has no failed refund to try again');

    logger.info('Failed refunds tried again', { courseId, enrollmentId, ...result });
    return { success: true, ...result, messageKey: result.failedRefundCount > 0 ? 'REFUND_FAILED' : null };
  } catch (error) {
    logger.error('Error trying a refund again', { courseId, enrollmentId, error: error.message, stack: error.stack });
    return refuse('RETRY_ERROR', 'The refund could not be tried again');
  }
}
