import { useTranslations } from 'next-intl';
import { orderProblems, tidy, type Order, type Person, type Problem, type Ticket } from '@opencampus/ticket-rules';

import { problemKey } from '../../../../helpers/ticket';
import type { TicketPurchaseFormProps } from './TicketPurchaseForm';

export const emptyPerson = (): Person => ({ tierId: null, addonIds: [], answers: {}, name: '', email: '' });

/**
 * "I'm taking part myself" (#2337): unticked, the buyer's own block goes when others are in the
 * Order (alone, it becomes the person they buy for); ticked again, the buyer gets a block of their
 * own in front, unless the first block is still unnamed and can be theirs.
 */
export const withBuyerAttending = (order: Order, attends: boolean): Order => {
  if (attends === order.buyerAttends) return order;
  if (!attends) {
    return { buyerAttends: false, people: order.people.length > 1 ? order.people.slice(1) : order.people };
  }
  const [first] = order.people;
  const firstIsBlank = !!first && first.name.trim() === '' && first.email.trim() === '';
  return { buyerAttends: true, people: firstIsBlank ? order.people : [emptyPerson(), ...order.people] };
};

type Callbacks = Pick<TicketPurchaseFormProps, 'onOrderChange' | 'onTierChange' | 'onAddonsChange' | 'onAnswerChange'>;

interface Options extends Callbacks {
  ticket: Ticket;
  order: Order;
  selection: boolean;
  /** The Order may hold Tickets for other people. */
  allowOthers: boolean;
}

/** What the buying page's edits do to the Order, whom each block is for, and what is still missing. */
export const useTicketOrder = ({
  ticket,
  order,
  selection,
  allowOthers,
  onOrderChange,
  onTierChange,
  onAddonsChange,
  onAnswerChange,
}: Options) => {
  const t = useTranslations('course.TicketPurchase');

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

  const describe = (problem: Problem): string | null => {
    if (problem.code === 'soldOut') {
      const addon = ticket.addons.find((a) => a.id === problem.optionId);
      return addon ? t('missing.addon_sold_out', { name: addon.name }) : t('missing.sold_out');
    }
    if (problem.code === 'answerMissing' || problem.code === 'invalidAnswer') {
      const label = ticket.questions.find((q) => q.id === problem.questionId)?.label ?? '';
      return t(`missing.${problemKey(problem.code)}`, { label });
    }
    return t.has(`missing.${problemKey(problem.code)}`) ? t(`missing.${problemKey(problem.code)}`) : null;
  };
  const missing: string[] = orderProblems(ticket, order, { selection })
    .flatMap((problem) => {
      const text = describe(problem);
      if (text === null) return [];
      return [showPeople && problem.personIndex !== undefined ? `${personLabel(problem.personIndex)}: ${text}` : text];
    })
    .filter((text, index, all) => all.indexOf(text) === index);

  return { isBuyer, showPeople, personLabel, changePerson, chooseTier, toggleAddon, answer, missing };
};
