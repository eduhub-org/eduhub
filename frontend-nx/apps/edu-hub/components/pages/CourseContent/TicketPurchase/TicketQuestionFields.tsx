import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { choicesOf, type Question } from '@opencampus/ticket-rules';

export interface TicketQuestionFieldsProps {
  /** The questions this person is asked (`visibleQuestions`), in order. */
  questions: Question[];
  /** Answers by question id: text, a choice, a list of choices or a tick. */
  answers: Record<string, unknown>;
  onAnswerChange?: (questionId: string, answer: unknown) => void;
  /** Keeps field ids apart when several people of one Order are asked the same questions (#2337). */
  idPrefix?: string;
}

const inputClasses =
  'w-full rounded border border-border-primary bg-transparent px-3 py-2 text-sm text-label-primary focus:border-brand focus:outline-none disabled:opacity-60';

/**
 * The Ticket Questions of one person on the buying page (ADR 0015, #2336): a field per question,
 * of the question's type. Presentational: what counts as missing is the rules module's.
 */
export const TicketQuestionFields: FC<TicketQuestionFieldsProps> = ({
  questions,
  answers,
  onAnswerChange,
  idPrefix = 'ticket-question',
}) => {
  const t = useTranslations('course.TicketPurchase');
  const disabled = !onAnswerChange;
  const change = (id: string, answer: unknown) => onAnswerChange?.(id, answer);

  return (
    <div className="space-y-4">
      {questions.map((question) => {
        const fieldId = `${idPrefix}-${question.id}`;
        const answer = answers[question.id];
        const label = (
          <>
            {question.label}
            {question.required && (
              <span className="text-label-secondary" aria-hidden>
                {' '}
                *
              </span>
            )}
          </>
        );

        if (question.type === 'checkbox') {
          return (
            <label key={question.id} className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={answer === true}
                required={question.required}
                disabled={disabled}
                onChange={(e) => change(question.id, e.target.checked)}
                className="mt-1 h-4 w-4 flex-shrink-0"
              />
              <span>{label}</span>
            </label>
          );
        }

        if (question.type === 'single' || question.type === 'multi') {
          const choices = choicesOf(question);
          // A choice the organizer has since removed can't be seen, so it can't stay chosen either.
          const chosen = question.type === 'multi' ? (Array.isArray(answer) ? answer : []).filter((c) => choices.includes(c)) : [answer];
          return (
            <fieldset key={question.id}>
              <legend className="mb-1 text-sm font-medium">{label}</legend>
              {question.type === 'multi' && <p className="mb-1 text-xs text-label-secondary">{t('pick_several')}</p>}
              {choices.map((choice) => (
                <label key={choice} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                  <input
                    type={question.type === 'single' ? 'radio' : 'checkbox'}
                    name={fieldId}
                    value={choice}
                    checked={chosen.includes(choice)}
                    disabled={disabled}
                    onChange={(e) =>
                      question.type === 'single'
                        ? change(question.id, choice)
                        : change(
                            question.id,
                            e.target.checked ? [...chosen, choice] : chosen.filter((c) => c !== choice)
                          )
                    }
                    className="h-4 w-4 flex-shrink-0 accent-current"
                  />
                  {choice}
                </label>
              ))}
            </fieldset>
          );
        }

        const text = typeof answer === 'string' ? answer : '';
        return (
          <div key={question.id}>
            <label htmlFor={fieldId} className="mb-1 block text-sm font-medium">
              {label}
            </label>
            {question.type === 'long' ? (
              <textarea
                id={fieldId}
                rows={3}
                value={text}
                required={question.required}
                disabled={disabled}
                onChange={(e) => change(question.id, e.target.value)}
                className={inputClasses}
              />
            ) : (
              <input
                id={fieldId}
                type="text"
                value={text}
                required={question.required}
                disabled={disabled}
                onChange={(e) => change(question.id, e.target.value)}
                className={inputClasses}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
