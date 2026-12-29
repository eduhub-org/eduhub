import { FC, useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { WithdrawApplication, WithdrawApplicationVariables } from '../../../../queries/__generated__/WithdrawApplication';
import { WITHDRAW_APPLICATION } from '../../../../queries/withdrawApplication';
import { formatCents } from '../../../../helpers/ticket';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';

import { participationExitButtonClassName } from './ParticipationExitButton';

/** What to tell the applicant. A problem must be read; it stays until closed. */
export interface WithdrawalOutcome {
  message: string;
  isProblem: boolean;
}

interface WithdrawApplicationButtonProps {
  enrollmentId: number;
  courseTitle: string;
  /** What the applicant gets back, in cents (`withdrawalRefund`). */
  refund: number;
  /**
   * Called once the server has answered, or could not be reached, so the page can refetch and show
   * the message: this button is gone when the application has ended or was decided meanwhile.
   */
  onWithdrawn?: (outcome: WithdrawalOutcome) => void;
}

/**
 * The way out of an application with payment that nobody has decided on (#2366): the applicant ends
 * it themselves and gets the full amount back. Takes the place of `ParticipationExitButton`, which is
 * for unpaid registrations, and of `CancellationRequestButton`, which is for accepted people.
 */
export const WithdrawApplicationButton: FC<WithdrawApplicationButtonProps> = ({
  enrollmentId,
  courseTitle,
  refund,
  onWithdrawn,
}) => {
  const t = useTranslations('course.WithdrawApplication');
  const locale = useLocale();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [withdrawApplication] = useRoleMutation<WithdrawApplication, WithdrawApplicationVariables>(
    WITHDRAW_APPLICATION
  );

  const amount = formatCents(refund, locale);

  const withdraw = useCallback(async (): Promise<WithdrawalOutcome> => {
    try {
      const { data } = await withdrawApplication({ variables: { enrollmentId } });
      const result = data?.withdrawApplication;
      if (result?.messageKey === 'NOT_WITHDRAWABLE') return { message: t('not_withdrawable'), isProblem: true };
      if (!result?.success) return { message: t('failed'), isProblem: true };
      if (result.messageKey === 'REFUND_FAILED') return { message: t('refund_failed', { amount }), isProblem: true };
      return { message: t(result.owedRefundTotal ? 'withdrawn_refund_later' : 'withdrawn', { amount }), isProblem: false };
    } catch {
      return { message: t('failed'), isProblem: true };
    }
  }, [amount, enrollmentId, t, withdrawApplication]);

  const handleConfirm = useCallback(async () => {
    setIsSubmitting(true);
    const outcome = await withdraw();
    setIsSubmitting(false);
    setIsConfirming(false);
    onWithdrawn?.(outcome);
  }, [onWithdrawn, withdraw]);

  return (
    <>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={() => setIsConfirming(true)}
        className={participationExitButtonClassName}
      >
        {t('withdraw')}
      </button>
      <QuestionConfirmationDialog
        open={isConfirming}
        onClose={() => setIsConfirming(false)}
        onConfirm={handleConfirm}
        confirmDisabled={isSubmitting}
        title={t('withdraw')}
        confirmationText={t('withdraw')}
        question={t('confirm', { title: courseTitle, amount })}
      >
        <p className="mt-4">{t('refund_note')}</p>
      </QuestionConfirmationDialog>
    </>
  );
};

export default WithdrawApplicationButton;
