import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { MdArrowDownward, MdArrowUpward, MdDelete } from 'react-icons/md';

import { IconButton } from './IconButton';
import { inputClasses } from './inputClasses';
import { OptionCounts, OptionMoreOptions, takenOf } from './OptionMoreOptions';
import { OptionDraft, TicketSetupProps } from './types';

interface OptionRowProps extends Omit<TicketSetupProps, 'tiers' | 'addons'> {
  option: OptionDraft;
  index: number;
  count: number;
  tiers: OptionDraft[];
  addons: OptionDraft[];
  askFreeConfirmation: boolean;
}

/** One tier or add-on: name, price, capacity and order, with the rest under "More options". */
export const OptionRow: FC<OptionRowProps> = ({ option, index, count, tiers, addons, askFreeConfirmation, ...on }) => {
  const t = useTranslations('manageCourse.TicketTab');
  const key = option.kind === 'ADDON' ? 'addon' : 'tier';
  const moveKey = option.kind === 'ADDON' ? 'addon_move' : 'move';
  const number = index + 1;
  const taken = takenOf(option);
  return (
    <div className={`rounded border border-border-primary bg-bg-card p-3 ${option.hidden ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${inputClasses} min-w-[12rem] flex-1`}
          aria-label={t(`${key}_name_label`, { number })}
          placeholder={t(`${key}_name_placeholder`)}
          value={option.name}
          onChange={(e) => on.onNameChange(option.id, e.target.value)}
          onBlur={() => on.onCommit(option.id)}
        />
        <span className="inline-flex items-center rounded border border-border-primary focus-within:border-brand">
          <input
            className="w-24 bg-transparent px-2 py-1 text-right text-sm text-label-primary focus:outline-none"
            inputMode="decimal"
            aria-label={t(`${key}_price_label`, { number })}
            aria-invalid={option.priceInvalid}
            value={option.priceText}
            onChange={(e) => on.onPriceChange(option.id, e.target.value)}
            onBlur={() => on.onCommit(option.id)}
          />
          <span className="pr-2 text-sm text-label-secondary">€</span>
        </span>
        <input
          className={`${inputClasses} w-24 text-right`}
          inputMode="numeric"
          aria-label={t('capacity_label', { name: option.name || t('unnamed_tier') })}
          aria-invalid={!!option.capacityInvalid}
          placeholder={t('capacity_placeholder')}
          title={t('capacity_hint')}
          value={option.capacityText ?? (option.capacity === null ? '' : String(option.capacity))}
          onChange={(e) => on.onCapacityChange?.(option.id, e.target.value)}
          onBlur={() => on.onCommit(option.id)}
        />
        <div className="flex items-center gap-1">
          <IconButton
            label={t(`${moveKey}_up`, { number })}
            disabled={index === 0}
            onClick={() => on.onMove(option.id, -1)}
          >
            <MdArrowUpward />
          </IconButton>
          <IconButton
            label={t(`${moveKey}_down`, { number })}
            disabled={index === count - 1}
            onClick={() => on.onMove(option.id, 1)}
          >
            <MdArrowDownward />
          </IconButton>
          <IconButton
            label={taken > 0 ? t('delete_bought_hint') : t(`delete_${key}`, { number })}
            disabled={taken > 0}
            onClick={() => on.onRemove(option.id)}
          >
            <MdDelete />
          </IconButton>
        </div>
      </div>
      {option.priceInvalid && <p className="mt-1 text-xs text-error">{t('price_invalid')}</p>}
      {option.capacityInvalid && <p className="mt-1 text-xs text-error">{t('capacity_invalid')}</p>}
      {!on.template && <OptionCounts option={option} />}
      {askFreeConfirmation && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={option.freeConfirmed}
            onChange={(e) => on.onFreeConfirmedChange(option.id, e.target.checked)}
          />
          {t('free_on_purpose')}
        </label>
      )}
      <OptionMoreOptions
        option={option}
        tiers={tiers}
        addons={addons}
        onDescriptionChange={(text) => on.onDescriptionChange?.(option.id, text)}
        onCommit={() => on.onCommit(option.id)}
        onSettingsChange={(change) => on.onSettingsChange?.(option.id, change)}
      />
    </div>
  );
};
