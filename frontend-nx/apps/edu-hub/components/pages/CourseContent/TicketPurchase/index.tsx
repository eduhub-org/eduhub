import { FC, useEffect, useMemo, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useTranslations } from 'next-intl';

import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { useIsLoggedIn } from '../../../../hooks/authentication';
import { toRulesTicket } from '../../../../helpers/ticket';
import { BUY_TICKET, TICKET_PURCHASE } from '../../../../queries/ticket';
import { TicketPurchase as TicketPurchaseQuery, TicketPurchaseVariables } from '../../../../queries/__generated__/TicketPurchase';
import { BuyTicket, BuyTicketVariables } from '../../../../queries/__generated__/BuyTicket';
import { TicketPurchaseForm } from './TicketPurchaseForm';
import { clearTicketChoice, loadTicketChoice, saveTicketChoice } from './ticketChoice';

interface TicketPurchaseProps {
  courseId: number;
  /** Where the buyer came from (e.g. an organizer's site); buyTicket keeps it only if allowed. */
  returnUrl?: string | null;
  /** On its own page, the course title heads it; in the dialog the dialog's title does. */
  showCourseTitle?: boolean;
}

/** The full buying page's address, where a visitor comes back to after logging in. */
export const ticketPagePath = (courseId: number, returnUrl?: string | null) =>
  `/course/${courseId}/ticket${returnUrl ? `?return=${encodeURIComponent(returnUrl)}` : ''}`;

/**
 * Buying a Ticket (ADR 0010, #2334): one component for the course page's dialog and the page
 * /course/{id}/ticket. A visitor chooses first and logs in on Continue; the choice survives the
 * redirect. A logged-in buyer accepts the terms and is sent to Stripe Checkout by buyTicket.
 */
export const TicketPurchase: FC<TicketPurchaseProps> = ({ courseId, returnUrl = null, showCourseTitle = false }) => {
  const t = useTranslations('ticketPurchase');
  const isLoggedIn = useIsLoggedIn();
  const [tierId, setTierId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const { data, loading, error, refetch } = useRoleQuery<TicketPurchaseQuery, TicketPurchaseVariables>(
    TICKET_PURCHASE,
    { variables: { courseId }, fetchPolicy: 'network-only' }
  );
  const [buyTicket, { loading: buying }] = useRoleMutation<BuyTicket, BuyTicketVariables>(BUY_TICKET);

  const ticketRow = data?.Ticket[0] ?? null;
  const ticket = useMemo(
    () =>
      toRulesTicket(
        ticketRow && {
          maxPerOrder: ticketRow.maxPerOrder,
          TicketOptions: ticketRow.TicketOptions.map((o) => ({ ...o, freeConfirmed: false })),
          TicketQuestions: ticketRow.TicketQuestions,
        }
      ),
    [ticketRow]
  );

  // The choice made before logging in.
  useEffect(() => {
    const saved = loadTicketChoice(courseId);
    if (saved?.tierId) setTierId(saved.tierId);
    if (saved?.answers) setAnswers(saved.answers);
  }, [courseId]);

  const chooseTier = (id: string) => {
    setTierId(id);
    setErrorKey(null);
    saveTicketChoice(courseId, { tierId: id, answers });
  };

  const changeAnswer = (questionId: string, value: unknown) => {
    const next = { ...answers, [questionId]: value };
    setAnswers(next);
    setErrorKey(null);
    saveTicketChoice(courseId, { tierId, answers: next });
  };

  const onContinue = async () => {
    if (!tierId) return;
    if (!isLoggedIn) {
      saveTicketChoice(courseId, { tierId, answers });
      signIn('keycloak', { callbackUrl: `${window.location.origin}${ticketPagePath(courseId, returnUrl)}` });
      return;
    }
    setErrorKey(null);
    try {
      const { data: result } = await buyTicket({
        variables: { courseId, tierId: Number(tierId), acceptTerms: termsAccepted, returnUrl, answers },
      });
      const answer = result?.buyTicket;
      if (answer?.success && answer.checkoutUrl) {
        clearTicketChoice(courseId);
        setRedirecting(true);
        window.location.assign(answer.checkoutUrl);
        return;
      }
      setErrorKey(answer?.messageKey ?? 'default');
      // Places may have gone meanwhile: show the current counts.
      refetch();
    } catch (err) {
      console.error('buyTicket failed', err);
      setErrorKey('default');
    }
  };

  if (loading && !data) return <p className="text-label-secondary">{t('loading')}</p>;
  if (error) return <p role="alert">{t('load_failed')}</p>;
  if (!ticketRow || ticket.tiers.length === 0) return <p>{t('not_on_sale')}</p>;

  return (
    <>
      {showCourseTitle && data?.Course_by_pk?.title && (
        <h1 className="mb-6 text-2xl font-bold text-label-primary">{data.Course_by_pk.title}</h1>
      )}
      <TicketPurchaseForm
      ticket={ticket}
      tierId={tierId}
      onTierChange={chooseTier}
      answers={answers}
      onAnswerChange={changeAnswer}
      account={isLoggedIn ? 'loggedIn' : 'loggedOut'}
      termsAccepted={termsAccepted}
      onTermsChange={setTermsAccepted}
      onContinue={onContinue}
      busy={buying || redirecting}
      errorKey={errorKey}
      />
    </>
  );
};

export default TicketPurchase;
