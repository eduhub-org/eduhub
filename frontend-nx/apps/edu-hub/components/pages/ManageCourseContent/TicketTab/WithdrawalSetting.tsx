import { FC, useId } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Whether consumers can withdraw within 14 days (#2358). `value` is what applies now; null on a paid
 * event nobody has chosen for, which cannot be published until then.
 */
export const WithdrawalSetting: FC<{ value: boolean | null; onChange?: (value: boolean) => void }> = ({
  value,
  onChange,
}) => {
  const t = useTranslations('manageCourse.TicketTab');
  const name = useId();
  const choice = (choiceValue: boolean, key: string) => (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="radio"
        name={name}
        checked={value === choiceValue}
        disabled={!onChange}
        onChange={() => onChange?.(choiceValue)}
        className="mt-1 h-4 w-4 flex-shrink-0"
      />
      <span>
        {t(key)}
        <span className="block text-xs text-label-secondary">{t(`${key}_hint`)}</span>
      </span>
    </label>
  );
  return (
    <fieldset className="space-y-3">
      <legend className="text-xl font-semibold">{t('withdrawal_heading')}</legend>
      <p className="text-sm text-label-secondary">{t('withdrawal_hint')}</p>
      {choice(true, 'withdrawal_applies')}
      {choice(false, 'withdrawal_none')}
    </fieldset>
  );
};
