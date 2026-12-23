import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { print } from 'graphql';

import { DecideByRatingDialog } from '../DecideByRatingDialog';
import { DeclineApplicationsDialog } from '../DeclineApplicationsDialog';
import { APPLICATIONS_TO_DECLINE, RATED_APPLICATIONS } from '../../../../../queries/declineApplications';

type Answer = { data?: unknown; loading: boolean; error?: Error };
/** The declines and acceptances in the order they were sent. */
const mockSent: { operation: string; variables: { enrollmentIds: number[] } }[] = [];
let mockAnswers: Record<string, (variables: { enrollmentIds: number[] }) => Answer>;
let mockCancel: (ids: number[]) => unknown;
let mockAccepted: (ids: number[]) => number;

const mockNameOf = (document: { definitions: { kind: string; name?: { value: string } }[] }) =>
  document.definitions.find((d) => d.kind === 'OperationDefinition')?.name?.value ?? '';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
  useLocale: () => 'en',
}));
jest.mock('../../../../../hooks/authedQuery', () => ({
  useRoleQuery: (document: never, options: { skip?: boolean; variables: { enrollmentIds: number[] } }) => {
    const answer = () => mockAnswers[mockNameOf(document)](options.variables);
    return options.skip ? { loading: false } : { ...answer(), refetch: async () => answer() };
  },
}));
jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: (document: never) => [
    async ({ variables }: { variables: { enrollmentIds: number[] } }) => {
      const operation = mockNameOf(document);
      mockSent.push({ operation, variables });
      return operation === 'CancelEnrollments'
        ? { data: { cancelEnrollments: mockCancel(variables.enrollmentIds) } }
        : { data: { update_CourseEnrollment: { affected_rows: mockAccepted(variables.enrollmentIds) } } };
    },
  ],
}));

/**
 * What each Ticket cost, by enrollment; anyone else paid nothing. 9 pays by a direct debit still
 * being collected; so does 8, whose refund is on record already.
 */
const PAID: Record<number, number> = { 1: 4900, 2: 5900, 8: 4900, 9: 4900 };
const REASONS: Record<number, string> = { 8: 'REFUND_OWED', 9: 'NOT_COLLECTED' };
const refundOf = (enrollmentId: number) => ({
  enrollmentId,
  amount: PAID[enrollmentId] ?? 0,
  refundable: enrollmentId in PAID && !(enrollmentId in REASONS),
  reason: REASONS[enrollmentId] ?? (enrollmentId in PAID ? null : 'NOTHING_PAID'),
  fullRefundOnly: enrollmentId in PAID,
});
const outcome = (ids: number[], fields = {}) => ({
  success: true,
  changedCount: ids.length,
  refundedCount: ids.filter((id) => PAID[id] && !REASONS[id]).length,
  refundTotal: ids.filter((id) => !REASONS[id]).reduce((sum, id) => sum + (PAID[id] ?? 0), 0),
  failedRefundCount: 0,
  owedRefundCount: ids.filter((id) => id === 9).length,
  owedRefundTotal: ids.includes(9) ? PAID[9] : 0,
  error: null,
  messageKey: null,
  ...fields,
});
const loaded = (data: unknown): Answer => ({ loading: false, data });
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index);

beforeEach(() => {
  mockSent.length = 0;
  mockCancel = (ids) => outcome(ids);
  mockAccepted = (ids) => ids.length;
  mockAnswers = {
    CourseMailTemplateTypes: () => loaded({ MailTemplate: [] }),
    EnrollmentRefunds: ({ enrollmentIds }) =>
      loaded({ enrollmentRefunds: { success: true, error: null, messageKey: null, refunds: enrollmentIds.map(refundOf) } }),
  };
});

