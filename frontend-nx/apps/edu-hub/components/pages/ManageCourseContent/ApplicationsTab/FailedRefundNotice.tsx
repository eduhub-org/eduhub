import { FC } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { formatCents } from '../../../../helpers/ticket';
import { Warning } from './AcceptanceNotices';

/**
 * Money that was to go back to this person and did not (issue #2368), of any of their Orders. What
 * EduHub can refund is tried again here; a refund whose credit note is issued already counts as
 * settled, and the organizers pay it back another way.
 */
export const FailedRefundNotice: FC<{
  /** All failed refunds of the registration, in cents, and those of them that can be tried again. */
  failedAmount: number | null;
  retryAmount: number | null;
  onRetry?: () => void;
  isRetrying: boolean;
}> = ({ failedAmount, retryAmount, onRetry, isRetrying }) => {
  const t = useTranslations('manageCourse');
  const locale = useLocale();
  if (!failedAmount) return null;
  const settledAmount = failedAmount - (retryAmount ?? 0);

  return (
    <div className="space-y-3 border-b border-table-divider px-4 py-4 text-sm md:px-6">
      {!!retryAmount && (
        <>
          <Warning>{t('failed_refund.notice', { amount: formatCents(retryAmount, locale) })}</Warning>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isRetrying}
              className="flex min-h-11 items-center justify-center rounded-lg border border-label-primary bg-label-primary px-4 text-sm font-semibold text-fill-primary hover:opacity-90 disabled:opacity-50"
            >
              {t('failed_refund.retry')}
            </button>
          )}
        </>
      )}
      {settledAmount > 0 && (
        <Warning>{t('failed_refund.settle_by_hand', { amount: formatCents(settledAmount, locale) })}</Warning>
      )}
    </div>
  );
};
