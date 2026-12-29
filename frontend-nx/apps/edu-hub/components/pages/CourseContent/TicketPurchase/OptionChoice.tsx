import { FC, useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Option } from '@opencampus/ticket-rules';

import { InfoTip } from '../../../common/InfoTip';
import { formatCents } from '../../../../helpers/ticket';

/** Below this many places an option says "Only N left". */
const FEW_PLACES_LEFT = 5;

/**
 * On a course with selection only that every place is taken. Else "Sold out", or "None left" when
 * earlier people of the Order took the last places (#2337), or "Only N left" when few places
 * remain; nothing for plenty or no limit.
 */
const PlacesLeft: FC<{ left: number | null; goneForAll: boolean; selection: boolean }> = ({
  left,
  goneForAll,
  selection,
}) => {
  const t = useTranslations('course.TicketPurchase');
  if (left === 0) {
    return (
      <span className="rounded bg-fill-disabled px-2 py-0.5 text-xs text-label-secondary">
        {t(selection ? 'places_taken' : goneForAll ? 'sold_out' : 'none_left')}
      </span>
    );
  }
  if (!selection && left !== null && left <= FEW_PLACES_LEFT) {
    return <span className="text-xs font-semibold">{t('only_left', { count: left })}</span>;
  }
  return null;
};

interface OptionChoiceProps {
  option: Option;
  /** Places left for this person; null = no limit. */
  left: number | null;
  /** Nobody can take it any more, whatever else is in the Order. */
  goneForAll: boolean;
  selection: boolean;
  checked: boolean;
  disabled: boolean;
  /** The person's radio group, for a tier; an add-on is a checkbox. */
  radioName?: string;
  onChange: (on: boolean) => void;
}

/**
 * One tier or add-on to choose. A sold-out one stays visible, greyed out, unless it was already
 * chosen. The (i) stands between two labels of the same control, so tapping it chooses nothing.
 */
export const OptionChoice: FC<OptionChoiceProps> = ({
  option,
  left,
  goneForAll,
  selection,
  checked,
  disabled,
  radioName,
  onChange,
}) => {
  const t = useTranslations('course.TicketPurchase');
  const locale = useLocale();
  const id = useId();
  const soldOut = !selection && left === 0 && !checked;
  const cursor = soldOut ? 'cursor-not-allowed' : 'cursor-pointer';
  const price = option.price === 0 ? t('free') : formatCents(option.price, locale);
  return (
    <div className={`flex items-center border-b border-border-primary ${soldOut ? 'opacity-50' : ''}`}>
      <label htmlFor={id} className={`flex min-w-0 items-center gap-3 py-3 ${cursor}`}>
        <input
          id={id}
          type={radioName ? 'radio' : 'checkbox'}
          name={radioName}
          value={option.id}
          checked={checked}
          disabled={soldOut || disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 flex-shrink-0 accent-current"
        />
        <span>
          <span className="font-medium">{option.name}</span>{' '}
          <PlacesLeft left={left} goneForAll={goneForAll} selection={selection} />
        </span>
      </label>
      <InfoTip text={option.description} label={t('more_info', { name: option.name })} />
      <label htmlFor={id} className={`flex-1 whitespace-nowrap py-3 pl-3 text-right ${cursor}`}>
        {radioName ? price : `+ ${price}`}
      </label>
    </div>
  );
};
