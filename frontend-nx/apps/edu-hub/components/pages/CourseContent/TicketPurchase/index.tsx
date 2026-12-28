import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useLocale, useTranslations } from 'next-intl';
import { asksForEarlyStart, buyerOnlyOrder, rightOfWithdrawalOf, tidy, withoutCheckouts, type Order } from '@opencampus/ticket-rules';

import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { useIsLoggedIn } from '../../../../hooks/authentication';
import { canOrderForOthers, isApplicationWithPayment, isEventProgram, sellsTickets, toRulesTicket } from '../../../../helpers/ticket';
import { BUY_TICKET, OWN_TICKET_CHECKOUTS, TICKET_PURCHASE } from '../../../../queries/ticket';
import { TicketPurchase as TicketPurchaseQuery, TicketPurchaseVariables } from '../../../../queries/__generated__/TicketPurchase';
import { OwnTicketCheckouts, OwnTicketCheckoutsVariables } from '../../../../queries/__generated__/OwnTicketCheckouts';
import { BuyTicket, BuyTicketVariables } from '../../../../queries/__generated__/BuyTicket';
import { TicketPurchaseForm } from './TicketPurchaseForm';
import { placesOpenForRegistration } from '../Registration/types';
import { clearTicketChoice, loadTicketChoice, saveTicketChoice } from './ticketChoice';

interface TicketPurchaseProps {
  courseId: number;
  /** Where the buyer came from (e.g. an organizer's site); buyTicket keeps it only if allowed. */
  returnUrl?: string | null;
  /** On its own page, the course title heads it; in the dialog the dialog's title does. */
  showCourseTitle?: boolean;
}

/** What is kept over the login: the Order, and its first person's choice as the buyer's own. */
const choiceOf = (order: Order) => {
  const [first] = order.people;
  return { tierId: first?.tierId ?? null, addonIds: first?.addonIds ?? [], answers: first?.answers ?? {}, order };
};

/** The full buying page's address, where a visitor comes back to after logging in, in their language. */
export const ticketPagePath = (courseId: number, returnUrl?: string | null, locale?: string) =>
  `${locale === 'en' ? '/en' : ''}/course/${courseId}/ticket${returnUrl ? `?return=${encodeURIComponent(returnUrl)}` : ''}`;

/**
 * Buying a Ticket (ADR 0015, #2334, add-ons #2335, several people #2337): one component for the course page's dialog and the page
 * /course/{id}/ticket. A visitor chooses first and logs in on Continue; the choice survives the
 * redirect. A logged-in buyer accepts the terms and is sent to Stripe Checkout by buyTicket.
 */
