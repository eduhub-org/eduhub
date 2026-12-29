import { FC, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ApplicationsTab } from '..';

let mockCourse: Record<string, unknown>;
const mockMutate = jest.fn();
const mockBulkAction = { start: jest.fn(() => Promise.resolve()), succeed: jest.fn(), fail: jest.fn() };

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
jest.mock('../../../../../hooks/authentication', () => ({ useIsInstructor: () => true, useIsAdmin: () => false }));
jest.mock('../../../../../hooks/authedQuery', () => ({
  // Only the accept dialog's query answers: Lena (1) and Jonas (4) can still be accepted.
  useRoleQuery: (_: unknown, options?: { variables?: { enrollmentIds?: number[] } }) => ({
    data: options?.variables?.enrollmentIds && {
      Course_by_pk: {
        ...mockCourse,
        Ticket: null,
        ToAccept: [],
        ToDecline: [],
        CourseEnrollments: (mockCourse.CourseEnrollments as { id: number; status: string }[])
          .filter(({ id, status }) => status === 'APPLIED' && options.variables?.enrollmentIds?.includes(id))
          .map((row) => ({ ...row, orderId: null, ticketOptionId: null, TicketAddons: [] })),
      },
      enrollmentRefunds: { success: true, refunds: [] },
    },
    loading: false,
  }),
  useLazyRoleQuery: () => [jest.fn(), {}],
}));
jest.mock('../../../../../hooks/authedMutation', () => ({
  identityEventMapper: jest.fn(),
  pickIdPkMapper: jest.fn(),
  useRoleMutation: () => [mockMutate, {}],
  useUpdateCallback2: () => jest.fn(),
}));
jest.mock('../../../../../helpers/dateTimeHelpers', () => ({ useDisplayDate: () => (date: string) => date }));
jest.mock('../../ParticipantExport/ParticipantExportMenu', () => ({ ParticipantExportMenu: () => null }));
jest.mock('../../../../common/TableGrid/hooks', () => ({
  useDeferredBulkAction: () => mockBulkAction,
  usePersistedPageSize: () => [20, jest.fn()],
  useTableGrid: () => ({
    data: { Course_by_pk: mockCourse },
    loading: false,
    queryResult: { refetch: jest.fn() },
    pageIndex: 0,
    searchFilter: '',
    sorting: [],
  }),
}));

interface TableProps {
  data: { id: number }[];
  columns: { accessorKey?: string; cell?: (cell: { row: { original: { id: number } } }) => ReactNode }[];
  onBulkAction: (action: string, rows: { id: number }[]) => void;
  bulkActions: { value: string }[];
  toolbarActions: ReactNode;
  expandableRowComponent: FC<{ row: { id: number } }>;
  renderMobileRow: (row: { id: number }) => ReactNode;
}
// The table shows what the tab hands it: every bulk action (run on all rows), the toolbar, all rows opened and
// each row's status.
jest.mock('../../../../common/TableGrid', () => ({
  __esModule: true,
  default: ({ data, columns, bulkActions, onBulkAction, toolbarActions, expandableRowComponent: Row, renderMobileRow }: TableProps) => (
    <div>
      <ul>
        {bulkActions.map(({ value }) => (
          <li key={value}>
            <button onClick={() => onBulkAction(value, data)}>{value}</button>
          </li>
        ))}
      </ul>
      {toolbarActions}
      {data.map((row) => (
        <Row key={row.id} row={row} />
      ))}
      {data.map((row) => (
        <div key={row.id} data-testid={`status-${row.id}`}>
          {columns.find(({ accessorKey }) => accessorKey === 'status')?.cell?.({ row: { original: row } })}
        </div>
      ))}
      {data.map((row) => (
        <div key={row.id} data-testid={`card-${row.id}`}>
          {renderMobileRow(row)}
        </div>
      ))}
    </div>
  ),
}));

const count = { aggregate: { count: 0 } };
const enrollment = (id: number, status: string, withdrawnAt: string | null = null) => ({
  id,
  status,
  withdrawnAt,
  courseId: 7,
  userId: `u${id}`,
  motivationRating: 'UNRATED',
  created_at: '2026-10-01T10:00:00Z',
  invitationExpirationDate: null,
  Invoices: [],
  User: { firstName: 'Lena', lastName: 'Sommer', email: 'lena@example.com', CourseEnrollments: [] },
});

