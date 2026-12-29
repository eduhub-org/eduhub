import { FC, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MdWarningAmber } from 'react-icons/md';
import { capacityExceededBy } from '@opencampus/ticket-rules';

import { toRulesTicket } from '../../../../helpers/ticket';
import { ApplicationChoiceFragment } from '../../../../queries/__generated__/ApplicationChoiceFragment';
import { CoursePlacesFragment } from '../../../../queries/__generated__/CoursePlacesFragment';
import { freePlacesOf, overbookingOf } from './overbooking';

/** What someone bought, for the Ticket rules: the add-ons of their current Order only. */
const choiceOf = (application: ApplicationChoiceFragment) => ({
  tierId: application.ticketOptionId == null ? null : String(application.ticketOptionId),
  addonIds: application.TicketAddons.filter((addon) => addon.orderId === application.orderId).map((addon) =>
    String(addon.ticketOptionId)
  ),
});

export const Warning: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="flex items-start gap-2 text-warning" role="alert">
    <MdWarningAmber className="mt-0.5 flex-shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/**
 * What accepting these applications means for the places of the course, its ticket types and
 * extras, and who among them has not paid.
 */
export const AcceptanceNotices: FC<{ course: CoursePlacesFragment; applications: ApplicationChoiceFragment[] }> = ({
  course,
  applications,
}) => {
  const t = useTranslations('manageCourse');
  const count = applications.length;
  // Applied before the course asked for payment: a real application, but nothing was paid.
  const notPaidCount = applications.filter(({ orderId }) => orderId == null).length;
  const freePlaces = freePlacesOf(course);
  const overbooking = overbookingOf(freePlaces, count);
  const exceededOptions = capacityExceededBy(toRulesTicket(course.Ticket), applications.map(choiceOf));

  return (
    <>
      {notPaidCount > 0 && <Warning>{t('bulk_actions.accept_not_paid', { count: notPaidCount })}</Warning>}
      {freePlaces != null && (
        <p className="text-label-secondary">{t('bulk_actions.free_places', { count: freePlaces })}</p>
      )}
      {overbooking > 0 && course.maxParticipants != null && (
        <Warning>
          {t('bulk_actions.overbook_warning', {
            count: overbooking,
            taken: (course.TakenPlaces.aggregate?.count ?? 0) + count,
            max: course.maxParticipants,
          })}
        </Warning>
      )}
      {exceededOptions.map(({ optionId, name, exceededBy, taken, capacity }) => (
        <Warning key={optionId}>
          {t('bulk_actions.accept_capacity_warning', { name, count: exceededBy, taken, capacity })}
        </Warning>
      ))}
    </>
  );
};
