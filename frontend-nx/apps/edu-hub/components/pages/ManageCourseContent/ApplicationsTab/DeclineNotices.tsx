import { FC } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { formatCents } from '../../../../helpers/ticket';
import { EnrollmentRefunds_enrollmentRefunds_refunds } from '../../../../queries/__generated__/EnrollmentRefunds';
import { Warning } from './AcceptanceNotices';

/** What declining costs the organizer: the total refunded, who has to wait, and that it is final. */
export const DeclineNotices: FC<{
  /** Those of the people who are declined now, or whose refund is tried again. */
  refunds: EnrollmentRefunds_enrollmentRefunds_refunds[];
  /** Left out: their direct debit is still being collected. */
  notCollectedCount: number;
}> = ({ refunds, notCollectedCount }) => {
  const t = useTranslations('manageCourse');
  const locale = useLocale();
  const total = refunds.filter((r) => r.refundable).reduce((sum, r) => sum + r.amount, 0);

  return (
    <>
      {refunds.length > 0 && (
        <>
          <p className="font-semibold">
            {total > 0
              ? t('bulk_actions.decline_refund_total', { amount: formatCents(total, locale) })
              : t('bulk_actions.decline_refund_nothing')}
          </p>
          <Warning>{t('bulk_actions.decline_final')}</Warning>
        </>
      )}
      {notCollectedCount > 0 && (
        <Warning>{t('bulk_actions.decline_not_collected', { count: notCollectedCount })}</Warning>
      )}
    </>
  );
};
