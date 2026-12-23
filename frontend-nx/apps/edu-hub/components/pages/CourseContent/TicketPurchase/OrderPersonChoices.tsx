import { FC } from 'react';
import { useTranslations } from 'next-intl';
import {
  placesLeftFor,
  tidy,
  visibleAddons,
  visibleQuestions,
  type Option,
  type Order,
  type Ticket,
} from '@opencampus/ticket-rules';

import { OptionChoice } from './OptionChoice';
import { TicketQuestionFields } from './TicketQuestionFields';

interface OrderPersonChoicesProps {
  ticket: Ticket;
  order: Order;
  personIndex: number;
  selection: boolean;
  /** Each absent when that part cannot be changed. */
  onTierChange?: (tierId: string) => void;
  onAddonToggle?: (addonId: string, on: boolean) => void;
  onAnswerChange?: (questionId: string, answer: unknown) => void;
}

/** What one person of the Order chooses: a tier, the add-ons offered with it, and their answers. */
export const OrderPersonChoices: FC<OrderPersonChoicesProps> = ({
  ticket,
  order,
  personIndex,
  selection,
  onTierChange,
  onAddonToggle,
  onAnswerChange,
}) => {
  const t = useTranslations('course.TicketPurchase');
  const person = order.people[personIndex];
  const addons = visibleAddons(ticket, person);
  const chosenAddonIds = tidy(ticket, person).addonIds;
  const questions = visibleQuestions(ticket, person);
  const availability = (option: Option) => ({
    option,
    left: placesLeftFor(ticket, order, option.id, personIndex),
    goneForAll: placesLeftFor(ticket, { ...order, people: [] }, option.id, 0) === 0,
    selection,
  });
  return (
    <>
      <div role="radiogroup" aria-label={t('section_ticket')}>
        {ticket.tiers
          .filter((tier) => !tier.hidden)
          .map((tier) => (
            <OptionChoice
              key={tier.id}
              {...availability(tier)}
              radioName={`ticket-tier-${personIndex}`}
              checked={tier.id === person.tierId}
              disabled={!onTierChange}
              onChange={() => onTierChange?.(tier.id)}
            />
          ))}
      </div>

      {addons.length > 0 && (
        <>
          <h3 className="mb-2 mt-6 text-lg font-semibold">{t('section_extras')}</h3>
          <div role="group" aria-label={t('section_extras')}>
            {addons.map((addon) => (
              <OptionChoice
                key={addon.id}
                {...availability(addon)}
                checked={chosenAddonIds.includes(addon.id)}
                disabled={!onAddonToggle}
                onChange={(on) => onAddonToggle?.(addon.id, on)}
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
            onAnswerChange={onAnswerChange}
          />
        </>
      )}
    </>
  );
};
