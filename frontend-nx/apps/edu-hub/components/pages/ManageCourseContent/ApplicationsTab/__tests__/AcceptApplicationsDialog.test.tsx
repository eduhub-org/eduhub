import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { print } from 'graphql';

import { AcceptApplicationsDialog } from '../AcceptApplicationsDialog';
import { ACCEPT_APPLICATIONS } from '../../../../../queries/acceptApplications';

const mockAccept = jest.fn();
let mockAnswer: { data?: unknown; loading: boolean; error?: Error };

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));
jest.mock('../../../../../hooks/authedQuery', () => ({
  // The mail notice asks for the course's own templates; everything else is the dialog's query.
  useRoleQuery: (document: { definitions: { name?: { value: string } }[] }) =>
    document.definitions.some((d) => d.name?.value === 'CourseMailTemplateTypes')
      ? { data: { MailTemplate: [] }, loading: false }
      : mockAnswer,
}));
jest.mock('../../../../../hooks/authedMutation', () => ({
  useRoleMutation: () => [mockAccept, { loading: false }],
}));

const option = (id: number, kind: string, name: string, capacity: number | null, soldCount: number) => ({
  id,
  kind,
  name,
  description: '',
  price: 1000,
  capacity,
  vat: 'org',
  hidden: false,
  freeConfirmed: false,
  onlyWith: [],
  sortOrder: id,
  soldCount,
  inCheckoutCount: 0,
});

const applicant = (id: number, firstName: string, addonOrderIds: number[] = []) => ({
  id,
  orderId: 100 + id,
  ticketOptionId: 1,
  TicketAddons: addonOrderIds.map((orderId) => ({ id: orderId, orderId, ticketOptionId: 2 })),
  User: { id: `u${id}`, firstName, lastName: 'Sommer' },
});

const LENA = applicant(1, 'Lena');
const JONAS = applicant(2, 'Jonas');

const answerWith = (applicants: unknown[], course: Record<string, unknown> = {}) => ({
  loading: false,
  data: {
    Course_by_pk: {
      id: 7,
      maxParticipants: 20,
      TakenPlaces: { aggregate: { count: 5 } },
      Ticket: { id: 3, maxPerOrder: 1, TicketOptions: [option(1, 'TIER', 'Regular', null, 5), option(2, 'ADDON', 'Dinner', 4, 3)] },
      CourseEnrollments: applicants,
      ...course,
    },
  },
});

const renderDialog = (enrollmentIds: number[] = [1]) => {
  const handlers = { onClose: jest.fn(), onAccepted: jest.fn(), onError: jest.fn() };
  render(
    <AcceptApplicationsDialog
      courseId={7}
      registrationType="APPROVAL_WITH_INPUT_AND_PAYMENT"
      enrollmentIds={enrollmentIds}
      {...handlers}
    />
  );
  return handlers;
};

const confirmButton = () => screen.getByRole('button', { name: 'bulk_actions.accept_confirm' });

describe('AcceptApplicationsDialog', () => {
  beforeEach(() => {
    mockAccept.mockReset().mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 1 } } });
    mockAnswer = answerWith([LENA]);
  });

  it('accepts one applicant by name and names the mail they get', async () => {
    const { onAccepted } = renderDialog();

    expect(screen.getByText(/accept_question_single .*Lena Sommer/)).toBeInTheDocument();
    expect(screen.getByTestId('status-change-email-notice')).toHaveTextContent('template_types.APPLICATION_CONFIRMED');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/invitation_deadline|invite/)).not.toBeInTheDocument();

    fireEvent.click(confirmButton());
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith({ accepted: 1, leftAlone: 0 }));
    expect(mockAccept).toHaveBeenCalledWith({ variables: { courseId: 7, enrollmentIds: [1] } });
  });

  it('accepts several, leaves out who cannot be accepted, and tells who was decided meanwhile', async () => {
    mockAnswer = answerWith([LENA, JONAS]);
    const { onAccepted } = renderDialog([1, 2, 3]);

    expect(screen.getByText('bulk_actions.accept_question {"count":2}')).toBeInTheDocument();
    expect(screen.getByText('bulk_actions.accept_skipped {"count":1}')).toBeInTheDocument();

    // One of the two withdraws while the dialog is open: the write leaves them alone.
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith({ accepted: 1, leftAlone: 1 }));
    expect(mockAccept).toHaveBeenCalledWith({ variables: { courseId: 7, enrollmentIds: [1, 2] } });
  });

  it('warns what is exceeded and by how much, and still accepts', async () => {
    // Lena has the dinner in her Order; Jonas had it in an earlier one only.
    mockAnswer = answerWith([applicant(1, 'Lena', [101]), applicant(2, 'Jonas', [55])], {
      maxParticipants: 6,
      Ticket: { id: 3, maxPerOrder: 1, TicketOptions: [option(1, 'TIER', 'Regular', 5, 5), option(2, 'ADDON', 'Dinner', 3, 3)] },
    });
    mockAccept.mockResolvedValue({ data: { update_CourseEnrollment: { affected_rows: 2 } } });
    const { onAccepted } = renderDialog([1, 2]);

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'bulk_actions.overbook_warning {"count":1,"taken":7,"max":6}',
      'bulk_actions.accept_capacity_warning {"name":"Regular","count":2,"taken":7,"capacity":5}',
      'bulk_actions.accept_capacity_warning {"name":"Dinner","count":1,"taken":4,"capacity":3}',
    ]);
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith({ accepted: 2, leftAlone: 0 }));
  });

  it('points out who applied before the course asked for payment and has not paid', () => {
    mockAnswer = answerWith([LENA, { ...JONAS, orderId: null, ticketOptionId: null }]);
    renderDialog([1, 2]);
    expect(screen.getByRole('alert')).toHaveTextContent('bulk_actions.accept_not_paid {"count":1}');
    expect(confirmButton()).toBeEnabled();
  });

  it('accepts nobody when none of them is an open application any more', () => {
    mockAnswer = answerWith([]);
    renderDialog([1]);
    expect(screen.getByText('bulk_actions.accept_none {"count":1}')).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    expect(screen.queryByTestId('status-change-email-notice')).not.toBeInTheDocument();
  });

  it.each([
    ['while it checks the places', { loading: true }],
    ['when the check failed', { loading: false, error: new Error('offline') }],
  ])('cannot be confirmed %s', (_, answer) => {
    mockAnswer = answer;
    renderDialog();
    expect(confirmButton()).toBeDisabled();
  });

  it('reports a failed write', async () => {
    mockAccept.mockRejectedValue(new Error('offline'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { onError, onAccepted } = renderDialog();
    fireEvent.click(confirmButton());
    await waitFor(() => expect(onError).toHaveBeenCalledWith('bulk_actions.accept_error'));
    expect(onAccepted).not.toHaveBeenCalled();
  });

  // The rule has to hold in the write: the list an organizer sees may be minutes old.
  it('only writes to applications that are still undecided and paid', () => {
    const mutation = print(ACCEPT_APPLICATIONS).replace(/\s+/g, ' ');
    expect(mutation).toContain('{status: {_eq: APPLIED}}');
    expect(mutation).toContain('{isUnpaidApplication: {_eq: false}}');
    expect(mutation).toContain('_set: {status: CONFIRMED}');
  });
});