const renderTab = (
  registrationType: string,
  enrollments = [enrollment(1, 'APPLIED'), enrollment(2, 'INVITED'), enrollment(3, 'WAITLIST')],
  ticket: object | null = null
) => {
  mockCourse = {
    id: 7,
    registrationType,
    Ticket: ticket,
    Sessions: [],
    maxParticipants: null,
    CourseEnrollments: enrollments,
    WaitlistOrder: [],
    CourseEnrollments_aggregate: count,
    TakenPlaces: count,
    TotalCourseEnrollments: count,
    RejectedCourseEnrollments: count,
    ExpiredCourseEnrollments: count,
    InvitedCourseEnrollments: count,
    ConfirmedCourseEnrollments: count,
    CancelledCourseEnrollments: count,
    AbortedCourseEnrollments: count,
    GuestCourseEnrollments: count,
    PendingCourseEnrollments: count,
    WaitlistedCourseEnrollments: count,
  };
  render(<ApplicationsTab course={mockCourse as unknown as React.ComponentProps<typeof ApplicationsTab>['course']} />);
};

const ACCEPT = [
  'accept_applications_selected',
  'application_details.accept_single',
  'decline_applications_selected',
  'application_details.decline_single',
  'bulk_actions.by_rating',
];
const INVITE_OR_REJECT = [
  'send_invitations_selected',
  'send_rejections_selected',
  'bulk_actions.send_decisions_by_rating',
  'application_details.invite_single',
  'application_details.extend_invitation',
];

