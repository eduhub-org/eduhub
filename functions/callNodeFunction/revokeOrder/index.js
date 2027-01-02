import { gql } from 'graphql-request';

import { callerOf, refuse } from '../lib/ticketRefunds.js';
import { createHasuraClient } from '../lib/hasura.js';
import { isRevocable } from '../ticketRules/index.js';

/**
 * A buyer withdraws from the contract of their Order (Widerruf, § 356a BGB, issue #2358): the second
 * step, "Widerruf bestätigen", of the withdrawal page.
 *
 * It only writes down that and when the withdrawal arrived, which is what makes it effective. The
 * receipt, the cancellation of the Tickets and the refund follow from the order_revoked event
 * trigger (settleRevokedOrder), which is tried again until it worked, so nothing that fails there
 * loses the withdrawal.
 *
 * The action queries with the admin secret, so authorization lives here: whose Order it is comes
 * from the session, never from the input.
 */

const GET_ORDER_TO_REVOKE = gql`
  query GetOrderToRevoke($orderId: Int!, $userId: uuid!) {
    Order(where: { id: { _eq: $orderId }, userId: { _eq: $userId } }) {
      id
      status
      rightOfWithdrawal
      contractFormedAt
      earlyStartAcceptedAt
      revokedAt
      Course {
        Sessions {
          startDateTime
          endDateTime
        }
        Program {
          Sessions {
            startDateTime
            endDateTime
          }
        }
      }
    }
  }
`;

// Only the first withdrawal counts, however often it is sent.
const REVOKE_ORDER = gql`
  mutation RevokeOrder($orderId: Int!, $revokedAt: timestamptz!) {
    update_Order(
      where: { id: { _eq: $orderId }, status: { _eq: COMPLETED }, revokedAt: { _is_null: true } }
      _set: { revokedAt: $revokedAt }
    ) {
      affected_rows
    }
  }
`;

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, now?: () => Date }} [deps]
 */
export default async function revokeOrder(req, logger, { client: providedClient, now = () => new Date() } = {}) {
  const { userId } = callerOf(req);
  const { orderId } = req.body?.input ?? {};
  if (!userId) return refuse('UNAUTHORIZED', 'Missing authenticated session user');
  if (!Number.isInteger(orderId)) return refuse('INVALID_INPUT', 'orderId is required');

  try {
    const client = providedClient ?? createHasuraClient();
    const read = async () => (await client.request(GET_ORDER_TO_REVOKE, { orderId, userId })).Order[0];
    const order = await read();
    // Someone else's is answered like one that does not exist.
    if (!order) return refuse('ORDER_NOT_FOUND', 'Order not found');
    if (order.revokedAt) return { success: true, revokedAt: order.revokedAt };

    const sessions = [...(order.Course?.Sessions ?? []), ...(order.Course?.Program?.Sessions ?? [])];
    if (!isRevocable(order, { sessions, now: now() })) {
      return refuse('NOT_REVOCABLE', 'There is no right of withdrawal for this Order, or not any more');
    }

    const revokedAt = now().toISOString();
    const { update_Order } = await client.request(REVOKE_ORDER, { orderId, revokedAt });
    if (update_Order.affected_rows === 0) {
      // Sent twice at the same moment, or the direct debit just bounced.
      const current = await read();
      return current?.revokedAt
        ? { success: true, revokedAt: current.revokedAt }
        : refuse('NOT_REVOCABLE', 'The Order is no longer completed');
    }
    logger.info('Order revoked by its buyer', { orderId });
    return { success: true, revokedAt };
  } catch (error) {
    logger.error('Error revoking an Order', { orderId, error: error.message, stack: error.stack });
    return refuse('REVOCATION_ERROR', 'The withdrawal could not be recorded');
  }
}
