import { FC } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import {
  buyerOnlyOrder,
  lineItems,
  orderProblems,
  orderTotal,
  placesLeftFor,
  tidy,
  visibleAddons,
  visibleQuestions,
  type Option,
  type Order,
  type Person,
  type Problem,
  type Ticket,
} from '@opencampus/ticket-rules';

import { InfoTip } from '../../../common/InfoTip';
import { Button } from '../../../common/Button';
import AddButton from '../../../common/AddButton';
import { formatCents } from '../../../../helpers/ticket';
import { OrderPersonFields } from './OrderPersonFields';
import { TicketQuestionFields } from './TicketQuestionFields';

const emptyPerson = (): Person => ({ tierId: null, addonIds: [], answers: {}, name: '', email: '' });

/**
 * "I'm taking part myself" (#2337): unticked, the buyer's own block goes when others are in the
 * Order (alone, it becomes the person they buy for); ticked again, the buyer gets a block of their
 * own in front, unless the first block is still unnamed and can be theirs.
 */
const withBuyerAttending = (order: Order, attends: boolean): Order => {
  if (attends === order.buyerAttends) return order;
  if (!attends) {
    return { buyerAttends: false, people: order.people.length > 1 ? order.people.slice(1) : order.people };
  }
  const [first] = order.people;
  const firstIsBlank = !!first && first.name.trim() === '' && first.email.trim() === '';
  return { buyerAttends: true, people: firstIsBlank ? order.people : [emptyPerson(), ...order.people] };
};

/** Below this many places an option says "Only N left". */
const FEW_PLACES_LEFT = 5;

export interface TicketPurchaseFormProps {
  ticket: Ticket;
  /** The buyer's tier when the form holds only the buyer (no `order`), e.g. the Ticket tab's preview. */
  tierId: string | null;
  onTierChange?: (tierId: string) => void;
  /** The buyer's add-ons when the form holds only the buyer (no `order`). */
  addonIds?: string[];
  /**
   * The add-ons after a change: one ticked or unticked, or those dropped because they no longer
   * fit the chosen tier (`tidy`).
   */
  onAddonsChange?: (addonIds: string[]) => void;
  /** The buyer's answers to the Ticket Questions by question id, when the form holds only the buyer. */
  answers?: Record<string, unknown>;
  onAnswerChange?: (questionId: string, answer: unknown) => void;
  /** The whole Order (#2337): who the Tickets are for and what each chose. Wins over the above. */
  order?: Order;
  onOrderChange?: (order: Order) => void;
  /** "+ Add a person" and "I'm taking part myself": courses without selection. */
  allowOthers?: boolean;
  /**
   * People apply and are chosen afterwards (#2361): taken options can still be applied for, and
   * the page promises the money back to whoever is not accepted.
   */
  selection?: boolean;
  /** Every place of the course is taken; said on a course with selection. */
  coursePlacesTaken?: boolean;
  /** A visitor logs in first; `preview` is the Ticket tab's view, which cannot be submitted. */
  account: 'loggedOut' | 'loggedIn' | 'preview';
  termsAccepted: boolean;
  onTermsChange?: (accepted: boolean) => void;
  onContinue?: () => void;
  busy?: boolean;
  /** Why buyTicket refused (its messageKey). */
  errorKey?: string | null;
  /** Which person of the Order the refusal concerns, if one. */
  errorPersonIndex?: number | null;
  /** `stacked` puts the summary under the tiers at every width, e.g. in the Ticket tab's narrow preview. */
  layout?: 'wide' | 'stacked';
}

/**
 * The buying page (ADR 0015, variant D): per person the tiers under "Ticket", the add-ons offered
 * with the chosen tier under "Extras" and their questions under "About you"; the order summary
 * beside them. Presentational: what is chosen and what happens on Continue is the caller's. Shown
 * in the course page's dialog, on /course/{id}/ticket and as the Ticket tab's preview.
 */
