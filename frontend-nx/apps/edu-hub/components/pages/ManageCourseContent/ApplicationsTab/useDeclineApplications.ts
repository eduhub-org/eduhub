import { useState } from 'react';

import { StatusChangeEmail } from '../../../common/StatusChangeEmailNotice';
import { enrollmentStatusMailTemplate } from '../../../../helpers/enrollmentStatusEmail';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { CANCEL_ENROLLMENTS, ENROLLMENT_REFUNDS } from '../../../../queries/ticketRefunds';
import { CancelEnrollments, CancelEnrollmentsVariables } from '../../../../queries/__generated__/CancelEnrollments';
import {
  EnrollmentRefunds,
  EnrollmentRefundsVariables,
  EnrollmentRefunds_enrollmentRefunds_refunds,
} from '../../../../queries/__generated__/EnrollmentRefunds';
import { EnrollmentCancellationStatus, RefundBlockReason } from '../../../../__generated__/globalTypes';

/**
 * People declined per request. Each refund takes Stripe about a second and Hasura gives up on an
 * action after 30, so "everyone rated red" goes out in several requests. If one fails, whoever is in
 * the next ones is still undecided and can be declined again.
 */
export const DECLINES_PER_REQUEST = 10;

export interface DeclineResult {
  declined: number;
  /** Withdrawn or decided meanwhile, so not declined. */
  leftAlone: number;
  refundedCount: number;
  /** Cents. */
  refundTotal: number;
  failedRefundCount: number;
  /** Refunds that follow once the direct debit is collected; their total in cents. */
  owedRefundCount: number;
  owedRefundTotal: number;
  /** A request failed, so whoever came after it is still undecided. */
  stopped: boolean;
}

export const NOBODY_DECLINED: DeclineResult = {
  declined: 0,
  leftAlone: 0,
  refundedCount: 0,
  refundTotal: 0,
  failedRefundCount: 0,
  owedRefundCount: 0,
  owedRefundTotal: 0,
  stopped: false,
};

type Refund = EnrollmentRefunds_enrollmentRefunds_refunds;

/** Nobody accepted it and its direct debit is still being collected: refunded by itself when the money arrives. */
export const isRefundedLater = (refund: Refund) =>
  refund.fullRefundOnly && refund.reason === RefundBlockReason.NOT_COLLECTED;

/** Whether declining pays anything back, now or later. */
export const isRefundedByDeclining = (refund: Refund) => refund.refundable || isRefundedLater(refund);

/** Whether the mail about the end of this application names its full refund, also one owed since an earlier end. */
export const isRefundAnnounced = (refund: Refund) =>
  refund.fullRefundOnly && refund.reason !== RefundBlockReason.ALREADY_REFUNDED;

/** The mails ending these registrations sends: to those whose refund is announced the one that names it. */
export const endEmails = (
  newStatus: 'REJECTED' | 'CANCELLED',
  enrollmentIds: number[],
  refunds: Refund[]
): StatusChangeEmail[] => {
  const announced = new Set(refunds.filter(isRefundAnnounced).map((r) => r.enrollmentId));
  const count = enrollmentIds.filter((id) => announced.has(id)).length;
  return [
    { refundsApplication: true, count },
    { refundsApplication: false, count: enrollmentIds.length - count },
  ].map((mail) => ({
    template: enrollmentStatusMailTemplate({
      oldStatus: 'APPLIED',
      newStatus,
      refundsApplication: mail.refundsApplication,
    }),
    count: mail.count,
  }));
};

/** What declining these applications would refund; null `enrollmentIds` asks nothing. */
export const useDeclineRefunds = (courseId: number, enrollmentIds: number[] | null) => {
  const { data, loading, error } = useRoleQuery<EnrollmentRefunds, EnrollmentRefundsVariables>(ENROLLMENT_REFUNDS, {
    variables: { courseId, enrollmentIds: enrollmentIds ?? [] },
    skip: !enrollmentIds?.length,
    fetchPolicy: 'network-only',
  });
  const answer = enrollmentIds?.length ? data?.enrollmentRefunds : undefined;
  return {
    refunds: answer?.refunds ?? [],
    loading,
    error: error?.message ?? (answer && !answer.success ? answer.error ?? answer.messageKey ?? '' : null),
  };
};

/** Declines applications with their full refund, through the cancelEnrollments action. */
export const useDeclineApplications = (courseId: number) => {
  const [cancelEnrollments] = useRoleMutation<CancelEnrollments, CancelEnrollmentsVariables>(CANCEL_ENROLLMENTS);
  const [processed, setProcessed] = useState(0);

  /** `retryIds` are declined already: only their missing refund is issued. Never throws. */
  const decline = async (enrollmentIds: number[], retryIds: number[] = []): Promise<DeclineResult> => {
    const result = { ...NOBODY_DECLINED };
    const all = [...enrollmentIds, ...retryIds];
    const retries = new Set(retryIds);
    setProcessed(0);
    for (let start = 0; start < all.length; start += DECLINES_PER_REQUEST) {
      const chunk = all.slice(start, start + DECLINES_PER_REQUEST);
      try {
        const { data } = await cancelEnrollments({
          variables: {
            courseId,
            enrollmentIds: chunk,
            status: EnrollmentCancellationStatus.REJECTED,
            refund: true,
            refundAmounts: null,
          },
        });
        const outcome = data?.cancelEnrollments;
        if (!outcome?.success) throw new Error(outcome?.error ?? outcome?.messageKey ?? 'No answer');
        const changed = outcome.changedCount ?? 0;
        result.declined += changed;
        result.leftAlone += chunk.filter((id) => !retries.has(id)).length - changed;
        result.refundedCount += outcome.refundedCount ?? 0;
        result.refundTotal += outcome.refundTotal ?? 0;
        result.failedRefundCount += outcome.failedRefundCount ?? 0;
        result.owedRefundCount += outcome.owedRefundCount ?? 0;
        result.owedRefundTotal += outcome.owedRefundTotal ?? 0;
      } catch (error) {
        console.error('Declining applications failed', error);
        return { ...result, stopped: true };
      }
      setProcessed(start + chunk.length);
    }
    return result;
  };

  return { decline, processed };
};