export const TicketPurchase: FC<TicketPurchaseProps> = ({ courseId, returnUrl = null, showCourseTitle = false }) => {
  const t = useTranslations('course.TicketPurchase');
  const locale = useLocale();
  const isLoggedIn = useIsLoggedIn();
  // Everyone the buyer buys for and what each chose (#2337); at first just the buyer.
  const [chosenOrder, setOrder] = useState<Order>(() => buyerOnlyOrder(null));
  const [errorPersonIndex, setErrorPersonIndex] = useState<number | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [earlyStartAccepted, setEarlyStartAccepted] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const { data, loading, error, refetch } = useRoleQuery<TicketPurchaseQuery, TicketPurchaseVariables>(
    TICKET_PURCHASE,
    { variables: { courseId }, fetchPolicy: 'network-only' }
  );
  // Coming back from a checkout left unpaid, the buyer still finds their own places free.
  const { data: ownData, refetch: refetchOwn } = useRoleQuery<OwnTicketCheckouts, OwnTicketCheckoutsVariables>(
    OWN_TICKET_CHECKOUTS,
    { variables: { courseId }, fetchPolicy: 'network-only', skip: !isLoggedIn }
  );
  const [buyTicket, { loading: buying }] = useRoleMutation<BuyTicket, BuyTicketVariables>(BUY_TICKET);

  const course = data?.Course_by_pk ?? null;
  // Others can be added on courses without selection, i.e. with direct registration. To a course
  // with selection everyone applies for themselves, also when a choice kept from before holds others.
  const allowOthers = canOrderForOthers(course?.registrationType);
  const selection = isApplicationWithPayment(course?.registrationType);
  const order = useMemo(() => {
    if (!selection || (chosenOrder.buyerAttends && chosenOrder.people.length === 1)) return chosenOrder;
    const [first] = chosenOrder.people;
    return buyerOnlyOrder(first?.tierId ?? null, first?.addonIds ?? [], first?.answers ?? {});
  }, [selection, chosenOrder]);

  const ticketRow = data?.Ticket[0] ?? null;
  const ticket = useMemo(
    () =>
      withoutCheckouts(
        toRulesTicket(
          ticketRow && {
            maxPerOrder: ticketRow.maxPerOrder,
            rightOfWithdrawal: ticketRow.rightOfWithdrawal,
            TicketOptions: ticketRow.TicketOptions.map((o) => ({ ...o, freeConfirmed: false })),
            TicketQuestions: ticketRow.TicketQuestions,
          }
        ),
        (ownData?.Order ?? [])
          .filter((o) => new Date(o.expiresAt) > new Date())
          .flatMap((o) => (Array.isArray(o.heldOptionIds) ? o.heldOptionIds : []))
      ),
    [ticketRow, ownData]
  );

  const asksEarlyStart = useMemo(
    () =>
      asksForEarlyStart({
        selection,
        sessions: [...(course?.Sessions ?? []), ...(course?.Program?.Sessions ?? [])],
        now: new Date(),
      }),
    [selection, course]
  );

  // The choice made before logging in.
  useEffect(() => {
    const saved = loadTicketChoice(courseId);
    if (saved?.order) setOrder(saved.order);
    else if (saved) setOrder(buyerOnlyOrder(saved.tierId, saved.addonIds, saved.answers ?? {}));
  }, [courseId]);

  // Kept for the way back from logging in, once the buyer changed something.
  const changed = useRef(false);
  useEffect(() => {
    if (changed.current) saveTicketChoice(courseId, choiceOf(order));
  }, [courseId, order]);

  const changeOrder = (next: Order) => {
    changed.current = true;
    setOrder(next);
    setErrorKey(null);
    setErrorPersonIndex(null);
  };

  const onContinue = async () => {
    if (order.people.length === 0) return;
    if (!isLoggedIn) {
      saveTicketChoice(courseId, choiceOf(order));
      signIn('keycloak', { callbackUrl: `${window.location.origin}${ticketPagePath(courseId, returnUrl, locale)}` });
      return;
    }
    setErrorKey(null);
    setErrorPersonIndex(null);
    try {
      const { data: result } = await buyTicket({
        variables: {
          courseId,
          acceptTerms: termsAccepted,
          acceptEarlyStart: earlyStartAccepted,
          returnUrl,
          locale,
          // Only what still fits each tier: a saved choice may hold add-ons gone since.
          order: {
            ...order,
            people: order.people.map((person) => ({ ...person, addonIds: tidy(ticket, person).addonIds })),
          },
        },
      });
      const answer = result?.buyTicket;
      if (answer?.success && answer.checkoutUrl) {
        clearTicketChoice(courseId);
        setRedirecting(true);
        window.location.assign(answer.checkoutUrl);
        return;
      }
      const personIndex = answer?.personIndex ?? null;
      const forOther = personIndex !== null && !(order.buyerAttends && personIndex === 0);
      setErrorKey(answer?.messageKey === 'ALREADY_ENROLLED' && forOther ? 'PERSON_ALREADY_ENROLLED' : answer?.messageKey ?? 'default');
      setErrorPersonIndex(personIndex);
      // Places may have gone meanwhile: show the current counts.
      refetch();
      refetchOwn();
    } catch (err) {
      console.error('buyTicket failed', err);
      setErrorKey('default');
    }
  };

  if (loading && !data) return <p className="text-label-secondary">{t('loading')}</p>;
  if (error) return <p role="alert">{t('load_failed')}</p>;
  if (!sellsTickets(course?.registrationType) || !ticketRow || ticket.tiers.length === 0) return <p>{t('not_on_sale')}</p>;

  return (
    <>
      {showCourseTitle && course?.title && (
        <h1 className="mb-6 text-2xl font-bold text-label-primary">{course.title}</h1>
      )}
      <TicketPurchaseForm
      ticket={ticket}
      tierId={order.people[0]?.tierId ?? null}
      order={order}
      onOrderChange={changeOrder}
      allowOthers={allowOthers}
      selection={selection}
      coursePlacesTaken={!!course && placesOpenForRegistration(course) === 0}
      errorPersonIndex={errorPersonIndex}
      account={isLoggedIn ? 'loggedIn' : 'loggedOut'}
      termsAccepted={termsAccepted}
      onTermsChange={setTermsAccepted}
      rightOfWithdrawal={rightOfWithdrawalOf(ticket, { isEvent: isEventProgram(course?.Program?.type) })}
      asksEarlyStart={asksEarlyStart}
      earlyStartAccepted={earlyStartAccepted}
      onEarlyStartChange={setEarlyStartAccepted}
      onContinue={onContinue}
      busy={buying || redirecting}
      errorKey={errorKey}
      />
    </>
  );
};

export default TicketPurchase;
