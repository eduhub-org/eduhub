import { useMemo } from 'react';
import { isRevocable } from '@opencampus/ticket-rules';

import { useRoleQuery } from '../../../hooks/authedQuery';
import { useUserId } from '../../../hooks/user';
import { OWN_WITHDRAWAL_ORDERS } from '../../../queries/ticket';
import {
  OwnWithdrawalOrders,
  OwnWithdrawalOrders_Order,
  OwnWithdrawalOrdersVariables,
} from '../../../queries/__generated__/OwnWithdrawalOrders';

export type WithdrawalOrder = OwnWithdrawalOrders_Order;

/**
 * The Orders of whoever is logged in that can be withdrawn from now, and those that were
 * (Widerruf, #2358). revokeOrder decides by the same rule.
 */
export const useOwnWithdrawalOrders = () => {
  const userId = useUserId();
  const { data, loading, error, refetch } = useRoleQuery<OwnWithdrawalOrders, OwnWithdrawalOrdersVariables>(
    OWN_WITHDRAWAL_ORDERS,
    { variables: { userId: userId ?? '' }, skip: !userId, fetchPolicy: 'network-only' }
  );
  const { revocable, revoked } = useMemo(() => {
    const orders = data?.Order ?? [];
    const now = new Date();
    return {
      revocable: orders.filter((order) =>
        isRevocable(order, {
          sessions: [...(order.Course?.Sessions ?? []), ...(order.Course?.Program?.Sessions ?? [])],
          now,
        })
      ),
      revoked: orders.filter((order) => order.revokedAt),
    };
  }, [data]);
  return { revocable, revoked, loading, error, refetch };
};
