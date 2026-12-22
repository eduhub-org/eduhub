import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdArrowDownward, MdArrowUpward, MdCheckCircle, MdDelete } from 'react-icons/md';
import { isPaid, publishProblems, tidy, type Problem, type Ticket } from '@opencampus/ticket-rules';

import { Button } from '../../../common/Button';
import AddButton from '../../../common/AddButton';
import { IconButton } from './IconButton';
import { useProgramTypeTranslations } from '../../../../hooks/useProgramTypeTranslations';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { TicketOptionRow, toRulesTicket } from '../../../../helpers/ticket';
import { TicketPurchaseForm } from '../../CourseContent/TicketPurchase/TicketPurchaseForm';
import { OptionCounts, OptionMoreOptions, OptionSettings, takenOf } from './OptionMoreOptions';
import { QuestionActions, QuestionDraft, QuestionEditor } from './QuestionEditor';

/** A tier or add-on being edited: the stored row with the price and capacity fields' text as typed. */
export interface OptionDraft extends TicketOptionRow {
  priceText: string;
  /** The price field holds no valid amount; `price` keeps the last valid one. */
  priceInvalid: boolean;
  /** Empty = unlimited. */
  capacityText?: string;
  /** The capacity field holds no whole number; `capacity` keeps the last valid one. */
  capacityInvalid?: boolean;
}

export type OptionKind = 'TIER' | 'ADDON';

export interface TicketSetupProps {
  tiers: OptionDraft[];
  addons?: OptionDraft[];
  /** The Ticket Questions; their editor shows when `questionActions` is given. */
  questions?: QuestionDraft[];
  questionActions?: QuestionActions;
  maxPerOrder: number;
  /** A Program's Ticket Template (#2340): no counts and no publishing, a note on copying instead. */
  template?: boolean;
  published: boolean;
  /** The viewer may publish the course (admins and org admins; instructors may not). */
  canPublish: boolean;
  publishing?: boolean;
  /** Picks "course" or "event" wording for publishing. */
  programType?: string | null;
  onNameChange: (id: number, name: string) => void;
  onPriceChange: (id: number, text: string) => void;
  onCapacityChange?: (id: number, text: string) => void;
  onDescriptionChange?: (id: number, description: string) => void;
  /** A field lost focus: save what was typed. */
  onCommit: (id: number) => void;
  onFreeConfirmedChange: (id: number, confirmed: boolean) => void;
  /** VAT, condition or hidden changed: saved at once. */
  onSettingsChange?: (id: number, change: Partial<OptionSettings>) => void;
  onAdd: (kind: OptionKind) => void;
  onRemove: (id: number) => void;
  onMove: (id: number, direction: -1 | 1) => void;
  onPublish: () => void;
  /** The most Tickets per Order, under "More options" (#2337); absent while there is no Ticket yet. */
  onMaxPerOrderChange?: (maxPerOrder: number) => void;
  /** The field lost focus: save the maximum. */
  onMaxPerOrderCommit?: () => void;
  /** People apply and are chosen (#2361): the preview shows the page as applicants see it. */
  selection?: boolean;
}

const inputClasses =
  'rounded border border-border-primary bg-transparent px-2 py-1 text-sm text-label-primary focus:border-brand focus:outline-none';

/**
 * The Ticket tab's layout A (ADR 0015): the tier and add-on editor on the left; beside it, staying
 * in view, the checklist, the publish button and a live preview of what buyers choose from. Every
 * edit shows at once on the right; saving is the caller's job.
 */