export const TicketPurchaseForm: FC<TicketPurchaseFormProps> = ({
  ticket,
  tierId,
  onTierChange,
  addonIds = [],
  onAddonsChange,
  answers = {},
  onAnswerChange,
  order: givenOrder,
  onOrderChange,
  allowOthers = false,
  selection = false,
  coursePlacesTaken = false,
  account,
  termsAccepted,
  onTermsChange,
  onContinue,
  busy = false,
  errorKey,
  errorPersonIndex = null,
  layout = 'wide',
}) => {
  const t = useTranslations('ticketPurchase');
  const tCourse = useTranslations('course');
  const locale = useLocale();
  const order = givenOrder ?? buyerOnlyOrder(tierId, addonIds, answers);
  const tiers = ticket.tiers.filter((tier) => !tier.hidden);
  const everyoneHasTier = order.people.length > 0 && order.people.every((p) => tiers.some((tier) => tier.id === p.tierId));
  const total = orderTotal(ticket, order);
  const isFree = total === 0 && everyoneHasTier;
  // What is billed: add-ons that no longer fit are dropped (the caller hears of it on the next change).
  const items = lineItems(ticket, order, 0);
  const price = (cents: number) => (cents === 0 ? t('free') : formatCents(cents, locale));

  // Who a block is for: the buyer, or the people they add, numbered.
  const isBuyer = (index: number) => order.buyerAttends && index === 0;
  const showPeople = allowOthers && (order.people.length > 1 || !order.buyerAttends);
  const personLabel = (index: number) => (isBuyer(index) ? t('person_you') : t('person_number', { number: index + 1 }));
  const changePerson = (index: number, change: Partial<Person>) =>
    onOrderChange?.({ ...order, people: order.people.map((p, i) => (i === index ? { ...p, ...change } : p)) });

  // Without `onOrderChange` the form holds only the buyer and reports through the single callbacks.
  const chooseTier = (index: number, id: string) => {
    const person = order.people[index];
    const kept = tidy(ticket, { ...person, tierId: id }).addonIds;
    if (onOrderChange) return changePerson(index, { tierId: id, addonIds: kept });
    onTierChange?.(id);
    if (kept.length !== person.addonIds.length) onAddonsChange?.(kept);
  };
  const toggleAddon = (index: number, id: string, on: boolean) => {
    const person = order.people[index];
    const chosen = tidy(ticket, person).addonIds;
    const next = tidy(ticket, { ...person, addonIds: on ? [...chosen, id] : chosen.filter((x) => x !== id) }).addonIds;
    if (onOrderChange) changePerson(index, { addonIds: next });
    else onAddonsChange?.(next);
  };
  const answer = (index: number, questionId: string, value: unknown) => {
    if (onOrderChange) changePerson(index, { answers: { ...order.people[index].answers, [questionId]: value } });
    else onAnswerChange?.(questionId, value);
  };
  const canChoose = !!(onOrderChange ?? onTierChange);
  const canChooseAddons = !!(onOrderChange ?? onAddonsChange);
  const canAnswer = !!(onOrderChange ?? onAnswerChange);

  const describe = (problem: Problem): string | null => {
    if (problem.code === 'soldOut') {
      const addon = ticket.addons.find((a) => a.id === problem.optionId);
      return addon ? t('missing.addonSoldOut', { name: addon.name }) : t('missing.soldOut');
    }
    if (problem.code === 'answerMissing' || problem.code === 'invalidAnswer') {
      const label = ticket.questions.find((q) => q.id === problem.questionId)?.label ?? '';
      return t(`missing.${problem.code}`, { label });
    }
    return t.has(`missing.${problem.code}`) ? t(`missing.${problem.code}`) : null;
  };
  const missing: string[] = orderProblems(ticket, order, { selection })
    .flatMap((problem) => {
      const text = describe(problem);
      if (text === null) return [];
      return [showPeople && problem.personIndex !== undefined ? `${personLabel(problem.personIndex)}: ${text}` : text];
    })
    .filter((text, index, all) => all.indexOf(text) === index);
  const orderReady = missing.length === 0;
  if (account !== 'loggedOut' && !termsAccepted) missing.push(t('missing.terms'));
  const canContinue =
    account !== 'preview' && !busy && (account === 'loggedOut' ? everyoneHasTier && orderReady : missing.length === 0);

  return (
    <div className={`grid gap-6 text-label-primary ${layout === 'wide' ? 'md:grid-cols-[1fr_18rem]' : ''}`}>
      <section>
        {selection && coursePlacesTaken && (
          <p className="mb-4 rounded-lg bg-warning/20 p-3 text-sm">{t('selection_course_full')}</p>
        )}
        <h3 className="mb-2 text-lg font-semibold">{t('section_ticket')}</h3>
        {allowOthers && onOrderChange && (
          <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={order.buyerAttends}
              onChange={(e) => onOrderChange(withBuyerAttending(order, e.target.checked))}
              className="h-4 w-4 flex-shrink-0"
            />
            {t('buyer_attends')}
          </label>
        )}
        {order.people.map((person, personIndex) => {
          const addons = visibleAddons(ticket, person);
          const chosenAddonIds = tidy(ticket, person).addonIds;
          const questions = visibleQuestions(ticket, person);
          return (
            <div
              key={personIndex}
              role={showPeople ? 'group' : undefined}
              aria-label={showPeople ? personLabel(personIndex) : undefined}
              className={showPeople ? 'mb-4 rounded-lg border border-border-primary p-3' : undefined}
            >
              {showPeople && (
                <OrderPersonFields
                  label={personLabel(personIndex)}
                  person={person}
                  askContact={!isBuyer(personIndex)}
                  onChange={(change) => changePerson(personIndex, change)}
                  onRemove={
                    order.people.length > 1 && !isBuyer(personIndex)
                      ? () => onOrderChange?.({ ...order, people: order.people.filter((_, i) => i !== personIndex) })
                      : undefined
                  }
                />
              )}
              <div role="radiogroup" aria-label={t('section_ticket')}>
                {tiers.map((tier) => {
                  const left = placesLeftFor(ticket, order, tier.id, personIndex);
                  const soldOut = !selection && left === 0 && tier.id !== person.tierId;
                  return (
                    <label
                      key={tier.id}
                      className={`flex items-center gap-3 border-b border-border-primary py-3 ${
                        soldOut ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`ticket-tier-${personIndex}`}
                        value={tier.id}
                        checked={tier.id === person.tierId}
                        disabled={soldOut || !canChoose}
                        onChange={() => chooseTier(personIndex, tier.id)}
                        className="h-4 w-4 flex-shrink-0 accent-current"
                      />
                      <span className="flex-1">
                        <span className="font-medium">{tier.name}</span>
                        <InfoTip text={tier.description} label={t('more_info', { name: tier.name })} />{' '}
                        <PlacesLeft
                          left={left}
                          goneForAll={placesLeftFor(ticket, { ...order, people: [] }, tier.id, 0) === 0}
                          selection={selection}
                        />
                      </span>
                      <span className="whitespace-nowrap">{price(tier.price)}</span>
                    </label>
                  );
                })}
              </div>

              {addons.length > 0 && (
                <>
                  <h3 className="mb-2 mt-6 text-lg font-semibold">{t('section_extras')}</h3>
                  <div role="group" aria-label={t('section_extras')}>
                    {addons.map((addon) => (
                      <AddonChoice
                        key={addon.id}
                        addon={addon}
                        left={placesLeftFor(ticket, order, addon.id, personIndex)}
                        goneForAll={placesLeftFor(ticket, { ...order, people: [] }, addon.id, 0) === 0}
                        selection={selection}
                        checked={chosenAddonIds.includes(addon.id)}
                        disabled={!canChooseAddons}
                        price={price(addon.price)}
                        onChange={(on) => toggleAddon(personIndex, addon.id, on)}
                      />
                    ))}
                  </div>
                </>
              )}

              {questions.length > 0 && (
                <>
                  <h3 className="mb-3 mt-6 text-lg font-semibold">{t('section_about_you')}</h3>
                  <TicketQuestionFields
                    questions={questions}
                    answers={person.answers}
                    idPrefix={personIndex === 0 ? undefined : `ticket-question-${personIndex}`}
                    onAnswerChange={canAnswer ? (questionId, value) => answer(personIndex, questionId, value) : undefined}
                  />
                </>
              )}
            </div>
          );
        })}
        {allowOthers &&
          onOrderChange &&
          (order.people.length < ticket.maxPerOrder ? (
            <AddButton
              title={t('add_person')}
              size="small"
              onClick={() => onOrderChange({ ...order, people: [...order.people, emptyPerson()] })}
            />
          ) : (
            <p className="text-sm text-label-secondary">{t('max_per_order', { count: ticket.maxPerOrder })}</p>
          ))}
      </section>

      <aside className={`h-fit rounded-lg bg-bg-secondary p-4 ${layout === 'wide' ? 'md:sticky md:top-4' : ''}`}>
        <h3 className="mb-3 font-semibold">{t('summary_heading')}</h3>
        {items.length > 0 ? (
          items.map((item, i) => (
            <p key={i} className={`flex justify-between gap-3 text-sm ${item.kind === 'addon' ? 'mt-1' : ''}`}>
              <span>
                {showPeople && item.kind === 'tier' && (
                  <span className="text-label-secondary">{personLabel(item.personIndex)}: </span>
                )}
                {item.kind === 'addon' ? `+ ${item.name}` : item.name}
              </span>
              <span>{price(item.price)}</span>
            </p>
          ))
        ) : (
          <p className="text-sm text-label-secondary">{t('nothing_chosen')}</p>
        )}
        <p className="mt-3 flex justify-between border-t border-border-primary pt-3 text-lg font-bold">
          <span>{t('total')}</span>
          <span>{formatCents(total, locale)}</span>
        </p>

        {selection && !isFree && (
          <p className="mt-3 rounded-lg border border-border-primary p-3 text-sm">{t('refund_promise')}</p>
        )}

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
            {showPeople && errorPersonIndex !== null && `${personLabel(errorPersonIndex)}: `}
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
          {account === 'loggedOut'
            ? t('login_to_continue')
            : isFree
            ? t(selection ? 'apply_free' : 'register_free')
            : t(selection ? 'apply_and_pay' : 'continue_to_payment')}
        </Button>
        <p className="mt-2 text-xs text-label-secondary">
          {account === 'preview'
            ? t('preview_note')
            : account === 'loggedOut'
            ? t('login_hint')
            : !isFree
            ? t('payment_hint')
            : null}
        </p>
      </aside>
    </div>
  );
};

/**
 * On a course with selection only that every place is taken. Else "Sold out", or "None left" when earlier people of the Order took the last places (#2337), or
 * "Only N left" when few places remain; nothing for plenty or no limit.
 */
const PlacesLeft: FC<{ left: number | null; goneForAll: boolean; selection: boolean }> = ({
  left,
  goneForAll,
  selection,
}) => {
  const t = useTranslations('ticketPurchase');
  if (left === 0) {
    return (
      <span className="rounded bg-fill-disabled px-2 py-0.5 text-xs text-label-secondary">
        {t(selection ? 'places_taken' : goneForAll ? 'sold_out' : 'none_left')}
      </span>
    );
  }
  if (!selection && left !== null && left <= FEW_PLACES_LEFT) {
    return <span className="text-xs font-semibold">{t('only_left', { count: left })}</span>;
  }
  return null;
};

/** One add-on to tick. A sold-out one stays visible, greyed out, unless it was already chosen. */
const AddonChoice: FC<{
  addon: Option;
  left: number | null;
  goneForAll: boolean;
  selection: boolean;
  checked: boolean;
  disabled: boolean;
  price: string;
  onChange: (on: boolean) => void;
}> = ({ addon, left, goneForAll, selection, checked, disabled, price, onChange }) => {
  const t = useTranslations('ticketPurchase');
  const soldOut = !selection && left === 0 && !checked;
  return (
    <label
      className={`flex items-center gap-3 border-b border-border-primary py-3 ${
        soldOut ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      }`}
    >
      <input
        type="checkbox"
        value={addon.id}
        checked={checked}
        disabled={soldOut || disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 flex-shrink-0 accent-current"
      />
      <span className="flex-1">
        <span className="font-medium">{addon.name}</span>
        <InfoTip text={addon.description} label={t('more_info', { name: addon.name })} />{' '}
        <PlacesLeft left={left} goneForAll={goneForAll} selection={selection} />
      </span>
      <span className="whitespace-nowrap">+ {price}</span>
    </label>
  );
};
