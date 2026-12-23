import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { MdCheckCircle } from 'react-icons/md';
import type { Problem } from '@opencampus/ticket-rules';

import { Button } from '../../../common/Button';
import { useProgramTypeTranslations } from '../../../../hooks/useProgramTypeTranslations';
import { problemKey, TicketOptionRow } from '../../../../helpers/ticket';
import { QuestionDraft } from './QuestionEditor';

/**
 * The problems as sentences. Options and questions are named by name, or by position while they
 * have none.
 */
export const Checklist: FC<{
  problems: Problem[];
  options: TicketOptionRow[];
  questions: QuestionDraft[];
  /** A template is never published, so the list speaks of the template instead. */
  template?: boolean;
}> = ({ problems, options, questions, template }) => {
  const t = useTranslations('manageCourse.TicketTab');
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
      return t(`problems.${problemKey(problem.code)}`, { number: index + 1, name: questions[index]?.label || t('unlabelled_question') });
    }
    const option = options.find((o) => String(o.id) === problem.optionId);
    const number = option ? options.filter((o) => o.kind === option.kind).indexOf(option) + 1 : 0;
    return t(`problems.${problemKey(problem.code)}`, { number, name: option?.name ?? '' });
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
export const TemplateNote: FC<{ programType?: string | null }> = ({ programType }) => {
  const t = useProgramTypeTranslations('manageCourse.TicketTab', programType);
  return <p className="text-sm text-label-secondary">{t('template_note')}</p>;
};

/** Publishes the course, or says that it is published or who can do it. */
export const PublishArea: FC<{
  programType?: string | null;
  published: boolean;
  canPublish: boolean;
  disabled: boolean;
  onPublish: () => void;
}> = ({ programType, published, canPublish, disabled, onPublish }) => {
  const t = useProgramTypeTranslations('manageCourse.TicketTab', programType);
  if (published) return <p className="text-sm">{t('published')}</p>;
  if (!canPublish) return <p className="text-sm text-label-secondary">{t('publish_by_admin')}</p>;
  return (
    <Button filled disabled={disabled} onClick={onPublish} title={disabled ? t('publish_disabled_hint') : undefined}>
      {t('publish')}
    </Button>
  );
};