describe('DeclineApplicationsDialog', () => {
  const people = (statuses: Record<number, string>) => {
    mockAnswers.ApplicationsToDecline = () =>
      loaded({
        Course_by_pk: {
          id: 7,
          CourseEnrollments: Object.entries(statuses).map(([id, status]) => ({
            id: Number(id),
            status,
            User: { id: `u${id}`, firstName: 'Lena', lastName: 'Sommer' },
          })),
        },
      });
  };
  const renderDialog = (enrollmentIds: number[]) => {
    const handlers = { onClose: jest.fn(), onDeclined: jest.fn() };
    render(<DeclineApplicationsDialog courseId={7} enrollmentIds={enrollmentIds} {...handlers} />);
    return handlers;
  };
  const confirmButton = () => screen.getByRole('button', { name: 'bulk_actions.decline_confirm' });

  it('says how many are declined, the total refunded and that it is final, then declines them', async () => {
    people({ 1: 'APPLIED', 2: 'APPLIED', 3: 'APPLIED' });
    const { onDeclined } = renderDialog([1, 2, 3, 4]);

    expect(screen.getByText('bulk_actions.decline_question {"count":3}')).toBeInTheDocument();
    expect(screen.getByText(/bulk_actions\.decline_refund_total/)).toHaveTextContent('108.00');
    expect(screen.getByText('bulk_actions.decline_final')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.decline_skipped {"count":1}')).toBeInTheDocument();
    // Two of the three paid; the third applied with a free ticket type.
    expect(screen.getByText(/template_types\.APPLICATION_DECLINED_PAID/)).toHaveTextContent('"count":2');
    expect(screen.getByText(/template_types\.DECLINE\b/)).toHaveTextContent('"count":1');
    // No way to keep a fee.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDeclined).toHaveBeenCalledWith({
        declined: 3,
        leftAlone: 0,
        refundedCount: 2,
        refundTotal: 10800,
        failedRefundCount: 0,
        owedRefundCount: 0,
        owedRefundTotal: 0,
        stopped: false,
      })
    );
    expect(mockSent).toEqual([
      {
        operation: 'CancelEnrollments',
        variables: { courseId: 7, enrollmentIds: [1, 2, 3], status: 'REJECTED', refund: true, refundAmounts: null },
      },
    ]);
  });

  it('declines one person who paid nothing by name', () => {
    people({ 3: 'APPLIED' });
    renderDialog([3]);
    expect(screen.getByText('bulk_actions.decline_question_single {"name":"Lena Sommer"}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.decline_refund_nothing')).toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });

  it('declines who paid by a direct debit still being collected too, and says that the refund follows', async () => {
    people({ 1: 'APPLIED', 9: 'APPLIED' });
    const { onDeclined } = renderDialog([1, 9]);
    expect(screen.getByText('bulk_actions.decline_not_collected {"count":1}')).toBeInTheDocument();
    expect(screen.getByText(/bulk_actions\.decline_refund_total/)).toHaveTextContent('98.00');
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDeclined).toHaveBeenCalledWith(
        expect.objectContaining({ declined: 2, refundedCount: 1, refundTotal: 4900, owedRefundCount: 1, owedRefundTotal: 4900 })
      )
    );
    expect(mockSent[0].variables.enrollmentIds).toEqual([1, 9]);
  });

  it('leaves out someone declined whose refund is owed already, and retries one that was never recorded', () => {
    people({ 8: 'REJECTED', 9: 'REJECTED' });
    renderDialog([8, 9]);
    expect(screen.getByText('bulk_actions.decline_retry {"count":1}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.decline_skipped {"count":1}')).toBeInTheDocument();
  });

  it('tries the missing refund of someone declined already, and leaves out who needs none', async () => {
    people({ 1: 'REJECTED', 3: 'REJECTED' });
    mockCancel = (ids) => outcome(ids, { changedCount: 0 });
    const { onDeclined } = renderDialog([1, 3]);
    expect(screen.getByText('bulk_actions.decline_retry {"count":1}')).toBeInTheDocument();
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDeclined).toHaveBeenCalledWith(expect.objectContaining({ declined: 0, leftAlone: 0, refundTotal: 4900 }))
    );
    expect(mockSent[0].variables.enrollmentIds).toEqual([1]);
  });

  it('declines many in several requests and stops at the first that fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const ids = range(100, 25);
    people(Object.fromEntries(ids.map((id) => [id, 'APPLIED'])));
    mockCancel = (chunk) => (chunk.includes(110) ? outcome([], { success: false, error: 'timed out' }) : outcome(chunk));
    const { onDeclined } = renderDialog(ids);
    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDeclined).toHaveBeenCalledWith(expect.objectContaining({ declined: 10, leftAlone: 0, stopped: true }))
    );
    expect(mockSent.map(({ variables }) => variables.enrollmentIds.length)).toEqual([10, 10]);
  });

  it('declines nobody when none is open any more, or when the refunds could not be read', () => {
    people({});
    const { unmount } = render(
      <DeclineApplicationsDialog courseId={7} enrollmentIds={[1]} onClose={jest.fn()} onDeclined={jest.fn()} />
    );
    expect(screen.getByText('bulk_actions.decline_none {"count":1}')).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    unmount();

    people({ 1: 'APPLIED' });
    mockAnswers.EnrollmentRefunds = () =>
      loaded({ enrollmentRefunds: { success: false, error: 'offline', messageKey: null, refunds: null } });
    renderDialog([1]);
    expect(screen.getByText('bulk_actions.decline_load_error')).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });
});

