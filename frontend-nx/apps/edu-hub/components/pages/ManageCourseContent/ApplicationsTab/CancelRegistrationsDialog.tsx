import { FC, ReactNode, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { formatCents } from '../../../../helpers/ticket';
import { CANCEL_ENROLLMENTS, ENROLLMENT_REFUNDS } from '../../../../queries/ticketRefunds';
import {
  CancelEnrollments,
  CancelEnrollmentsVariables,
  CancelEnrollments_cancelEnrollments,
} from '../../../../queries/__generated__/CancelEnrollments';
import { EnrollmentRefunds, EnrollmentRefundsVariables } from '../../../../queries/__generated__/EnrollmentRefunds';
import { EnrollmentCancellationStatus, RefundBlockReason } from '../../../../__generated__/globalTypes';

/**
 * Confirms cancelling registrations and, for paid Tickets, whether to refund them (issue #2338).
 * The refund is the organizer's decision: cancellation fees are not computed, it is all of each
 * Ticket's amount or nothing. Registrations without a Ticket are refunded in Stripe by hand.
 */
export const CancelRegistrationsDialog: FC<{
  courseId: number;
  /** The registrations to cancel; null while the dialog is closed. */
  enrollmentIds: number[] | null;
  /** Closed without cancelling. */
  onClose: () => void;
  onCancelled: (result: CancelEnrollments_cancelEnrollments) => void;
  onError: (message: string) => void;
  /** Below the refund, e.g. the mail the cancellation sends. */
  children?: ReactNode;
}> = ({ courseId, enrollmentIds, onClose, onCancelled, onError, children }) => {
  const t = useTranslations('manageCourse');
  const locale = useLocale();
  const [refund, setRefund] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (enrollmentIds) setRefund(true);
  }, [enrollmentIds]);

  const preview = useRoleQuery<EnrollmentRefunds, EnrollmentRefundsVariables>(ENROLLMENT_REFUNDS, {
    variables: { courseId, enrollmentIds: enrollmentIds ?? [] },
    skip: !enrollmentIds,
    fetchPolicy: 'network-only',
  });
  const [cancelEnrollments] = useRoleMutation<CancelEnrollments, CancelEnrollmentsVariables>(CANCEL_ENROLLMENTS);

  const answer = preview.data?.enrollmentRefunds;
  const previewError = preview.error?.message ?? (answer && !answer.success ? answer.error ?? answer.messageKey : null);
  const refunds = answer?.refunds ?? [];
  // Paid Tickets: refundable now, or once their direct debit is collected.
  const paid = refunds.filter((r) => r.refundable || r.reason === RefundBlockReason.NOT_COLLECTED);
  const paidTotal = paid.reduce((sum, r) => sum + r.amount, 0);
  const notCollected = refunds.filter((r) => r.reason === RefundBlockReason.NOT_COLLECTED).length;
  const alreadyRefunded = refunds.filter((r) => r.reason === RefundBlockReason.ALREADY_REFUNDED).length;
  const asksRefund = paid.length > 0;
  const wantsRefund = asksRefund && refund;

  const handleConfirm = async () => {
    if (!enrollmentIds || isCancelling) return;
    setIsCancelling(true);
    try {
      const result = await cancelEnrollments({
        variables: { courseId, enrollmentIds, status: EnrollmentCancellationStatus.CANCELLED, refund: wantsRefund },
      });
      const outcome = result.data?.cancelEnrollments;
      if (!outcome?.success) {
        onError(
          outcome?.messageKey === 'NOT_COLLECTED'
            ? t('bulk_actions.refund_not_collected', { count: Math.max(notCollected, 1) })
            : t('bulk_actions.cancel_registrations_error', { error: outcome?.error ?? outcome?.messageKey ?? '' })
        );
        return;
      }
      onCancelled(outcome);
    } catch (error) {
      onError(
        t('bulk_actions.cancel_registrations_error', { error: error instanceof Error ? error.message : String(error) })
      );
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <QuestionConfirmationDialog
      open={enrollmentIds != null}
      onClose={() => !isCancelling && onClose()}
      onConfirm={handleConfirm}
      // Without the preview nobody knows whether paid Tickets are among them.
      confirmDisabled={isCancelling || preview.loading || !!previewError || (wantsRefund && notCollected > 0)}
      confirmationText={t('bulk_actions.cancel_registrations_confirm')}
      question={t('bulk_actions.cancel_registrations_question', { count: enrollmentIds?.length ?? 0 })}
    >
      <div className="mt-3 space-y-2 text-sm">
        {preview.loading && <p className="text-label-secondary">{t('bulk_actions.refund_loading')}</p>}
        {previewError && <p className="text-error">{t('bulk_actions.refund_preview_error', { error: previewError })}</p>}
        {!preview.loading && asksRefund && (
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={refund}
              disabled={isCancelling}
              onChange={(e) => setRefund(e.target.checked)}
            />
            <span>
              {t('bulk_actions.refund_tickets', {
                count: paid.length,
                amount: formatCents(paidTotal, locale),
              })}
              <span className="block text-label-secondary">{t('bulk_actions.refund_tickets_hint')}</span>
            </span>
          </label>
        )}
        {wantsRefund && notCollected > 0 && (
          <p className="text-warning">{t('bulk_actions.refund_not_collected', { count: notCollected })}</p>
        )}
        {alreadyRefunded > 0 && (
          <p className="text-label-secondary">{t('bulk_actions.refund_already', { count: alreadyRefunded })}</p>
        )}
        <p className="text-label-secondary">{t('bulk_actions.refund_by_hand_note')}</p>
      </div>
      {children}
    </QuestionConfirmationDialog>
  );
};
