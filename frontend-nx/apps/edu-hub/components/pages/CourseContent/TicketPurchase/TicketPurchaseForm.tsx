import { FC } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import {
  buyerOnlyOrder,
  orderProblems,
  orderTotal,
  placesLeftFor,
  visibleQuestions,
  type Ticket,
} from '@opencampus/ticket-rules';

import { InfoTip } from '../../../common/InfoTip';
import { Button } from '../../../common/Button';
import { formatCents } from '../../../../helpers/ticket';
import { TicketQuestionFields } from './TicketQuestionFields';

/** Below this many places an option says "Only N left". */
const FEW_PLACES_LEFT = 5;

export interface TicketPurchaseFormProps {
  ticket: Ticket;
  tierId: string | null;
  onTierChange?: (tierId: string) => void;
  /** Answers to the Ticket Questions by question id. */
  answers?: Record<string, unknown>;
  onAnswerChange?: (questionId: string, answer: unknown) => void;
  /** A visitor logs in first; `preview` is the Ticket tab's view, which cannot be submitted. */
  account: 'loggedOut' | 'loggedIn' | 'preview';
  termsAccepted: boolean;
  onTermsChange?: (accepted: boolean) => void;
  onContinue?: () => void;
  busy?: boolean;
  /** Why buyTicket refused (its messageKey). */
  errorKey?: string | null;
  /** `stacked` puts the summary under the tiers at every width, e.g. in the Ticket tab's narrow preview. */
  layout?: 'wide' | 'stacked';
}

/**
 * The buying page (ADR 0010, variant D): the tiers under "Ticket", with the order summary beside
 * them. Presentational: what is chosen and what happens on Continue is the caller's. Shown in the
 * course page's dialog, on /course/{id}/ticket and as the Ticket tab's preview.
 */
export const TicketPurchaseForm: FC<TicketPurchaseFormProps> = ({
  ticket,
  tierId,
  onTierChange,
  answers = {},
  onAnswerChange,
  account,
  termsAccepted,
  onTermsChange,
  onContinue,
  busy = false,
  errorKey,
  layout = 'wide',
}) => {
  const t = useTranslations('ticketPurchase');
  const tCourse = useTranslations('course');
  const locale = useLocale();
  const order = buyerOnlyOrder(tierId, answers);
  const questions = visibleQuestions(ticket, order.people[0]);
  const tiers = ticket.tiers.filter((tier) => !tier.hidden);
  const chosen = tiers.find((tier) => tier.id === tierId) ?? null;
  const total = orderTotal(ticket, order);
  const price = (cents: number) => (cents === 0 ? t('free') : formatCents(cents, locale));

  const missing: string[] = orderProblems(ticket, order, { selection: false }).flatMap((problem) => {
    if (problem.code === 'tierMissing' || problem.code === 'soldOut') return [t(`missing.${problem.code}`)];
    if (problem.code === 'answerMissing' || problem.code === 'invalidAnswer') {
      const label = ticket.questions.find((q) => q.id === problem.questionId)?.label ?? '';
      return [t(`missing.${problem.code}`, { label })];
    }
    return [];
  });
  if (account !== 'loggedOut' && !termsAccepted) missing.push(t('missing.terms'));
  const canContinue = account !== 'preview' && !busy && (account === 'loggedOut' ? !!chosen : missing.length === 0);

  return (
    <div className={`grid gap-6 text-label-primary ${layout === 'wide' ? 'md:grid-cols-[1fr_18rem]' : ''}`}>
      <section>
        <h3 className="mb-2 text-lg font-semibold">{t('section_ticket')}</h3>
        <div role="radiogroup" aria-label={t('section_ticket')}>
          {tiers.map((tier) => {
            const left = placesLeftFor(ticket, order, tier.id, 0);
            const soldOut = left === 0 && tier.id !== tierId;
            return (
              <label
                key={tier.id}
                className={`flex items-center gap-3 border-b border-border-primary py-3 ${
                  soldOut ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                }`}
              >
                <input
                  type="radio"
                  name="ticket-tier"
                  value={tier.id}
                  checked={tier.id === tierId}
                  disabled={soldOut || !onTierChange}
                  onChange={() => onTierChange?.(tier.id)}
                  className="h-4 w-4 flex-shrink-0 accent-current"
                />
                <span className="flex-1">
                  <span className="font-medium">{tier.name}</span>
                  <InfoTip text={tier.description} label={t('more_info', { name: tier.name })} />{' '}
                  {left === 0 ? (
                    <span className="rounded bg-fill-disabled px-2 py-0.5 text-xs text-label-secondary">{t('sold_out')}</span>
                  ) : left !== null && left <= FEW_PLACES_LEFT ? (
                    <span className="text-xs font-semibold">{t('only_left', { count: left })}</span>
                  ) : null}
                </span>
                <span className="whitespace-nowrap">{price(tier.price)}</span>
              </label>
            );
          })}
        </div>
        {questions.length > 0 && (
          <>
            <h3 className="mb-3 mt-6 text-lg font-semibold">{t('section_about_you')}</h3>
            <TicketQuestionFields questions={questions} answers={answers} onAnswerChange={onAnswerChange} />
          </>
        )}
      </section>

      <aside className={`h-fit rounded-lg bg-bg-secondary p-4 ${layout === 'wide' ? 'md:sticky md:top-4' : ''}`}>
        <h3 className="mb-3 font-semibold">{t('summary_heading')}</h3>
        {chosen ? (
          <p className="flex justify-between gap-3 text-sm">
            <span>{chosen.name}</span>
            <span>{price(chosen.price)}</span>
          </p>
        ) : (
          <p className="text-sm text-label-secondary">{t('nothing_chosen')}</p>
        )}
        <p className="mt-3 flex justify-between border-t border-border-primary pt-3 text-lg font-bold">
          <span>{t('total')}</span>
          <span>{formatCents(total, locale)}</span>
        </p>

        {account !== 'loggedOut' && (
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={termsAccepted}
              disabled={!onTermsChange}
              onChange={(e) => onTermsChange?.(e.target.checked)}
              className="mt-1 h-4 w-4 flex-shrink-0"
            />
            <span>
              {tCourse.rich('modal.accept_terms', {
                terms: (chunks) => (
                  <Link href="/terms" target="_blank" rel="noopener noreferrer" className="underline">
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">
                    {chunks}
                  </Link>
                ),
              })}
            </span>
          </label>
        )}

        {missing.length > 0 && account !== 'loggedOut' && (
          <div className="mt-3 text-xs text-label-secondary">
            <p>{t('missing_heading')}</p>
            <ul className="list-disc pl-4">
              {missing.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        )}

        {errorKey && (
          <p role="alert" className="mt-3 text-sm text-error">
            {t.has(`errors.${errorKey}`) ? t(`errors.${errorKey}`) : t('errors.default')}
          </p>
        )}

        <Button
          filled
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className="mt-4 w-full font-semibold disabled:cursor-not-allowed"
        >
          {account === 'loggedOut' ? t('login_to_continue') : total === 0 && chosen ? t('register_free') : t('continue_to_payment')}
        </Button>
        <p className="mt-2 text-xs text-label-secondary">
          {account === 'preview'
            ? t('preview_note')
            : account === 'loggedOut'
            ? t('login_hint')
            : total > 0 || !chosen
            ? t('payment_hint')
            : null}
        </p>
      </aside>
    </div>
  );
};
