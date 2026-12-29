import { FC } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useOwnWithdrawalOrders } from '../../WithdrawalContent/useOwnWithdrawalOrders';

/**
 * The way to the withdrawal function (Widerruf, #2358) from the course it is about, as long as the
 * viewer can withdraw from an Order there. Also for a buyer who takes no place themself.
 */
export const CourseWithdrawalLink: FC<{ courseId: number }> = ({ courseId }) => {
  const t = useTranslations('contractWithdrawal');
  const { revocable } = useOwnWithdrawalOrders();
  if (!revocable.some((order) => order.courseId === courseId)) return null;
  return (
    <p className="mt-3 text-center text-sm">
      <Link href="/withdrawal" className="underline">
        {t('withdraw')}
      </Link>
    </p>
  );
};