describe('ApplicationsTab', () => {
  beforeEach(() => jest.clearAllMocks());

  it('invites and rejects on a free application course', () => {
    renderTab('APPROVAL_WITH_INPUT');
    INVITE_OR_REJECT.forEach((action) => expect(screen.getAllByText(action).length).toBeGreaterThan(0));
    ACCEPT.forEach((action) => expect(screen.queryByText(action)).not.toBeInTheDocument());
  });

  it('accepts and declines on an application with payment, invites nobody, and names the ratings so', () => {
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT');
    ACCEPT.forEach((action) => expect(screen.getAllByText(action).length).toBeGreaterThan(0));
    INVITE_OR_REJECT.forEach((action) => expect(screen.queryByText(action)).not.toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /rating\.decline/ })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /rating\.accept/ })).toHaveLength(3);
    expect(screen.queryByText('rating.invite')).not.toBeInTheDocument();
    expect(screen.getByText('cancel_registrations_selected')).toBeInTheDocument();
  });

  it('tells an application its applicant withdrew from one an organizer cancelled (#2366)', () => {
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [
      enrollment(1, 'CANCELLED', '2026-12-23T10:00:00Z'),
      enrollment(2, 'CANCELLED'),
      // Applied again since, and accepted.
      enrollment(3, 'CONFIRMED', '2026-12-23T10:00:00Z'),
    ]);
    expect(screen.getByTestId('status-1')).toHaveTextContent('status.withdrawn');
    expect(screen.getByTestId('status-2')).toHaveTextContent('status.cancelled');
    expect(screen.getByTestId('status-3')).toHaveTextContent('status.confirmed_short');
  });

  it('still invites from the waitlist on direct registration with payment', () => {
    renderTab('DIRECT_CONFIRMATION_AND_PAYMENT');
    expect(screen.getAllByText('application_details.invite_single')).toHaveLength(1);
  });

  it('shows on phones what was bought on a direct registration, and by whom', () => {
    const guest = {
      ...enrollment(1, 'CONFIRMED'),
      ticketOptionId: 5,
      orderId: 9,
      ticketAnswers: { 3: 'Vegan' },
      TicketAddons: [{ orderId: 9, ticketOptionId: 6 }],
      buyerName: 'Mia Sommer',
      buyerEmail: 'mia@example.com',
    };
    renderTab('DIRECT_CONFIRMATION_AND_PAYMENT', [guest], {
      TicketOptions: [
        { id: 5, kind: 'TIER', name: 'Student' },
        { id: 6, kind: 'ADDON', name: 'Dinner' },
      ],
      TicketQuestions: [{ id: 3, label: 'Food?', sortOrder: 1 }],
    });

    expect(screen.getAllByRole('definition').map((e) => e.textContent)).toEqual(['Student', 'Dinner', 'Vegan']);
    expect(screen.getByTestId('card-1')).toHaveTextContent('Student');
    expect(screen.getByTestId('card-1')).toHaveTextContent('buyer Mia Sommer');
    // "None" would read as unpaid; the payment is on the buyer's row.
    expect(screen.getByTestId('card-1')).not.toHaveTextContent('payment_status_values.NONE');
  });

  it('accepts an applicant from the row on an application with payment', async () => {
    mockMutate.mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 1 } } });
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT');

    // Only the undecided one of the three.
    fireEvent.click(screen.getByText('application_details.accept_single'));
    fireEvent.click(screen.getByText('bulk_actions.accept_confirm'));

    expect(await screen.findByText(/bulk_actions\.applications_accepted/)).not.toHaveTextContent('left_alone');
    expect(mockMutate).toHaveBeenCalledWith({ variables: { courseId: 7, enrollmentIds: [1] } });
  });

  it('accepts the selected applicants and says that some were left alone', async () => {
    mockMutate.mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 1 } } });
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [enrollment(1, 'APPLIED'), enrollment(3, 'CONFIRMED'), enrollment(4, 'APPLIED')]);

    fireEvent.click(screen.getByText('accept_applications_selected'));
    fireEvent.click(screen.getByText('bulk_actions.accept_confirm'));

    expect(await screen.findByText(/bulk_actions\.applications_accepted/)).toHaveTextContent('applications_left_alone');
    expect(mockMutate).toHaveBeenCalledWith({ variables: { courseId: 7, enrollmentIds: [1, 4] } });
    expect(mockBulkAction.succeed).toHaveBeenCalled();
  });

  it('keeps the rows selected when nobody was accepted', async () => {
    mockMutate.mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 0 } } });
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT');

    fireEvent.click(screen.getByText('accept_applications_selected'));
    fireEvent.click(screen.getByText('bulk_actions.accept_confirm'));

    expect(await screen.findByText('bulk_actions.applications_left_alone')).toBeInTheDocument();
    await waitFor(() => expect(mockBulkAction.fail).toHaveBeenCalled());
    expect(mockBulkAction.succeed).not.toHaveBeenCalled();
  });

  const declineOutcome = (fields = {}) => ({
    data: {
      cancelEnrollments: { success: true, changedCount: 1, refundedCount: 1, refundTotal: 4900, failedRefundCount: 0, ...fields },
    },
  });

  it('declines an applicant from the row through the refunding action', async () => {
    mockMutate.mockResolvedValue(declineOutcome());
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [enrollment(1, 'APPLIED'), enrollment(3, 'CONFIRMED')]);

    fireEvent.click(screen.getByText('application_details.decline_single'));
    fireEvent.click(screen.getByText('bulk_actions.decline_confirm'));

    expect(await screen.findByText(/bulk_actions\.applications_declined/)).toHaveTextContent('tickets_refunded');
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { courseId: 7, enrollmentIds: [1], status: 'REJECTED', refund: true, refundAmounts: null },
    });
  });

  it('keeps the selection when a refund failed, so that it can be tried again', async () => {
    mockMutate.mockResolvedValue(declineOutcome({ changedCount: 2, failedRefundCount: 1 }));
    renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [enrollment(1, 'APPLIED'), enrollment(4, 'APPLIED')]);

    fireEvent.click(screen.getByText('decline_applications_selected'));
    fireEvent.click(screen.getByText('bulk_actions.decline_confirm'));

    expect(await screen.findByText('bulk_actions.decline_refund_failed')).toBeInTheDocument();
    expect(mockBulkAction.fail).toHaveBeenCalled();
    expect(mockBulkAction.succeed).not.toHaveBeenCalled();
  });

  describe('a failed refund (#2368)', () => {
    const withFailedRefund = (status: string, fields = {}) => ({
      ...enrollment(1, status),
      isUnpaidApplication: false,
      failedRefundAmount: 5900,
      refundToRetryAmount: 5900,
      ...fields,
    });
    const retryAnswer = (fields = {}) => ({
      data: { retryRefund: { success: true, refundedCount: 1, refundTotal: 5900, failedRefundCount: 0, messageKey: null, ...fields } },
    });
    const retryButton = () => screen.getByRole('button', { name: 'FailedRefund.retry' });

    it('is shown on the row, and trying again refunds it', async () => {
      mockMutate.mockResolvedValue(retryAnswer());
      renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [withFailedRefund('REJECTED'), enrollment(2, 'REJECTED')]);

      expect(screen.getByTestId('status-1')).toHaveTextContent('status.refund_failed');
      expect(screen.getByTestId('status-2')).not.toHaveTextContent('status.refund_failed');

      fireEvent.click(retryButton());
      expect(await screen.findByText('bulk_actions.tickets_refunded')).toBeInTheDocument();
      expect(mockMutate).toHaveBeenCalledWith({ variables: { courseId: 7, enrollmentId: 1 } });
    });

    it('cannot be tried twice at once', async () => {
      let answer: (value: unknown) => void = () => undefined;
      mockMutate.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      renderTab('DIRECT_WITH_INPUT_AND_PAYMENT', [withFailedRefund('CANCELLED')]);

      fireEvent.click(retryButton());
      await waitFor(() => expect(retryButton()).toBeDisabled());
      answer(retryAnswer());
      await waitFor(() => expect(retryButton()).toBeEnabled());
      expect(mockMutate).toHaveBeenCalledTimes(1);
    });

    it('keeps a running attempt blocked while another person\'s is tried', async () => {
      const answers: ((value: unknown) => void)[] = [];
      mockMutate.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
      renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [withFailedRefund('REJECTED'), { ...withFailedRefund('REJECTED'), id: 2 }]);
      const buttons = () => screen.getAllByText('FailedRefund.retry');

      fireEvent.click(buttons()[0]);
      await waitFor(() => expect(buttons()[0]).toBeDisabled());
      fireEvent.click(buttons()[1]);
      await waitFor(() => expect(buttons()[1]).toBeDisabled());
      expect(buttons()[0]).toBeDisabled();

      answers[1](retryAnswer());
      await waitFor(() => expect(buttons()[1]).toBeEnabled());
      expect(buttons()[0]).toBeDisabled();
      answers[0](retryAnswer());
      await waitFor(() => expect(buttons()[0]).toBeEnabled());
    });

    it.each([
      ['it failed again', retryAnswer({ refundedCount: 0, refundTotal: 0, failedRefundCount: 1, messageKey: 'REFUND_FAILED' }), 'FailedRefund.failed_again'],
      ['nothing is left to try', retryAnswer({ success: false, messageKey: 'NOTHING_TO_RETRY' }), 'FailedRefund.nothing_to_retry'],
      ['the request was refused', retryAnswer({ success: false, messageKey: 'RETRY_ERROR' }), 'FailedRefund.error'],
    ])('says so when %s', async (_, answer, text) => {
      mockMutate.mockResolvedValue(answer);
      renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [withFailedRefund('REJECTED')]);
      fireEvent.click(retryButton());
      expect(await screen.findByText(text)).toBeInTheDocument();
    });

    it('stays visible after the person applied again, also while that checkout is unfinished', () => {
      renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [withFailedRefund('APPLIED', { isUnpaidApplication: true })]);
      expect(screen.getByTestId('status-1')).toHaveTextContent('status.payment_unfinished');
      expect(screen.getByTestId('status-1')).toHaveTextContent('status.refund_failed');
      expect(retryButton()).toBeEnabled();
      // Not an application yet: nothing to decide.
      expect(screen.queryByText('application_details.accept_single')).not.toBeInTheDocument();
      expect(screen.queryByText('application_details.decline_single')).not.toBeInTheDocument();
    });

    it('has no button once its credit note is issued', () => {
      renderTab('APPROVAL_WITH_INPUT_AND_PAYMENT', [withFailedRefund('REJECTED', { refundToRetryAmount: null })]);
      expect(screen.getByTestId('status-1')).toHaveTextContent('status.refund_failed');
      expect(screen.getByText('FailedRefund.settle_by_hand')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'FailedRefund.retry' })).not.toBeInTheDocument();
    });
  });
});
