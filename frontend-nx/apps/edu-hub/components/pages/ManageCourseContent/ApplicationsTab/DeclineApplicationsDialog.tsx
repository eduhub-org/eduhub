import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';

import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { StatusChangeEmailNotice } from '../../../common/StatusChangeEmailNotice';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { enrollmentStatusMailTemplate } from '../../../../helpers/enrollmentStatusEmail';
import { APPLICATIONS_TO_DECLINE } from '../../../../queries/declineApplications';
import {
  ApplicationsToDecline,
  ApplicationsToDeclineVariables,
} from '../../../../queries/__generated__/ApplicationsToDecline';
import { DeclineNotices } from './DeclineNotices';
import { DeclineResult, useDeclineApplications, useDeclineRefunds } from './useDeclineApplications';

/**
 * Declines applicants on a course with application and payment (issue #2364). Each gets the full
 * amount back, whatever they paid; nothing can be kept, and the decline is final. Someone declined
 * already is only included when their refund is still missing, so that it can be tried again.
 */
export const DeclineApplicationsDialog: FC<{
  courseId: number;
  /** The enrollments to decline; null while the dialog is closed. */
  enrollmentIds: number[] | null;
  /** Closed without declining anyone. */
  onClose: () => void;
  onDeclined: (result: DeclineResult) => void;
}> = ({ courseId, enrollmentIds, onClose, onDeclined }) => {
  const t = useTranslations('manageCourse');
  const [isDeclining, setIsDeclining] = useState(false);
  const { decline, processed } = useDeclineApplications(courseId);

  const found = useRoleQuery<ApplicationsToDecline, ApplicationsToDeclineVariables>(APPLICATIONS_TO_DECLINE, {
    variables: { courseId, enrollmentIds: enrollmentIds ?? [] },
    skip: !enrollmentIds,
    fetchPolicy: 'network-only',
  });
  const applications = (enrollmentIds && !found.loading && found.data?.Course_by_pk?.CourseEnrollments) || [];
  const preview = useDeclineRefunds(courseId, applications.length > 0 ? applications.map(({ id }) => id) : null);

  const isLoading = found.loading || preview.loading;
  const hasError = !!found.error || preview.error != null;
  const isReady = !isLoading && !hasError;

  const refundableIds = new Set(preview.refunds.filter((r) => r.refundable).map((r) => r.enrollmentId));
  const undecided = applications.filter(({ status }) => status !== 'REJECTED');
  const toDecline = undecided.filter(({ id }) => !preview.notCollectedIds.has(id));
  const toRetry = applications.filter(({ id, status }) => status === 'REJECTED' && refundableIds.has(id));
  const included = new Set([...toDecline, ...toRetry].map(({ id }) => id));
  const notCollectedCount = undecided.length - toDecline.length;

  const chosenCount = enrollmentIds?.length ?? 0;
  const count = toDecline.length;
  const skippedCount = chosenCount - included.size - notCollectedCount;

  const handleConfirm = async () => {
    if (included.size === 0 || isDeclining) return;
    setIsDeclining(true);
    const result = await decline(
      toDecline.map(({ id }) => id),
      toRetry.map(({ id }) => id)
    );
    setIsDeclining(false);
    onDeclined(result);
  };

  const question = () => {
    if (!isReady) return '';
    if (count === 0) return toRetry.length > 0 ? '' : t('bulk_actions.decline_none', { count: chosenCount });
    if (count > 1) return t('bulk_actions.decline_question', { count });
    const { firstName, lastName } = toDecline[0].User;
    return t('bulk_actions.decline_question_single', { name: `${firstName} ${lastName}`.trim() });
  };

  return (
    <QuestionConfirmationDialog
      open={enrollmentIds != null}
      title={t('bulk_actions.decline_dialog_title', { count: chosenCount })}
      onClose={() => !isDeclining && onClose()}
      onConfirm={handleConfirm}
      confirmDisabled={!isReady || included.size === 0 || isDeclining}
      confirmationText={t('bulk_actions.decline_confirm')}
      question={question()}
    >
      {!isReady && (
        <p className={hasError ? 'text-error' : 'text-label-secondary'}>
          {t(hasError ? 'bulk_actions.decline_load_error' : 'bulk_actions.refund_loading')}
        </p>
      )}
      {isReady && (
        <div className="mt-3 space-y-2 text-sm">
          {toRetry.length > 0 && <p>{t('bulk_actions.decline_retry', { count: toRetry.length })}</p>}
          <DeclineNotices
            refunds={preview.refunds.filter((r) => included.has(r.enrollmentId))}
            notCollectedCount={notCollectedCount}
          />
          {included.size > 0 && skippedCount > 0 && (
            <p className="text-label-secondary">{t('bulk_actions.decline_skipped', { count: skippedCount })}</p>
          )}
          {isDeclining && (
            <p className="text-label-secondary" role="status">
              {t('bulk_actions.decline_progress', { done: processed, count: included.size })}
            </p>
          )}
        </div>
      )}
      {isReady && count > 0 && (
        <StatusChangeEmailNotice
          courseId={courseId}
          emails={[{ template: enrollmentStatusMailTemplate({ oldStatus: 'APPLIED', newStatus: 'REJECTED' }), count }]}
        />
      )}
    </QuestionConfirmationDialog>
  );
};
