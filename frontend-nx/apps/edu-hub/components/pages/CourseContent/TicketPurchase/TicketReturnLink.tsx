import { FC } from 'react';
import { useRouter } from 'next/router';
import { useTranslations } from 'next-intl';
import { Button } from '@mui/material';

import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useIsLoggedIn } from '../../../../hooks/authentication';
import { TICKET_ORDER } from '../../../../queries/ticket';
import { TicketOrder, TicketOrderVariables } from '../../../../queries/__generated__/TicketOrder';

/**
 * "Back to {site}" after a Ticket checkout, for a buyer who came from another site (ADR 0015).
 * The address is the one buyTicket kept on the Order, which it only does for origins the Program
 * registered; nothing from the URL itself is followed.
 */
export const TicketReturnLink: FC = () => {
  const router = useRouter();
  const t = useTranslations('course.TicketPurchase');
  const isLoggedIn = useIsLoggedIn();
  const orderId = Number.parseInt(String(router.query.order ?? ''), 10);
  const { data } = useRoleQuery<TicketOrder, TicketOrderVariables>(TICKET_ORDER, {
    variables: { orderId },
    skip: !isLoggedIn || !Number.isInteger(orderId),
  });

  const returnUrl = data?.Order_by_pk?.returnUrl;
  if (!returnUrl) return null;
  return (
    <Button variant="outlined" href={returnUrl}>
      {t('back_to_site', { site: new URL(returnUrl).host })}
    </Button>
  );
};
