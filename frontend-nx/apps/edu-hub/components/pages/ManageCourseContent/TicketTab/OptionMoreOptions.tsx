import { FC, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdExpandLess, MdExpandMore } from 'react-icons/md';

import { TicketOptionRow } from '../../../../helpers/ticket';

/** What an option saves at once when changed under "More options". */
export interface OptionSettings {
  vat: string;
  hidden: boolean;
  /** Ids of the tiers or add-ons this add-on is offered with; empty = always. */
  onlyWith: number[];
}

const VAT_CHOICES = ['org', '19', '7', '0'] as const;

/** Places taken by an option: it can only be hidden, not deleted, and price changes apply to new buyers. */
export const takenOf = (option: TicketOptionRow) => (option.soldCount ?? 0) + (option.inCheckoutCount ?? 0);

/** The stored condition as option ids. */
export const onlyWithIds = (option: TicketOptionRow): number[] =>
  Array.isArray(option.onlyWith) ? option.onlyWith.map(Number).filter(Number.isInteger) : [];

/** Sold, in checkout and left of an option (ADR 0010), once it has a capacity or a buyer. */
export const OptionCounts: FC<{ option: TicketOptionRow }> = ({ option }) => {
  const t = useTranslations('manageCourse.ticket');
  const sold = option.soldCount ?? 0;
  const inCheckout = option.inCheckoutCount ?? 0;
  if (option.capacity === null && sold + inCheckout === 0) return null;
  const parts = [t('count_sold', { count: sold }), t('count_in_checkout', { count: inCheckout })];
  if (option.capacity !== null) parts.push(t('count_left', { count: Math.max(0, option.capacity - sold - inCheckout) }));
  return <p className="mt-2 text-xs text-label-secondary">{parts.join(' · ')}</p>;
};

interface Props {
  option: TicketOptionRow;
  tiers: TicketOptionRow[];
  addons: TicketOptionRow[];
  onDescriptionChange: (text: string) => void;
  /** The description lost focus: save it. */
  onCommit: () => void;
  onSettingsChange: (change: Partial<OptionSettings>) => void;
}

/**
 * "More options" of a tier or add-on (ADR 0010): info for buyers, VAT, "only with" (add-ons) and
 * hidden. Closed by default so the list stays short.
 */
export const OptionMoreOptions: FC<Props> = ({ option, tiers, addons, onDescriptionChange, onCommit, onSettingsChange }) => {
  const t = useTranslations('manageCourse.ticket');
  const [open, setOpen] = useState(false);
  const id = useId();
  const name = option.name || t('unnamed_tier');
  const taken = takenOf(option);
  const onlyWith = onlyWithIds(option);
  // Conditions are one level: an add-on may depend on tiers and on add-ons without a condition.
  const conditionChoices = [
    ...tiers,
    ...addons.filter((a) => a.id !== option.id && onlyWithIds(a).length === 0),
  ];

  const toggleCondition = (choiceId: number, on: boolean) =>
    onSettingsChange({ onlyWith: on ? [...onlyWith, choiceId] : onlyWith.filter((x) => x !== choiceId) });

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t('more_options_for', { name })}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 text-sm text-label-secondary hover:text-label-primary"
      >
        {open ? <MdExpandLess /> : <MdExpandMore />}
        {t('more_options')}
      </button>
      {open && (
        <div id={id} className="mt-2 space-y-3 border-l border-border-primary pl-3 text-sm">
          {taken > 0 && <p className="text-label-secondary">{t('bought_price_note', { count: taken })}</p>}
          <label className="block">
            <span className="mb-1 block">{t('info_for_buyers')}</span>
            <textarea
              className="w-full rounded border border-border-primary bg-transparent px-2 py-1 text-sm text-label-primary focus:border-brand focus:outline-none"
              rows={2}
              value={option.description}
              placeholder={t('info_for_buyers_placeholder')}
              onChange={(e) => onDescriptionChange(e.target.value)}
              onBlur={onCommit}
            />
          </label>
          <label className="flex items-center gap-2">
            <span>{t('vat_label')}</span>
            <select
              className="rounded border border-border-primary bg-bg-card px-2 py-1 text-sm text-label-primary"
              value={option.vat}
              onChange={(e) => onSettingsChange({ vat: e.target.value })}
            >
              {VAT_CHOICES.map((vat) => (
                <option key={vat} value={vat}>
                  {t(`vat.${vat}`)}
                </option>
              ))}
            </select>
          </label>
          {option.kind === 'ADDON' && (
            <fieldset>
              <legend className="mb-1">{t('only_with_label')}</legend>
              <p className="mb-1 text-xs text-label-secondary">{t('only_with_hint')}</p>
              {conditionChoices.map((choice) => (
                <label key={choice.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={onlyWith.includes(choice.id)}
                    onChange={(e) => toggleCondition(choice.id, e.target.checked)}
                  />
                  {choice.name || t('unnamed_tier')}
                </label>
              ))}
            </fieldset>
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={option.hidden}
              onChange={(e) => onSettingsChange({ hidden: e.target.checked })}
            />
            {t('hidden_label')}
          </label>
        </div>
      )}
    </div>
  );
};