describe('DecideByRatingDialog', () => {
  const applicant = (id: number) => ({
    id,
    orderId: 100 + id,
    ticketOptionId: 1,
    TicketAddons: [],
    User: { id: `u${id}`, firstName: 'Lena', lastName: 'Sommer' },
  });
  const ratedCourse = (green: number[], red: number[], taken = 0, max: number | null = 20) => ({
    Course_by_pk: {
      id: 7,
      maxParticipants: max,
      TakenPlaces: { aggregate: { count: taken } },
      Ticket: null,
      ToAccept: green.map(applicant),
      ToDecline: red.map((id) => ({ id })),
    },
  });
  const renderDialog = () => {
    const handlers = { onClose: jest.fn(), onDecided: jest.fn(), onError: jest.fn() };
    render(<DecideByRatingDialog courseId={7} registrationType="APPROVAL_WITH_INPUT_AND_PAYMENT" open {...handlers} />);
    return handlers;
  };
  const confirmButton = () => screen.getByRole('button', { name: 'bulk_actions.by_rating_confirm' });

  it('accepts green within the free places, says how many were held back, and declines red', async () => {
    mockAnswers.RatedApplications = () => loaded(ratedCourse([11, 12, 13], [1, 2], 18));
    const { onDecided } = renderDialog();

    expect(screen.getByText('bulk_actions.by_rating_accept_count {"count":2}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.by_rating_withheld {"count":1}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.by_rating_decline_count {"count":2}')).toBeInTheDocument();
    expect(screen.getByText(/bulk_actions\.decline_refund_total/)).toHaveTextContent('108.00');
    expect(screen.getByText('bulk_actions.decline_final')).toBeInTheDocument();

    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDecided).toHaveBeenCalledWith({
        accepted: 2,
        acceptLeftAlone: 0,
        declined: expect.objectContaining({ declined: 2, leftAlone: 0, refundTotal: 10800 }),
      })
    );
    expect(mockSent.map(({ operation, variables }) => [operation, variables.enrollmentIds])).toEqual([
      ['AcceptApplications', [11, 12]],
      ['CancelEnrollments', [1, 2]],
    ]);
  });

  it('declines red ones whose direct debit is still being collected', async () => {
    mockAnswers.RatedApplications = () => loaded(ratedCourse([], [1, 9]));
    const { onDecided } = renderDialog();
    expect(screen.getByText('bulk_actions.by_rating_decline_count {"count":2}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.decline_not_collected {"count":1}')).toBeInTheDocument();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(mockSent.map(({ variables }) => variables.enrollmentIds)).toEqual([[1, 9]]);
  });

  it('leaves alone who was rated differently, and places taken, while the dialog was open', async () => {
    mockAnswers.RatedApplications = () => loaded(ratedCourse([11, 12], [1, 2], 18));
    const { onDecided } = renderDialog();
    // Meanwhile 2 is no longer red, and one more place is gone.
    mockAnswers.RatedApplications = () => loaded(ratedCourse([11, 12], [1], 19));

    fireEvent.click(confirmButton());
    await waitFor(() =>
      expect(onDecided).toHaveBeenCalledWith({
        accepted: 1,
        acceptLeftAlone: 1,
        declined: expect.objectContaining({ declined: 1, leftAlone: 1 }),
      })
    );
    expect(mockSent.map(({ variables }) => variables.enrollmentIds)).toEqual([[11], [1]]);
  });

  it('declines on a full course, accepting nobody', async () => {
    mockAnswers.RatedApplications = () => loaded(ratedCourse([11], [1], 20));
    const { onDecided } = renderDialog();
    expect(screen.getByText('bulk_actions.by_rating_withheld {"count":1}')).toBeInTheDocument();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(mockSent.map(({ operation }) => operation)).toEqual(['CancelEnrollments']);
  });

  it('declines nobody when accepting failed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockAnswers.RatedApplications = () => loaded(ratedCourse([11], [1]));
    mockAccepted = () => {
      throw new Error('offline');
    };
    const { onError, onDecided } = renderDialog();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onError).toHaveBeenCalledWith('bulk_actions.by_rating_error'));
    expect(onDecided).not.toHaveBeenCalled();
    expect(mockSent.map(({ operation }) => operation)).toEqual(['AcceptApplications']);
  });

  it('has nothing to confirm when nobody undecided is rated green or red', () => {
    mockAnswers.RatedApplications = () => loaded(ratedCourse([], []));
    renderDialog();
    expect(confirmButton()).toBeDisabled();
  });
});

// An unfinished checkout is no application: neither dialog may offer to decide on it.
it.each([
  ['the selection', APPLICATIONS_TO_DECLINE, 1],
  ['everyone rated', RATED_APPLICATIONS, 2],
])('leaves unfinished checkouts out of %s', (_, document, lists) => {
  expect(print(document).match(/isUnpaidApplication: {_eq: false}/g)).toHaveLength(lists);
});
