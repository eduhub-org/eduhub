import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import messages from '../../../../../locales/en.json';
import { WithdrawApplicationButton } from '../WithdrawApplicationButton';

// The real English texts: what counts here is that they name the amount.
const mockTexts: Record<string, string> = messages.course.WithdrawApplication;
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: (namespace: string) => (key: string, values: Record<string, string> = {}) =>
    namespace === 'course.WithdrawApplication'
      ? mockTexts[key].replace(/\{(\w+)\}/g, (_match, name) => values[name])
      : `${namespace}.${key}`,
}));

const mockWithdraw = jest.fn();
jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: () => [(...args: unknown[]) => mockWithdraw(...args)],
}));

const onWithdrawn = jest.fn();
const BUTTON = { name: 'Withdraw application' };

const openDialog = () => {
  render(
    <WithdrawApplicationButton enrollmentId={9} courseTitle="Design Thinking" refund={5900} onWithdrawn={onWithdrawn} />
  );
  fireEvent.click(screen.getByRole('button', BUTTON));
};

/** The page behind an open dialog is hidden, so the one button left is the dialog's. */
const confirm = () => fireEvent.click(screen.getByRole('button', BUTTON));

const answer = (result: Record<string, unknown>) =>
  mockWithdraw.mockResolvedValue({ data: { withdrawApplication: { success: true, messageKey: null, ...result } } });

describe('WithdrawApplicationButton (#2366)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('names the amount refunded before anything is withdrawn', () => {
    openDialog();

    expect(screen.getByText(/You get the full €59\.00 back/)).toBeInTheDocument();
    expect(mockWithdraw).not.toHaveBeenCalled();
  });

  it.each([
    ['refunded now', { refundTotal: 5900, owedRefundTotal: 0 }, /refund of €59\.00 is on its way/, false],
    ['refunded once the debit is collected', { refundTotal: 0, owedRefundTotal: 5900 }, /follows once your direct debit/, false],
    ['the refund could not be made', { refundTotal: 0, messageKey: 'REFUND_FAILED' }, /please contact the organizers/, true],
    ['decided meanwhile', { success: false, messageKey: 'NOT_WITHDRAWABLE' }, /can no longer be withdrawn/, true],
    ['any other refusal', { success: false, messageKey: 'WITHDRAWAL_ERROR' }, /did not work/, true],
  ])('tells the applicant how it ended: %s', async (_label, result, message, isProblem) => {
    answer(result);
    openDialog();
    confirm();

    await waitFor(() => expect(onWithdrawn).toHaveBeenCalledWith({ message: expect.stringMatching(message), isProblem }));
    expect(mockWithdraw).toHaveBeenCalledWith({ variables: { enrollmentId: 9 } });
  });

  it('lets the page look again when the server could not be reached', async () => {
    mockWithdraw.mockRejectedValue(new Error('timeout'));
    openDialog();
    confirm();

    await waitFor(() =>
      expect(onWithdrawn).toHaveBeenCalledWith({ message: expect.stringMatching(/did not work/), isProblem: true })
    );
  });
});
