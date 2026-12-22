import { FC, ReactNode, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdWarningAmber } from 'react-icons/md';
import { capacityExceededBy } from '@opencampus/ticket-rules';

import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { StatusChangeEmailNotice } from '../../../common/StatusChangeEmailNotice';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { enrollmentStatusMailTemplate } from '../../../../helpers/enrollmentStatusEmail';
import { toRulesTicket } from '../../../../helpers/ticket';
import { ACCEPT_APPLICATIONS, APPLICATIONS_TO_ACCEPT } from '../../../../queries/acceptApplications';
import { AcceptApplications, AcceptApplicationsVariables } from '../../../../queries/__generated__/AcceptApplications';
import {
  ApplicationsToAccept,
  ApplicationsToAcceptVariables,
  ApplicationsToAccept_Course_by_pk_CourseEnrollments,
} from '../../../../queries/__generated__/ApplicationsToAccept';
import { freePlacesOf, overbookingOf } from './overbooking';

/** What someone bought, for the Ticket rules: the add-ons of their current Order only. */
const choiceOf = (application: ApplicationsToAccept_Course_by_pk_CourseEnrollments) => ({
  tierId: application.ticketOptionId == null ? null : String(application.ticketOptionId),
  addonIds: application.TicketAddons.filter((addon) => addon.orderId === application.orderId).map((addon) =>
    String(addon.ticketOptionId)
  ),
});

const Warning: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="flex items-start gap-2 text-warning" role="alert">
    <MdWarningAmber className="mt-0.5 flex-shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/**
 * Accepts applicants on a course with application and payment (issue #2363): confirmed at once,
 * without an invitation or a deadline, as they have paid already. Who can still be accepted and how
 * many places are left is read when the dialog opens. Accepting beyond the places of the course, a
 * tier or an add-on is the organizer's decision, so the dialog only warns.
 */
export const AcceptApplicationsDialog: FC<{
  courseId: number;
  registrationType: string | null;
  /** The enrollments to accept; null while the dialog is closed. */
  enrollmentIds: number[] | null;
  /** Closed without accepting anyone. */
  onClose: () => void;
  /** `leftAlone` were withdrawn or decided while the dialog was open. */
  onAccepted: (result: { accepted: number; leftAlone: number }) => void;
  onError: (message: string) => void;
}> = ({ courseId, registrationType, enrollmentIds, onClose, onAccepted, onError }) => {
  const t = useTranslations('manageCourse');
  const [isAccepting, setIsAccepting] = useState(false);

  const { data, loading, error } = useRoleQuery<ApplicationsToAccept, ApplicationsToAcceptVariables>(
    APPLICATIONS_TO_ACCEPT,
    {
      variables: { courseId, enrollmentIds: enrollmentIds ?? [] },
      skip: !enrollmentIds,
      fetchPolicy: 'network-only',
    }
  );
  const [acceptApplications] = useRoleMutation<AcceptApplications, AcceptApplicationsVariables>(ACCEPT_APPLICATIONS);

  useEffect(() => {
    if (error) console.error('AcceptApplicationsDialog: failed to load the applications', error);
  }, [error]);

  const course = (!loading && !error && data?.Course_by_pk) || null;
  const applications = course?.CourseEnrollments ?? [];
  const chosenCount = enrollmentIds?.length ?? 0;
  const count = applications.length;

  // Applied before the course asked for payment: a real application, but nothing was paid.
  const notPaidCount = applications.filter(({ orderId }) => orderId == null).length;
  const freePlaces = freePlacesOf(course);
  const overbooking = overbookingOf(freePlaces, count);
  const exceededOptions = capacityExceededBy(toRulesTicket(course?.Ticket), applications.map(choiceOf));

  const handleConfirm = async () => {
    if (count === 0 || isAccepting) return;
    setIsAccepting(true);
    try {
      const result = await acceptApplications({
        variables: { courseId, enrollmentIds: applications.map(({ id }) => id) },
      });
      const accepted = result.data?.update_CourseEnrollment?.affected_rows ?? 0;
      onAccepted({ accepted, leftAlone: count - accepted });
    } catch (acceptError) {
      console.error('AcceptApplicationsDialog: accepting applications failed', acceptError);
      onError(t('bulk_actions.accept_error'));
    } finally {
      setIsAccepting(false);
    }
  };

  const question = () => {
    if (!course) return '';
    if (count === 0) return t('bulk_actions.accept_none', { count: chosenCount });
    if (count > 1) return t('bulk_actions.accept_question', { count });
    const { firstName, lastName } = applications[0].User;
    return t('bulk_actions.accept_question_single', { name: `${firstName} ${lastName}`.trim() });
  };

  return (
    <QuestionConfirmationDialog
      open={enrollmentIds != null}
      title={t('bulk_actions.accept_dialog_title', { count: chosenCount })}
      onClose={() => !isAccepting && onClose()}
      onConfirm={handleConfirm}
      confirmDisabled={count === 0 || isAccepting}
      confirmationText={t('bulk_actions.accept_confirm')}
      question={question()}
    >
      {!course && (
        <p className={error ? 'text-error' : 'text-label-secondary'}>
          {t(error ? 'bulk_actions.accept_load_error' : 'bulk_actions.accept_loading')}
        </p>
      )}
      {count > 0 && (
        <>
          <div className="mt-3 space-y-2 text-sm">
            {chosenCount > count && (
              <p className="text-label-secondary">{t('bulk_actions.accept_skipped', { count: chosenCount - count })}</p>
            )}
            {notPaidCount > 0 && <Warning>{t('bulk_actions.accept_not_paid', { count: notPaidCount })}</Warning>}
            {freePlaces != null && (
              <p className="text-label-secondary">{t('bulk_actions.free_places', { count: freePlaces })}</p>
            )}
            {overbooking > 0 && course?.maxParticipants != null && (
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
          </div>
          <StatusChangeEmailNotice
            courseId={courseId}
            emails={[
              {
                template: enrollmentStatusMailTemplate({
                  oldStatus: 'APPLIED',
                  newStatus: 'CONFIRMED',
                  registrationType,
                }),
                count,
              },
            ]}
          />
        </>
      )}
    </QuestionConfirmationDialog>
  );
};