export const TicketSetup: FC<TicketSetupProps> = (props) => {
  const t = useTranslations('manageCourse.ticket');
  const addons = props.addons ?? [];
  const options = [...props.tiers, ...addons];
  const ticket = toRulesTicket({
    maxPerOrder: props.maxPerOrder,
    TicketOptions: options,
    TicketQuestions: props.questions ?? [],
  });
  const problems = publishProblems(ticket);
  // A field holding no valid value is not saved, so it blocks publishing like a problem.
  const fieldInvalid = options.some((o) => o.priceInvalid || o.capacityInvalid);
  const [removing, setRemoving] = useState<OptionDraft | null>(null);
  const removingKey = removing?.kind === 'ADDON' ? 'addon' : 'tier';

  const section = (kind: OptionKind, list: OptionDraft[]) => {
    const key = kind === 'ADDON' ? 'addon' : 'tier';
    return (
      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">{t(`${key}s_heading`)}</h2>
          <p className="text-sm text-label-secondary">{t(`${key}s_hint`)}</p>
        </div>
        {list.map((option, index) => (
          <OptionRow
            {...props}
            key={option.id}
            option={option}
            index={index}
            count={list.length}
            tiers={props.tiers}
            addons={addons}
            askFreeConfirmation={
              kind === 'TIER' && isPaid(ticket) && option.price === 0 && !option.priceInvalid
            }
            onRemove={() => setRemoving(option)}
          />
        ))}
        <AddButton title={t(`add_${key}`)} onClick={() => props.onAdd(kind)} />
      </section>
    );
  };

  return (
    <div className="grid gap-8 text-label-primary lg:grid-cols-[1fr_24rem]">
      <div className="space-y-10">
        {section('TIER', props.tiers)}
        {section('ADDON', addons)}
        {props.questionActions && (
          <QuestionEditor questions={props.questions ?? []} options={options} {...props.questionActions} />
        )}
        {props.onMaxPerOrderChange && (
          <OrderOptions
            maxPerOrder={props.maxPerOrder}
            onChange={props.onMaxPerOrderChange}
            onCommit={props.onMaxPerOrderCommit}
          />
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
        <Checklist
          problems={problems}
          options={options}
          questions={props.questions ?? []}
          template={props.template}
        />
        {props.template ? (
          <TemplateNote programType={props.programType} />
        ) : (
          <PublishArea
            programType={props.programType}
            published={props.published}
            canPublish={props.canPublish}
            disabled={problems.length > 0 || fieldInvalid || !!props.publishing}
            onPublish={props.onPublish}
          />
        )}
        <TicketPreview ticket={ticket} selection={props.selection} />
      </aside>
      <QuestionConfirmationDialog
        open={removing !== null}
        question={t(`delete_${removingKey}_question`, { name: removing?.name || t('unnamed_tier') })}
        confirmationText={t('delete_tier_confirm')}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) props.onRemove(removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
};

interface OptionRowProps extends Omit<TicketSetupProps, 'tiers' | 'addons'> {
  option: OptionDraft;
  index: number;
  count: number;
  tiers: OptionDraft[];
  addons: OptionDraft[];
  askFreeConfirmation: boolean;
}

const OptionRow: FC<OptionRowProps> = ({ option, index, count, tiers, addons, askFreeConfirmation, ...on }) => {
  const t = useTranslations('manageCourse.ticket');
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

/** Whether a most-Tickets-per-Order can be stored: a whole number of at least 1. */
export const validMaxPerOrder = (value: number) => Number.isInteger(value) && value >= 1;

/** "More options" of the whole Ticket (#2337): how many Tickets one Order may hold. */
const OrderOptions: FC<{ maxPerOrder: number; onChange: (value: number) => void; onCommit?: () => void }> = ({
  maxPerOrder,
  onChange,
  onCommit,
}) => {
  const t = useTranslations('manageCourse.ticket');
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

/**
 * The problems as sentences. Options and questions are named by name, or by position while they
 * have none.
 */
const Checklist: FC<{
  problems: Problem[];
  options: TicketOptionRow[];
  questions: QuestionDraft[];
  /** A template is never published, so the list speaks of the template instead. */
  template?: boolean;
}> = ({ problems, options, questions, template }) => {
  const t = useTranslations('manageCourse.ticket');
  if (problems.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded border border-brand p-3 text-sm">
        <MdCheckCircle className="text-brand" /> {t(template ? 'template_ready' : 'ready_to_publish')}
      </p>
    );
  }
  const describe = (problem: Problem) => {
    if (problem.questionId) {
      const index = questions.findIndex((q) => String(q.id) === problem.questionId);
      return t(`problems.${problem.code}`, { number: index + 1, name: questions[index]?.label || t('unlabelled_question') });
    }
    const option = options.find((o) => String(o.id) === problem.optionId);
    const number = option ? options.filter((o) => o.kind === option.kind).indexOf(option) + 1 : 0;
    return t(`problems.${problem.code}`, { number, name: option?.name ?? '' });
  };
  return (
    <div className="rounded border border-warning p-3 text-sm" role="status">
      <p className="font-semibold">
        {t(template ? 'template_problems_heading' : 'problems_heading', { count: problems.length })}
      </p>
      <ul className="mt-1 list-disc pl-5">
        {problems.map((problem, i) => (
          <li key={i}>{describe(problem)}</li>
        ))}
      </ul>
    </div>
  );
};

/** Where a Program's Ticket Template goes (#2340), worded for the program's type. */
const TemplateNote: FC<{ programType?: string | null }> = ({ programType }) => {
  const t = useProgramTypeTranslations('manageCourse.ticket', programType);
  return <p className="text-sm text-label-secondary">{t('template_note')}</p>;
};

const PublishArea: FC<{
  programType?: string | null;
  published: boolean;
  canPublish: boolean;
  disabled: boolean;
  onPublish: () => void;
}> = ({ programType, published, canPublish, disabled, onPublish }) => {
  const t = useProgramTypeTranslations('manageCourse.ticket', programType);
  if (published) return <p className="text-sm">{t('published')}</p>;
  if (!canPublish) return <p className="text-sm text-label-secondary">{t('publish_by_admin')}</p>;
  return (
    <Button filled disabled={disabled} onClick={onPublish} title={disabled ? t('publish_disabled_hint') : undefined}>
      {t('publish')}
    </Button>
  );
};

/**
 * The buying page as buyers will see it, live (ADR 0015). A tier and add-ons can be picked to see
 * the summary; continuing is not possible here.
 */
const TicketPreview: FC<{ ticket: Ticket; selection?: boolean }> = ({ ticket, selection }) => {
  const t = useTranslations('manageCourse.ticket');
  const [tierId, setTierId] = useState<string | null>(null);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  // What still fits the Ticket as edited: an option may have been hidden or deleted meanwhile.
  const choice = tidy(ticket, { tierId, addonIds, answers, name: '', email: '' });
  return (
    <div>
      <p className="mb-2 text-xs uppercase tracking-wide text-label-secondary">{t('preview_heading')}</p>
      <div className="rounded-lg border border-dashed border-border-primary p-3" data-testid="ticket-preview">
        {ticket.tiers.some((tier) => !tier.hidden) ? (
          <TicketPurchaseForm
            ticket={ticket}
            tierId={choice.tierId}
            onTierChange={setTierId}
            addonIds={choice.addonIds}
            onAddonsChange={setAddonIds}
            answers={answers}
            onAnswerChange={(id, answer) => setAnswers((current) => ({ ...current, [id]: answer }))}
            selection={selection}
            account="preview"
            termsAccepted={false}
            layout="stacked"
          />
        ) : (
          <p className="text-sm text-label-secondary">{t('preview_empty')}</p>
        )}
      </div>
    </div>
  );
};
