import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdArrowDownward, MdArrowUpward, MdDelete } from 'react-icons/md';

import AddButton from '../../../common/AddButton';
import { IconButton } from './IconButton';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { TicketOptionRow, TicketQuestionRow } from '../../../../helpers/ticket';
import { TicketQuestionType_enum } from '../../../../__generated__/globalTypes';

/** A question being edited: the stored row with the choices field's text as typed. */
export interface QuestionDraft extends TicketQuestionRow {
  /** One answer to pick from per line. */
  choicesText: string;
}

/** What the Ticket tab does with the questions; `TicketSetup` shows the editor when given these. */
export interface QuestionActions {
  /** Only a saved Ticket (one with a tier) can hold questions. */
  canAdd: boolean;
  /** Changes the draft only; `onCommit` saves it (text fields, on leaving them). */
  onChange: (id: number, change: Partial<QuestionDraft>) => void;
  onCommit: (id: number) => void;
  /** Changes and saves at once (type, required, condition). */
  onSet: (id: number, change: Partial<QuestionDraft>) => void;
  onAdd: () => void;
  onRemove: (id: number) => void;
  onMove: (id: number, direction: -1 | 1) => void;
}

/** The choices a choices text stands for: one per line, without blanks. */
export const choicesFromText = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

export const QUESTION_TYPES = [
  TicketQuestionType_enum.SHORT,
  TicketQuestionType_enum.LONG,
  TicketQuestionType_enum.SINGLE,
  TicketQuestionType_enum.MULTI,
  TicketQuestionType_enum.CHECKBOX,
];

const hasChoices = (type: string) => type === TicketQuestionType_enum.SINGLE || type === TicketQuestionType_enum.MULTI;

const inputClasses =
  'rounded border border-border-primary bg-transparent px-2 py-1 text-sm text-label-primary focus:border-brand focus:outline-none';

interface QuestionEditorProps extends QuestionActions {
  questions: QuestionDraft[];
  /** The tiers and add-ons a question can be limited to. */
  options: TicketOptionRow[];
}

/**
 * The Ticket Questions on the Ticket tab (ADR 0010, #2336): text, type, choices, required and
 * "only with" certain tiers or add-ons. Presentational; saving is the caller's.
 */
export const QuestionEditor: FC<QuestionEditorProps> = ({ questions, options, ...on }) => {
  const t = useTranslations('manageCourse.ticket');
  const [removing, setRemoving] = useState<QuestionDraft | null>(null);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-semibold">{t('questions_heading')}</h2>
        <p className="text-sm text-label-secondary">{t('questions_hint')}</p>
      </div>
      {questions.map((question, index) => (
        <QuestionRow
          key={question.id}
          question={question}
          number={index + 1}
          count={questions.length}
          options={options}
          {...on}
          onRemove={() => setRemoving(question)}
        />
      ))}
      {on.canAdd ? (
        <AddButton title={t('add_question')} onClick={on.onAdd} />
      ) : (
        <p className="text-sm text-label-secondary">{t('questions_need_tier')}</p>
      )}
      <QuestionConfirmationDialog
        open={removing !== null}
        question={t('delete_question_question', { name: removing?.label || t('unlabelled_question') })}
        confirmationText={t('delete_question_confirm')}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) on.onRemove(removing.id);
          setRemoving(null);
        }}
      />
    </section>
  );
};

interface QuestionRowProps extends Omit<QuestionActions, 'onRemove'> {
  question: QuestionDraft;
  number: number;
  count: number;
  options: TicketOptionRow[];
  onRemove: () => void;
}

const QuestionRow: FC<QuestionRowProps> = ({ question, number, count, options, ...on }) => {
  const t = useTranslations('manageCourse.ticket');
  const onlyWith = Array.isArray(question.onlyWith) ? question.onlyWith.map(Number) : [];
  const toggleCondition = (id: number, checked: boolean) =>
    on.onSet(question.id, { onlyWith: checked ? [...onlyWith, id] : onlyWith.filter((x) => x !== id) });
  // Hidden or deleted options can still be conditions already set: listed so they can be removed.
  const conditionOptions = [
    ...options.filter((o) => !o.hidden || onlyWith.includes(o.id)).map((o) => ({ id: o.id, name: o.name || t('unnamed_tier') })),
    ...onlyWith.filter((id) => !options.some((o) => o.id === id)).map((id) => ({ id, name: t('deleted_option') })),
  ];

  return (
    <div className="space-y-2 rounded border border-border-primary bg-bg-card p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${inputClasses} min-w-[12rem] flex-1`}
          aria-label={t('question_label_label', { number })}
          placeholder={t('question_label_placeholder')}
          value={question.label}
          onChange={(e) => on.onChange(question.id, { label: e.target.value })}
          onBlur={() => on.onCommit(question.id)}
        />
        <select
          className={inputClasses}
          aria-label={t('question_type_label', { number })}
          value={question.type}
          onChange={(e) => on.onSet(question.id, { type: e.target.value })}
        >
          {QUESTION_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`question_types.${type}`)}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <IconButton label={t('move_question_up', { number })} disabled={number === 1} onClick={() => on.onMove(question.id, -1)}>
            <MdArrowUpward />
          </IconButton>
          <IconButton
            label={t('move_question_down', { number })}
            disabled={number === count}
            onClick={() => on.onMove(question.id, 1)}
          >
            <MdArrowDownward />
          </IconButton>
          <IconButton label={t('delete_question', { number })} onClick={on.onRemove}>
            <MdDelete />
          </IconButton>
        </div>
      </div>

      {hasChoices(question.type) && (
        <label className="block text-sm">
          <span className="text-label-secondary">{t('question_choices_label')}</span>
          <textarea
            className={`${inputClasses} mt-1 block w-full`}
            rows={3}
            value={question.choicesText}
            onChange={(e) =>
              on.onChange(question.id, { choicesText: e.target.value, choices: choicesFromText(e.target.value) })
            }
            onBlur={() => on.onCommit(question.id)}
          />
        </label>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={question.required}
            onChange={(e) => on.onSet(question.id, { required: e.target.checked })}
          />
          {question.type === TicketQuestionType_enum.CHECKBOX ? t('question_required_checkbox') : t('question_required')}
        </label>
        {conditionOptions.length > 0 && (
          <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <legend className="float-left mr-2 text-label-secondary">{t('question_only_with')}</legend>
            {conditionOptions.map((option) => (
              <label key={option.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={onlyWith.includes(option.id)}
                  onChange={(e) => toggleCondition(option.id, e.target.checked)}
                />
                {option.name}
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </div>
  );
};
