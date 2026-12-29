import { FC, ReactNode, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { centsToEuroInput, formatCents, parseEuroToCents } from '../../../../helpers/ticket';
import { CANCEL_ENROLLMENTS, ENROLLMENT_REFUNDS } from '../../../../queries/ticketRefunds';
import {
  CancelEnrollments,
  CancelEnrollmentsVariables,
  CancelEnrollments_cancelEnrollments,
} from '../../../../queries/__generated__/CancelEnrollments';
import {
  EnrollmentRefunds,
  EnrollmentRefundsVariables,
  EnrollmentRefunds_enrollmentRefunds_refunds,
} from '../../../../queries/__generated__/EnrollmentRefunds';
import { EnrollmentCancellationStatus, RefundBlockReason } from '../../../../__generated__/globalTypes';
import { isRefundedLater } from './useDeclineApplications';

/**
 * Confirms cancelling registrations and, for paid Tickets, whether and how much to refund (issue
 * #2338). The refund is the organizer's decision: cancellation fees are not computed. Each Ticket is
 * refunded in full unless the organizer lowers its amount, keeping the rest as a fee; the server
 * checks the amount again. An application nobody has accepted yet is the exception: it is refunded in
 * full, whatever the organizer chooses (#2364), once its direct debit is collected if need be (#2365). Registrations without a Ticket are refunded in Stripe by hand.
 */
export const CancelRegistrationsDialog: FC<{
  courseId: number;
  /** The registrations to cancel; null while the dialog is closed. */
  enrollmentIds: number[] | null;
  /** Whose registration each is, to label its refund amount. */
  participantNames?: Record<number, string>;
  /** Closed without cancelling. */
  onClose: () => void;
  onCancelled: (result: CancelEnrollments_cancelEnrollments) => void;
  onError: (message: string) => void;
  /** Below the refund: the mails the cancellation sends, given what it would refund. */
  children?: (refunds: EnrollmentRefunds_enrollmentRefunds_refunds[]) => ReactNode;
}> = ({ courseId, enrollmentIds, participantNames = {}, onClose, onCancelled, onError, children }) => {
  const t = useTranslations('manageCourse');
  const locale = useLocale();
  const [refund, setRefund] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);

  // The euro text typed per Ticket; none means its full amount.
  const [amountTexts, setAmountTexts] = useState<Record<number, string>>({});

  useEffect(() => {
    if (enrollmentIds) {
      setRefund(true);
      setAmountTexts({});
    }
  }, [enrollmentIds]);

  const preview = useRoleQuery<EnrollmentRefunds, EnrollmentRefundsVariables>(ENROLLMENT_REFUNDS, {
    variables: { courseId, enrollmentIds: enrollmentIds ?? [] },
    skip: !enrollmentIds,
    fetchPolicy: 'network-only',
  });
  const [cancelEnrollments] = useRoleMutation<CancelEnrollments, CancelEnrollmentsVariables>(CANCEL_ENROLLMENTS);

  const answer = preview.data?.enrollmentRefunds;
  const previewError = preview.error?.message ?? (answer && !answer.success ? answer.error ?? answer.messageKey : null);
  useEffect(() => {
    if (previewError) console.error('Checking the refunds failed:', previewError);
  }, [previewError]);
  const refunds = answer?.refunds ?? [];
  // Paid Tickets: refundable now, or once their direct debit is collected.
  const allPaid = refunds.filter((r) => r.refundable || r.reason === RefundBlockReason.NOT_COLLECTED);
  const undecided = allPaid.filter((r) => r.fullRefundOnly);
  const undecidedTotal = undecided.reduce((sum, r) => sum + r.amount, 0);
  const undecidedNotCollected = undecided.filter(isRefundedLater).length;
  // Whose refund the organizer decides about.
  const paid = allPaid.filter((r) => !r.fullRefundOnly);
  const paidTotal = paid.reduce((sum, r) => sum + r.amount, 0);
  const notCollected = paid.filter((r) => r.reason === RefundBlockReason.NOT_COLLECTED).length;
  const alreadyOwed = refunds.filter((r) => r.reason === RefundBlockReason.REFUND_OWED).length;
  const alreadyRefunded = refunds.filter((r) => r.reason === RefundBlockReason.ALREADY_REFUNDED).length;
  const asksRefund = paid.length > 0;
  const wantsRefund = asksRefund && refund;

  // What each refundable Ticket gets back: null while its text is not an amount up to its price.
  const refundChoices = paid
    .filter((r) => r.refundable)
    .map((r) => {
      const text = amountTexts[r.enrollmentId];
      const cents = text == null ? r.amount : parseEuroToCents(text);
      return { ...r, chosen: cents != null && cents <= r.amount ? cents : null };
    });
  const amountsInvalid = wantsRefund && refundChoices.some((r) => r.chosen == null);
  const refundTotal = refundChoices.reduce((sum, r) => sum + (r.chosen ?? 0), 0);
  const refundAmounts = refundChoices
    .filter((r) => r.chosen != null && r.chosen < r.amount)
    .map((r) => ({ enrollmentId: r.enrollmentId, amount: r.chosen as number }));

  const handleConfirm = async () => {
    if (!enrollmentIds || isCancelling) return;
    setIsCancelling(true);
    try {
      const result = await cancelEnrollments({
        variables: {
          courseId,
          enrollmentIds,
          status: EnrollmentCancellationStatus.CANCELLED,
          refund: wantsRefund,
          refundAmounts: wantsRefund && refundAmounts.length > 0 ? refundAmounts : null,
        },
      });
      const outcome = result.data?.cancelEnrollments;
      if (!outcome?.success) {
        console.error('Cancelling registrations failed:', outcome?.messageKey, outcome?.error);
        onError(
          outcome?.messageKey === 'NOT_COLLECTED'
            ? t('bulk_actions.refund_not_collected', { count: Math.max(notCollected, 1) })
            : t('bulk_actions.cancel_registrations_error')
        );
        return;
      }
      onCancelled(outcome);
    } catch (error) {
      console.error('Cancelling registrations failed:', error);
      onError(t('bulk_actions.cancel_registrations_error'));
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
      confirmDisabled={
        isCancelling ||
        preview.loading ||
        !!previewError ||
        amountsInvalid ||
        (wantsRefund && notCollected > 0)
      }
      confirmationText={t('bulk_actions.cancel_registrations_confirm')}
      question={t('bulk_actions.cancel_registrations_question', { count: enrollmentIds?.length ?? 0 })}
    >
      <div className="mt-3 space-y-2 text-sm">
        {preview.loading && <p className="text-label-secondary">{t('bulk_actions.refund_loading')}</p>}
        {previewError && <p className="text-error">{t('bulk_actions.refund_preview_error')}</p>}
        {!preview.loading && undecided.length > 0 && (
          <p>
            {t('bulk_actions.refund_undecided', {
              count: undecided.length,
              amount: formatCents(undecidedTotal, locale),
            })}
          </p>
        )}
        {undecidedNotCollected > 0 && (
          <p>{t('bulk_actions.refund_undecided_not_collected', { count: undecidedNotCollected })}</p>
        )}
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
        {wantsRefund && refundChoices.length > 0 && (
          <div className="space-y-2 pl-6">
            {refundChoices.map((r) => (
              <label key={r.enrollmentId} className="flex flex-wrap items-center gap-2">
                <span className="min-w-[8rem]">
                  {t('bulk_actions.refund_amount_label', {
                    name: participantNames[r.enrollmentId] ?? `#${r.enrollmentId}`,
                  })}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-24 rounded border border-border-primary bg-fill-primary p-1 text-right text-label-primary"
                  value={amountTexts[r.enrollmentId] ?? centsToEuroInput(r.amount, locale)}
                  disabled={isCancelling}
                  aria-invalid={r.chosen == null}
                  onChange={(e) => setAmountTexts((texts) => ({ ...texts, [r.enrollmentId]: e.target.value }))}
                />
                <span className="text-label-secondary">
                  {t('bulk_actions.refund_amount_of', { amount: formatCents(r.amount, locale) })}
                </span>
                {r.chosen == null && (
                  <span className="w-full text-error">
                    {t('bulk_actions.refund_amount_invalid', { amount: formatCents(r.amount, locale) })}
                  </span>
                )}
              </label>
            ))}
            {refundTotal < paidTotal && !amountsInvalid && notCollected === 0 && (
              <p className="text-label-secondary">
                {t('bulk_actions.refund_fee_kept', {
                  refund: formatCents(refundTotal, locale),
                  fee: formatCents(paidTotal - refundTotal, locale),
                })}
              </p>
            )}
          </div>
        )}
        {wantsRefund && notCollected > 0 && (
          <p className="text-warning">{t('bulk_actions.refund_not_collected', { count: notCollected })}</p>
        )}
        {alreadyOwed > 0 && (
          <p className="text-label-secondary">{t('bulk_actions.refund_owed_already', { count: alreadyOwed })}</p>
        )}
        {alreadyRefunded > 0 && (
          <p className="text-label-secondary">{t('bulk_actions.refund_already', { count: alreadyRefunded })}</p>
        )}
        <p className="text-label-secondary">{t('bulk_actions.refund_by_hand_note')}</p>
      </div>
      {!preview.loading && children?.(refunds)}
    </QuestionConfirmationDialog>
  );
};
