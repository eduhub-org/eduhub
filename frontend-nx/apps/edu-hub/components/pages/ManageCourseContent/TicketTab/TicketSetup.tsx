import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdArrowDownward, MdArrowUpward, MdCheckCircle, MdDelete } from 'react-icons/md';
import { isPaid, publishProblems, type Problem, type Ticket } from '@opencampus/ticket-rules';

import { Button } from '../../../common/Button';
import AddButton from '../../../common/AddButton';
import { IconButton } from './IconButton';
import { useProgramTypeTranslations } from '../../../../hooks/useProgramTypeTranslations';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { TicketOptionRow, toRulesTicket } from '../../../../helpers/ticket';
import { TicketPurchaseForm } from '../../CourseContent/TicketPurchase/TicketPurchaseForm';
import { QuestionActions, QuestionDraft, QuestionEditor } from './QuestionEditor';

/** A tier being edited: the stored row with the price field's text as typed. */
export interface TierDraft extends TicketOptionRow {
  priceText: string;
  /** The price field holds no valid amount; `price` keeps the last valid one. */
  priceInvalid: boolean;
}

export interface TicketSetupProps {
  tiers: TierDraft[];
  /** The Ticket's other options (add-ons), not edited here yet but part of its checks. */
  otherOptions?: TicketOptionRow[];
  /** The Ticket Questions; their editor shows when `questionActions` is given. */
  questions?: QuestionDraft[];
  questionActions?: QuestionActions;
  maxPerOrder: number;
  published: boolean;
  /** The viewer may publish the course (admins and org admins; instructors may not). */
  canPublish: boolean;
  publishing?: boolean;
  /** Picks "course" or "event" wording for publishing. */
  programType?: string | null;
  onNameChange: (id: number, name: string) => void;
  onPriceChange: (id: number, text: string) => void;
  /** The field lost focus: save what was typed. */
  onCommit: (id: number) => void;
  onFreeConfirmedChange: (id: number, confirmed: boolean) => void;
  onAdd: () => void;
  onRemove: (id: number) => void;
  onMove: (id: number, direction: -1 | 1) => void;
  onPublish: () => void;
}

const inputClasses =
  'rounded border border-border-primary bg-transparent px-2 py-1 text-sm text-label-primary focus:border-brand focus:outline-none';

/**
 * The Ticket tab's layout A (ADR 0010): the tier editor on the left; beside it, staying in view,
 * the checklist, the publish button and a live preview of what buyers choose from. Every edit
 * shows at once on the right; saving is the caller's job.
 */
