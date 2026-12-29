import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { buyerOnlyOrder, orderTotal, type Order, type Ticket } from '@opencampus/ticket-rules';

import AddButton from '../../../common/AddButton';
import { OrderPersonChoices } from './OrderPersonChoices';
import { OrderPersonFields } from './OrderPersonFields';
import { OrderSummary } from './OrderSummary';
import { emptyPerson, useTicketOrder, withBuyerAttending } from './useTicketOrder';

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
  /** Whether consumers can withdraw from the contract, said before paying; null = not chosen yet. */
  rightOfWithdrawal?: boolean | null;
  /** The course may start within the withdrawal period, which a buyer with that right must ask for. */
  asksEarlyStart?: boolean;
  earlyStartAccepted?: boolean;
  onEarlyStartChange?: (accepted: boolean) => void;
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
  busy = false,
  layout = 'wide',
  ...summary
}) => {
  const t = useTranslations('course.TicketPurchase');
  const { account, termsAccepted } = summary;
  const order = givenOrder ?? buyerOnlyOrder(tierId, addonIds, answers);
  const { isBuyer, showPeople, personLabel, changePerson, chooseTier, toggleAddon, answer, missing } = useTicketOrder({
    ticket,
    order,
    selection,
    allowOthers,
    onOrderChange,
    onTierChange,
    onAddonsChange,
    onAnswerChange,
  });
  const tiers = ticket.tiers.filter((tier) => !tier.hidden);
  const everyoneHasTier = order.people.length > 0 && order.people.every((p) => tiers.some((tier) => tier.id === p.tierId));
  const orderReady = missing.length === 0;
  const isFree = everyoneHasTier && orderTotal(ticket, order) === 0;
  const asksEarlyStart = !!summary.asksEarlyStart && !!summary.rightOfWithdrawal && !isFree;
  const allMissing = [...missing];
  if (account !== 'loggedOut' && !termsAccepted) allMissing.push(t('missing.terms'));
  if (account !== 'loggedOut' && asksEarlyStart && !summary.earlyStartAccepted) allMissing.push(t('missing.early_start'));
  const canContinue =
    account !== 'preview' && !busy && (account === 'loggedOut' ? everyoneHasTier && orderReady : allMissing.length === 0);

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
        {order.people.map((person, personIndex) => (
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
            <OrderPersonChoices
              ticket={ticket}
              order={order}
              personIndex={personIndex}
              selection={selection}
              onTierChange={onOrderChange ?? onTierChange ? (id) => chooseTier(personIndex, id) : undefined}
              onAddonToggle={onOrderChange ?? onAddonsChange ? (id, on) => toggleAddon(personIndex, id, on) : undefined}
              onAnswerChange={
                onOrderChange ?? onAnswerChange ? (questionId, value) => answer(personIndex, questionId, value) : undefined
              }
            />
          </div>
        ))}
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
        <OrderSummary
          {...summary}
          ticket={ticket}
          order={order}
          selection={selection}
          isFree={isFree}
          asksEarlyStart={asksEarlyStart}
          personLabel={showPeople ? personLabel : undefined}
          missing={allMissing}
          canContinue={canContinue}
        />
      </aside>
    </div>
  );
};
