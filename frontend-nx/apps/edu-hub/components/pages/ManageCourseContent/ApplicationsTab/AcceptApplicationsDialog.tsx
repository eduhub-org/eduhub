import { FC, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { StatusChangeEmailNotice } from '../../../common/StatusChangeEmailNotice';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { enrollmentStatusMailTemplate } from '../../../../helpers/enrollmentStatusEmail';
import { ACCEPT_APPLICATIONS, APPLICATIONS_TO_ACCEPT } from '../../../../queries/acceptApplications';
import { AcceptApplications, AcceptApplicationsVariables } from '../../../../queries/__generated__/AcceptApplications';
import { ApplicationsToAccept, ApplicationsToAcceptVariables } from '../../../../queries/__generated__/ApplicationsToAccept';
import { AcceptanceNotices } from './AcceptanceNotices';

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
      {course && count > 0 && (
        <>
          <div className="mt-3 space-y-2 text-sm">
            {chosenCount > count && (
              <p className="text-label-secondary">{t('bulk_actions.accept_skipped', { count: chosenCount - count })}</p>
            )}
            <AcceptanceNotices course={course} applications={applications} />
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
