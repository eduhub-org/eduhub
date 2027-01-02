import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { CancelRegistrationsDialog } from '../CancelRegistrationsDialog';
import { endEmails } from '../useDeclineApplications';

const mockCancel = jest.fn();
let mockPreview: { data?: unknown; loading: boolean; error?: Error };

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
  useLocale: () => 'de',
}));

jest.mock('../../../../../hooks/authedQuery', () => ({
  useRoleQuery: () => mockPreview,
}));

jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: () => [mockCancel, { loading: false }],
}));

const refund = (
  enrollmentId: number,
  amount: number,
  refundable: boolean,
  reason: string | null = null,
  fullRefundOnly = false
) => ({
  __typename: 'EnrollmentRefund',
  enrollmentId,
  amount,
  refundable,
  reason,
  fullRefundOnly,
});

const previewOf = (refunds: ReturnType<typeof refund>[]) => ({
  loading: false,
  data: { enrollmentRefunds: { __typename: 'EnrollmentRefundsResult', success: true, error: null, messageKey: null, refunds } },
});

const outcome = (fields: Record<string, unknown> = {}) => ({
  data: {
    cancelEnrollments: {
      __typename: 'CancelEnrollmentsResult',
      success: true,
      changedCount: 1,
      refundedCount: 1,
      refundTotal: 2900,
      failedRefundCount: 0,
      owedRefundCount: 0,
      owedRefundTotal: 0,
      error: null,
      messageKey: null,
      ...fields,
    },
  },
});

const renderDialog = (props: Partial<React.ComponentProps<typeof CancelRegistrationsDialog>> = {}) => {
  const handlers = { onClose: jest.fn(), onCancelled: jest.fn(), onError: jest.fn() };
  render(<CancelRegistrationsDialog courseId={42} enrollmentIds={[102]} {...handlers} {...props} />);
  return handlers;
};

const confirmButton = () => screen.getByRole('button', { name: 'bulk_actions.cancel_registrations_confirm' });

describe('CancelRegistrationsDialog', () => {
  beforeEach(() => {
    mockCancel.mockReset().mockResolvedValue(outcome());
    mockPreview = previewOf([refund(102, 2900, true)]);
  });

  it('offers to refund a paid Ticket with its amount and refunds it by default', async () => {
    const { onCancelled } = renderDialog();

    expect(screen.getByText(/bulk_actions\.refund_tickets .*"count":1/)).toHaveTextContent('29,00');
    fireEvent.click(confirmButton());

    await waitFor(() => expect(onCancelled).toHaveBeenCalledWith(outcome().data.cancelEnrollments));
    expect(mockCancel).toHaveBeenCalledWith({
      variables: { courseId: 42, enrollmentIds: [102], status: 'CANCELLED', refund: true, refundAmounts: null },
    });
  });

  it('keeps a cancellation fee when the organizer lowers the amount', async () => {
    renderDialog({ participantNames: { 102: 'Gabi Guest' } });

    const field = screen.getByRole('textbox');
    expect(field).toHaveValue('29');
    expect(screen.getByText(/refund_amount_label.*Gabi Guest/)).toBeInTheDocument();
    fireEvent.change(field, { target: { value: '20,50' } });
    expect(screen.getByText(/bulk_actions\.refund_fee_kept/)).toHaveTextContent('8,50');
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
    expect(mockCancel.mock.calls[0][0].variables.refundAmounts).toEqual([{ enrollmentId: 102, amount: 2050 }]);
  });

  it.each(['29,01', 'abc', '-1'])('does not cancel with the amount %p', (value) => {
    renderDialog();

    fireEvent.change(screen.getByRole('textbox'), { target: { value } });

    expect(screen.getByText(/bulk_actions\.refund_amount_invalid/)).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });

  it('cancels without a refund when the organizer unticks it', async () => {
    renderDialog();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
    expect(mockCancel.mock.calls[0][0].variables.refund).toBe(false);
  });

  it('announces the refund mail to undecided applicants only, also with a refund still owed from before', () => {
    mockPreview = previewOf([
      refund(102, 2900, true),
      refund(103, 4900, true, null, true),
      refund(104, 4900, false, 'NOT_COLLECTED', true),
      refund(105, 4900, false, 'REFUND_OWED', true),
      refund(106, 4900, false, 'ALREADY_REFUNDED', true),
    ]);
    const ids = [102, 103, 104, 105, 106];
    renderDialog({
      enrollmentIds: ids,
      children: (refunds) => endEmails('CANCELLED', ids, refunds).map((e) => <p key={e.template}>{`${e.template}: ${e.count}`}</p>),
    });
    expect(screen.getByText('APPLICATION_DECLINED_PAID: 3')).toBeInTheDocument();
    expect(screen.getByText('ENROLLMENT_CANCELLED: 2')).toBeInTheDocument();
  });

  it('asks nothing about refunds for free Tickets', async () => {
    mockPreview = previewOf([refund(102, 0, false, 'NOTHING_PAID')]);
    renderDialog();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
    expect(mockCancel.mock.calls[0][0].variables.refund).toBe(false);
  });

  it('holds a refund back while a direct debit is not collected', () => {
    mockPreview = previewOf([refund(102, 2900, false, 'NOT_COLLECTED')]);
    renderDialog();

    expect(screen.getByText(/bulk_actions\.refund_not_collected/)).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(confirmButton()).toBeEnabled();
  });

  it('refunds an undecided application in full, with nothing to untick or lower', async () => {
    mockPreview = previewOf([refund(102, 2900, true, null, true)]);
    renderDialog();

    expect(screen.getByText(/bulk_actions\.refund_undecided /)).toHaveTextContent('29,00');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
  });

  it('lets the organizer decide only about the confirmed one of a mixed selection', () => {
    mockPreview = previewOf([refund(101, 4900, true), refund(102, 2900, true, null, true)]);
    renderDialog({ enrollmentIds: [101, 102] });

    expect(screen.getByText(/bulk_actions\.refund_tickets .*"count":1/)).toHaveTextContent('49,00');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText(/bulk_actions\.refund_undecided /)).toBeInTheDocument();
  });

  it('cancels an undecided application while its direct debit is being collected, the refund following', async () => {
    mockPreview = previewOf([refund(102, 2900, false, 'NOT_COLLECTED', true)]);
    renderDialog();

    expect(screen.getByText(/bulk_actions\.refund_undecided /)).toHaveTextContent('29,00');
    expect(screen.getByText(/bulk_actions\.refund_undecided_not_collected/)).toBeInTheDocument();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
  });

  it('says that a refund owed already follows by itself', () => {
    mockPreview = previewOf([refund(102, 2900, false, 'REFUND_OWED', true)]);
    renderDialog();

    expect(screen.getByText('bulk_actions.refund_owed_already {"count":1}')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('does not cancel while it cannot tell what would be refunded', () => {
    mockPreview = { loading: false, error: new Error('network down') };
    renderDialog();

    expect(screen.getByText('bulk_actions.refund_preview_error')).toBeInTheDocument();
    expect(screen.queryByText(/network down/)).not.toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });

  it('reports a refused cancellation', async () => {
    mockCancel.mockResolvedValue(outcome({ success: false, messageKey: 'UNAUTHORIZED', error: 'Only organizers' }));
    const { onError, onCancelled } = renderDialog();

    fireEvent.click(confirmButton());

    await waitFor(() => expect(onError).toHaveBeenCalledWith('bulk_actions.cancel_registrations_error'));
    expect(onCancelled).not.toHaveBeenCalled();
  });
});
