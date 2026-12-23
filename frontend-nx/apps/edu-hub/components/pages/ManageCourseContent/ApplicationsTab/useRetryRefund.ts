import { useCallback, useState } from 'react';

import { useRoleMutation } from '../../../../hooks/authedMutation';
import { RETRY_REFUND } from '../../../../queries/ticketRefunds';
import { RetryRefund, RetryRefundVariables } from '../../../../queries/__generated__/RetryRefund';

/** Why a refund tried again did not go through; keys of `manageCourse.FailedRefund`. */
type RetryProblem = 'failed_again' | 'nothing_to_retry' | 'error';

interface UseRetryRefundOptions {
  courseId: number;
  /** How many refunds went through, and their total in cents. */
  onRefunded: (count: number, total: number) => void;
  refetch: () => Promise<unknown>;
}

/**
 * Tries a registration's failed refunds again, through the retryRefund action (issue #2368). Several
 * registrations can be under way at once; each stays busy until the reloaded row shows the outcome.
 */
export const useRetryRefund = ({ courseId, onRefunded, refetch }: UseRetryRefundOptions) => {
  const [retryRefund] = useRoleMutation<RetryRefund, RetryRefundVariables>(RETRY_REFUND);
  const [underWay, setUnderWay] = useState<number[]>([]);
  const [problem, setProblem] = useState<RetryProblem | null>(null);

  const retry = useCallback(
    async (enrollmentId: number) => {
      setUnderWay((ids) => [...ids, enrollmentId]);
      try {
        const { data } = await retryRefund({ variables: { courseId, enrollmentId } });
        const outcome = data?.retryRefund;
        if (outcome?.success) {
          if (outcome.failedRefundCount) setProblem('failed_again');
          if (outcome.refundedCount) onRefunded(outcome.refundedCount, outcome.refundTotal ?? 0);
        } else {
          setProblem(outcome?.messageKey === 'NOTHING_TO_RETRY' ? 'nothing_to_retry' : 'error');
        }
      } catch (error) {
        console.error('ApplicationsTab: trying a refund again failed', error);
        setProblem('error');
      }
      try {
        await refetch();
      } catch (error) {
        console.error('ApplicationsTab: refetch after trying a refund again failed', error);
      } finally {
        setUnderWay((ids) => ids.filter((id) => id !== enrollmentId));
      }
    },
    [courseId, onRefunded, refetch, retryRefund]
  );

  return {
    retry,
    isRetrying: (enrollmentId: number) => underWay.includes(enrollmentId),
    problem,
    dismissProblem: useCallback(() => setProblem(null), []),
  };
};