export const TicketSetup: FC<TicketSetupProps> = (props) => {
  const t = useTranslations('manageCourse.ticket');
  const ticket = toRulesTicket({
    maxPerOrder: props.maxPerOrder,
    TicketOptions: [...props.tiers, ...(props.otherOptions ?? [])],
    TicketQuestions: props.questions ?? [],
  });
  const problems = publishProblems(ticket);
  // A price field holding no valid amount is not saved, so it blocks publishing like a problem.
  const priceInvalid = props.tiers.some((tier) => tier.priceInvalid);
  const [removing, setRemoving] = useState<TierDraft | null>(null);

  return (
    <div className="grid gap-8 text-label-primary lg:grid-cols-[1fr_24rem]">
      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">{t('tiers_heading')}</h2>
          <p className="text-sm text-label-secondary">{t('tiers_hint')}</p>
        </div>
        {props.tiers.map((tier, index) => (
          <TierRow
            key={tier.id}
            tier={tier}
            index={index}
            count={props.tiers.length}
            askFreeConfirmation={isPaid(ticket) && tier.price === 0 && !tier.priceInvalid}
            {...props}
            onRemove={() => setRemoving(tier)}
          />
        ))}
        <AddButton title={t('add_tier')} onClick={props.onAdd} />
        {props.questionActions && (
          <div className="pt-6">
            <QuestionEditor
              questions={props.questions ?? []}
              options={[...props.tiers, ...(props.otherOptions ?? [])]}
              {...props.questionActions}
            />
          </div>
        )}
      </section>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
        <Checklist
          problems={problems}
          options={[...props.tiers, ...(props.otherOptions ?? [])]}
          questions={props.questions ?? []}
        />
        <PublishArea
          programType={props.programType}
          published={props.published}
          canPublish={props.canPublish}
          disabled={problems.length > 0 || priceInvalid || !!props.publishing}
          onPublish={props.onPublish}
        />
        <TicketPreview ticket={ticket} />
      </aside>
      <QuestionConfirmationDialog
        open={removing !== null}
        question={t('delete_tier_question', { name: removing?.name || t('unnamed_tier') })}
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

interface TierRowProps extends TicketSetupProps {
  tier: TierDraft;
  index: number;
  count: number;
  askFreeConfirmation: boolean;
}

const TierRow: FC<TierRowProps> = ({ tier, index, count, askFreeConfirmation, ...on }) => {
  const t = useTranslations('manageCourse.ticket');
  const number = index + 1;
  return (
    <div className="rounded border border-border-primary bg-bg-card p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${inputClasses} min-w-[12rem] flex-1`}
          aria-label={t('tier_name_label', { number })}
          placeholder={t('tier_name_placeholder')}
          value={tier.name}
          onChange={(e) => on.onNameChange(tier.id, e.target.value)}
          onBlur={() => on.onCommit(tier.id)}
        />
        <span className="inline-flex items-center rounded border border-border-primary focus-within:border-brand">
          <input
            className="w-24 bg-transparent px-2 py-1 text-right text-sm text-label-primary focus:outline-none"
            inputMode="decimal"
            aria-label={t('tier_price_label', { number })}
            aria-invalid={tier.priceInvalid}
            value={tier.priceText}
            onChange={(e) => on.onPriceChange(tier.id, e.target.value)}
            onBlur={() => on.onCommit(tier.id)}
          />
          <span className="pr-2 text-sm text-label-secondary">€</span>
        </span>
        <div className="flex items-center gap-1">
          <IconButton label={t('move_up', { number })} disabled={index === 0} onClick={() => on.onMove(tier.id, -1)}>
            <MdArrowUpward />
          </IconButton>
          <IconButton
            label={t('move_down', { number })}
            disabled={index === count - 1}
            onClick={() => on.onMove(tier.id, 1)}
          >
            <MdArrowDownward />
          </IconButton>
          <IconButton label={t('delete_tier', { number })} onClick={() => on.onRemove(tier.id)}>
            <MdDelete />
          </IconButton>
        </div>
      </div>
      {tier.priceInvalid && <p className="mt-1 text-xs text-error">{t('price_invalid')}</p>}
      {askFreeConfirmation && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={tier.freeConfirmed}
            onChange={(e) => on.onFreeConfirmedChange(tier.id, e.target.checked)}
          />
          {t('free_on_purpose')}
        </label>
      )}
    </div>
  );
};

/**
 * The problems as sentences. Options and questions are named by name, or by position while they
 * have none.
 */
const Checklist: FC<{ problems: Problem[]; options: TicketOptionRow[]; questions: QuestionDraft[] }> = ({
  problems,
  options,
  questions,
}) => {
  const t = useTranslations('manageCourse.ticket');
  if (problems.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded border border-brand p-3 text-sm">
        <MdCheckCircle className="text-brand" /> {t('ready_to_publish')}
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
      <p className="font-semibold">{t('problems_heading', { count: problems.length })}</p>
      <ul className="mt-1 list-disc pl-5">
        {problems.map((problem, i) => (
          <li key={i}>{describe(problem)}</li>
        ))}
      </ul>
    </div>
  );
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
 * The buying page as buyers will see it, live (ADR 0010). A tier can be picked to see the summary;
 * continuing is not possible here.
 */
const TicketPreview: FC<{ ticket: Ticket }> = ({ ticket }) => {
  const t = useTranslations('manageCourse.ticket');
  const [tierId, setTierId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const offered = ticket.tiers.some((tier) => !tier.hidden && tier.id === tierId);
  return (
    <div>
      <p className="mb-2 text-xs uppercase tracking-wide text-label-secondary">{t('preview_heading')}</p>
      <div className="rounded-lg border border-dashed border-border-primary p-3" data-testid="ticket-preview">
        {ticket.tiers.some((tier) => !tier.hidden) ? (
          <TicketPurchaseForm
            ticket={ticket}
            tierId={offered ? tierId : null}
            onTierChange={setTierId}
            answers={answers}
            onAnswerChange={(id, answer) => setAnswers((current) => ({ ...current, [id]: answer }))}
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
