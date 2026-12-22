import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';

import Dot from '../../../common/Dot';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { StatusChangeEmailNotice } from '../../../common/StatusChangeEmailNotice';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { enrollmentStatusMailTemplate } from '../../../../helpers/enrollmentStatusEmail';
import { ACCEPT_APPLICATIONS } from '../../../../queries/acceptApplications';
import { RATED_APPLICATIONS } from '../../../../queries/declineApplications';
import { AcceptApplications, AcceptApplicationsVariables } from '../../../../queries/__generated__/AcceptApplications';
import { RatedApplications, RatedApplicationsVariables } from '../../../../queries/__generated__/RatedApplications';
import { AcceptanceNotices, Warning } from './AcceptanceNotices';
import { DeclineNotices } from './DeclineNotices';
import { freePlacesOf } from './overbooking';
import { DeclineResult, NOBODY_DECLINED, useDeclineApplications, useDeclineRefunds } from './useDeclineApplications';

export interface RatingDecisionResult {
  accepted: number;
  /** Shown as accepted, but withdrawn, decided or rated differently since, or without a place now. */
  acceptLeftAlone: number;
  declined: DeclineResult;
}

/**
 * Accepts everyone rated green and declines everyone rated red, on a course with application and
 * payment (issue #2364). Accepting stays within the free places of the course, in application
 * order, as invitations by rating do; the others stay undecided. Whoever is declined gets the full
 * amount back.
 */
export const DecideByRatingDialog: FC<{
  courseId: number;
  registrationType: string | null;
  open: boolean;
  /** Closed without deciding. */
  onClose: () => void;
  onDecided: (result: RatingDecisionResult) => void;
  /** Nobody was accepted or declined. */
  onError: (message: string) => void;
}> = ({ courseId, registrationType, open, onClose, onDecided, onError }) => {
  const t = useTranslations('manageCourse');
  const [isDeciding, setIsDeciding] = useState(false);
  const { decline, processed } = useDeclineApplications(courseId);
  const [acceptApplications] = useRoleMutation<AcceptApplications, AcceptApplicationsVariables>(ACCEPT_APPLICATIONS);

  const rated = useRoleQuery<RatedApplications, RatedApplicationsVariables>(RATED_APPLICATIONS, {
    variables: { courseId },
    skip: !open,
    fetchPolicy: 'network-only',
  });
  const course = (open && !rated.loading && rated.data?.Course_by_pk) || null;
  const green = course?.ToAccept ?? [];
  const red = course?.ToDecline ?? [];
  const preview = useDeclineRefunds(courseId, red.length > 0 ? red.map(({ id }) => id) : null);

  const toAccept = green.slice(0, freePlacesOf(course) ?? green.length);
  const withheldCount = green.length - toAccept.length;
  const toDecline = red.filter(({ id }) => !preview.notCollectedIds.has(id));
  const declineIds = new Set(toDecline.map(({ id }) => id));

  const hasError = !!rated.error || preview.error != null;
  const isReady = !!course && !preview.loading && !hasError;
  const hasDecisions = toAccept.length > 0 || toDecline.length > 0;

  const handleConfirm = async () => {
    if (!hasDecisions || isDeciding) return;
    setIsDeciding(true);
    let result: RatingDecisionResult;
    try {
      // A decline is final: whoever was decided or rated differently while the dialog was open is
      // left alone, and nobody is accepted beyond the places free now.
      const { data } = await rated.refetch();
      const now = data?.Course_by_pk;
      if (!now) throw new Error('The course could not be read again');
      const stillGreen = new Set(now.ToAccept.map(({ id }) => id));
      const stillRed = new Set(now.ToDecline.map(({ id }) => id));
      const acceptIds = toAccept.map(({ id }) => id).filter((id) => stillGreen.has(id));
      const acceptNow = acceptIds.slice(0, freePlacesOf(now) ?? acceptIds.length);
      const declineNow = [...declineIds].filter((id) => stillRed.has(id));

      const answer = acceptNow.length
        ? await acceptApplications({ variables: { courseId, enrollmentIds: acceptNow } })
        : null;
      const accepted = answer?.data?.update_CourseEnrollment?.affected_rows ?? 0;
      const declined = declineNow.length ? await decline(declineNow) : NOBODY_DECLINED;
      result = {
        accepted,
        acceptLeftAlone: toAccept.length - accepted,
        declined: { ...declined, leftAlone: declined.leftAlone + declineIds.size - declineNow.length },
      };
    } catch (error) {
      console.error('DecideByRatingDialog: deciding by rating failed', error);
      onError(t('bulk_actions.by_rating_error'));
      return;
    } finally {
      setIsDeciding(false);
    }
    onDecided(result);
  };

  return (
    <QuestionConfirmationDialog
      open={open}
      title={t('bulk_actions.by_rating_dialog_title')}
      onClose={() => !isDeciding && onClose()}
      onConfirm={handleConfirm}
      confirmDisabled={!isReady || !hasDecisions || isDeciding}
      confirmationText={t('bulk_actions.by_rating_confirm')}
      question=""
    >
      {!isReady && (
        <p className={hasError ? 'text-error' : 'text-label-secondary'}>
          {t(hasError ? 'bulk_actions.by_rating_load_error' : 'bulk_actions.by_rating_loading')}
        </p>
      )}
      {isReady && (
        <div className="space-y-6">
          <section className="space-y-2 text-sm">
            <p className="flex items-center gap-2 text-base">
              <Dot color="lightgreen" />
              {t('bulk_actions.by_rating_accept_count', { count: toAccept.length })}
            </p>
            {green.length > 0 && <AcceptanceNotices course={course} applications={toAccept} />}
            {withheldCount > 0 && <Warning>{t('bulk_actions.by_rating_withheld', { count: withheldCount })}</Warning>}
          </section>
          <section className="space-y-2 text-sm">
            <p className="flex items-center gap-2 text-base">
              <Dot color="red" />
              {t('bulk_actions.by_rating_decline_count', { count: toDecline.length })}
            </p>
            <DeclineNotices
              refunds={preview.refunds.filter((r) => declineIds.has(r.enrollmentId))}
              notCollectedCount={red.length - toDecline.length}
            />
            {isDeciding && toDecline.length > 0 && (
              <p className="text-label-secondary" role="status">
                {t('bulk_actions.decline_progress', { done: processed, count: toDecline.length })}
              </p>
            )}
          </section>
          {hasDecisions && (
            <StatusChangeEmailNotice
              courseId={courseId}
              emails={[
                {
                  template: enrollmentStatusMailTemplate({ oldStatus: 'APPLIED', newStatus: 'CONFIRMED', registrationType }),
                  count: toAccept.length,
                },
                {
                  template: enrollmentStatusMailTemplate({ oldStatus: 'APPLIED', newStatus: 'REJECTED' }),
                  count: toDecline.length,
                },
              ]}
            />
          )}
        </div>
      )}
    </QuestionConfirmationDialog>
  );
};
