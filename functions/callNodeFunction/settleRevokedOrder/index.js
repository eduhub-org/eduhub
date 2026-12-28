import Stripe from 'stripe';
import { gql } from 'graphql-request';

import {
  CANCEL_FROM,
  GET_ENROLLMENTS_FOR_REFUND,
  endEnrollments,
  refundPlanOf,
  refundTickets,
} from '../lib/ticketRefunds.js';
import { createOrderRevokedVariableReplacer, formatGermanLongDate } from '../lib/emailTemplateVariables.js';
import { createHasuraClient } from '../lib/hasura.js';
import { queueEmail } from '../lib/queueEmail.js';
import * as config from '../lib/config.js';

/**
 * Event trigger order_revoked on Order (UPDATE of revokedAt), issue #2358: the buyer withdrew from
 * the contract (revokeOrder).
 *
 * 1. Mails ORDER_REVOKED, the receipt § 356a BGB asks for, once per Order.
 * 2. Cancels every Ticket of the Order. The people in it get the usual cancellation mail.
 * 3. Refunds each in full, also one that an organizer had cancelled without a refund. A direct debit
 *    not collected yet is refunded once it is (OWED), as for a withdrawn application.
 *
 * Nothing is deducted for Sessions already held, although § 357a BGB would allow it.
 *
 * Every step can be repeated, and a failed mail does not hold up the refund, so Hasura tries the
 * whole event again when something failed (`retryable`). A refund Stripe refused is recorded as
 * failed and is for the organizers to try again, like any other.
 */

const GET_REVOKED_ORDER = gql`
  query GetRevokedOrder($orderId: Int!) {
    Order_by_pk(id: $orderId) {
      id
      userId
      created_at
      revokedAt
      User {
        id
        firstName
        lastName
        email
        status
      }
      Course {
        id
        title
      }
      CourseEnrollments {
        id
      }
    }
  }
`;

const ORDER_REVOKED_MAILS_SENT = gql`
  query OrderRevokedMailsSent($metadata: jsonb!) {
    MailLog(where: { metadata: { _contains: $metadata } }, limit: 1) {
      id
    }
  }
`;

/** A revoked contract ends whatever state the participation is in, also a finished one. */
const REVOKE_FROM = [...CANCEL_FROM, 'ABORTED', 'COMPLETED'];

const noAction = (message) => ({ success: true, messageKey: 'NO_ACTION_NEEDED', message });

/** e.g. "29. Dezember 2026 um 14:05 Uhr (Berlin)": the law asks for date and time. */
const formatReceivedAt = (iso) =>
  `${new Date(iso).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' })} Uhr (Berlin)`;

async function mailReceipt({ client, logger, order }) {
  const buyer = order.User;
  if (!buyer?.email || buyer.status === 'DELETED') return;
  const metadata = { type: 'ORDER_REVOKED', orderId: order.id };
  const { MailLog: sent } = await client.request(ORDER_REVOKED_MAILS_SENT, { metadata });
  if (sent.length > 0) return;
  const result = await queueEmail({
    templateType: 'ORDER_REVOKED',
    variableReplacer: createOrderRevokedVariableReplacer(buyer, order.Course, {
      orderNumber: order.id,
      orderedAt: formatGermanLongDate(order.created_at),
      receivedAt: formatReceivedAt(order.revokedAt),
    }),
    recipientEmail: buyer.email,
    recipientUser: buyer,
    courseId: order.Course.id,
    metadata,
    client,
    logger,
  });
  if (!result.success) throw new Error(`Could not queue the receipt: ${result.error}`);
}

async function endAndRefund({ client, stripe: providedStripe, logger, order }) {
  const enrollmentIds = order.CourseEnrollments.map(({ id }) => id);
  if (enrollmentIds.length === 0) return;
  const courseId = order.Course.id;
  const { CourseEnrollment: rows } = await client.request(GET_ENROLLMENTS_FOR_REFUND, { courseId, enrollmentIds });
  const plans = new Map(rows.map((row) => [row.id, refundPlanOf(row)]));
  const toEnd = rows.filter((row) => REVOKE_FROM.includes(row.status));
  const refundable = rows.filter((row) => plans.get(row.id).refundable);

  let stripe = providedStripe ?? null;
  if (refundable.length > 0 && !stripe) {
    const stripeSecretKey = config.stripeSecretKey();
    if (!stripeSecretKey) throw new Error('Stripe secret key not configured');
    stripe = new Stripe(stripeSecretKey, { timeout: 10000 });
  }

  const { changedIds, owedRefundTotal } = await endEnrollments({
    client,
    logger,
    courseId,
    enrollmentIds: toEnd.map(({ id }) => id),
    from: REVOKE_FROM,
    status: 'CANCELLED',
    due: toEnd.filter((row) => plans.get(row.id).refundable).map((row) => ({ enrollment: row, amount: plans.get(row.id).amount })),
    owing: rows.filter((row) => plans.get(row.id).reason === 'NOT_COLLECTED'),
    // The buyer: they are not told about their own cancellation as somebody else's.
    userId: order.userId,
  });

  // One that moved on between reading and writing is taken by the next try.
  const ended = new Set([...changedIds, ...rows.filter((row) => !toEnd.includes(row)).map(({ id }) => id)]);
  const { refundTotal, failedRefundCount } = await refundTickets({
    client,
    stripe,
    logger,
    enrollments: refundable.filter((row) => ended.has(row.id)),
    createdById: order.userId,
  });
  logger.info('Revoked Order settled', { orderId: order.id, ended: changedIds.length, refundTotal, owedRefundTotal, failedRefundCount });
  if (changedIds.length < toEnd.length) throw new Error('A Ticket of the Order changed meanwhile');
}

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any }} [deps]
 */
export default async function settleRevokedOrder(req, logger, { client: providedClient, stripe } = {}) {
  const { op, data } = req.body?.event ?? {};
  if (op !== 'UPDATE' || !data?.new?.revokedAt || data?.old?.revokedAt) return noAction('Not an Order that was just revoked');

  const orderId = data.new.id;
  const errors = [];
  try {
    const client = providedClient ?? createHasuraClient();
    const { Order_by_pk: order } = await client.request(GET_REVOKED_ORDER, { orderId });
    if (!order) return { success: false, messageKey: 'ORDER_NOT_FOUND', error: `Order ${orderId} not found` };
    for (const step of [mailReceipt, endAndRefund]) {
      await step({ client, stripe, logger, order }).catch((error) => errors.push(error.message));
    }
  } catch (error) {
    errors.push(error.message);
  }
  if (errors.length === 0) return { success: true };
  logger.error('Could not settle a revoked Order', { orderId, errors });
  return { success: false, messageKey: 'SETTLING_FAILED', error: errors.join('; '), retryable: true };
}
