import { FC } from 'react';
import { useTranslations } from 'next-intl';

import { inputClasses } from './inputClasses';

/** Whether a most-Tickets-per-Order can be stored: a whole number of at least 1. */
export const validMaxPerOrder = (value: number) => Number.isInteger(value) && value >= 1;

/** "More options" of the whole Ticket (#2337): how many Tickets one Order may hold. */
export const OrderOptions: FC<{ maxPerOrder: number; onChange: (value: number) => void; onCommit?: () => void }> = ({
  maxPerOrder,
  onChange,
  onCommit,
}) => {
  const t = useTranslations('manageCourse.TicketTab');
  const invalid = !validMaxPerOrder(maxPerOrder);
  return (
    <details className="rounded border border-border-primary p-3" open={invalid || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">{t('order_options')}</summary>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {t('max_per_order_label')}
        <input
          type="number"
          min={1}
          step={1}
          className={`${inputClasses} w-20 text-right`}
          aria-invalid={invalid}
          value={Number.isNaN(maxPerOrder) ? '' : maxPerOrder}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
          onBlur={() => onCommit?.()}
        />
      </label>
      {invalid ? (
        <p className="mt-1 text-xs text-error">{t('max_per_order_invalid')}</p>
      ) : (
        <p className="mt-1 text-xs text-label-secondary">{t('max_per_order_hint')}</p>
      )}
    </details>
  );
};
