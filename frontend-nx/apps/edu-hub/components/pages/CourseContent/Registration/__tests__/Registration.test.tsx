import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { Registration } from '..';

let mockIsLoggedIn = false;
const mockHandler = {
  handleRegistration: jest.fn(),
  handleLogin: jest.fn(),
  retryPayment: jest.fn(),
};

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.rich = (key: string) => key;
    return t;
  },
  useLocale: () => 'en',
}));
jest.mock('../../../../../hooks/authentication', () => ({ useIsLoggedIn: () => mockIsLoggedIn }));
jest.mock('../hooks/useRegistrationHandler', () => ({
  useRegistrationHandler: ({ course }: { course: { registrationType: string } }) => ({
    ...mockHandler,
    registrationType: course.registrationType,
    config: jest.requireActual('../types').getRegistrationTypeConfig(course.registrationType),
  }),
}));
// Parts the registration only hosts; each has tests of its own.
jest.mock('../RegistrationModal', () => ({ RegistrationModal: () => null }));
jest.mock('../GuestRegistrationModal', () => ({ GuestRegistrationModal: () => null }));
jest.mock('../RegistrationPrivacyNotice', () => ({ RegistrationPrivacyNotice: () => null }));
jest.mock('../ParticipationExitButton', () => ({ ParticipationExitButton: () => null }));
jest.mock('../CancellationRequestButton', () => ({ CancellationRequestButton: () => null }));
jest.mock('../RegistrationStatus', () => ({
  RegistrationStatus: ({ onRetryPayment }: { onRetryPayment?: () => void }) => (
    <div>
      status
      {onRetryPayment && <button onClick={onRetryPayment}>retry payment</button>}
    </div>
  ),
}));
jest.mock('../../TicketPurchase', () => ({ TicketPurchase: () => <div>buying page</div> }));

const course = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 42,
    registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT',
    applicationEnd: new Date('2099-01-31'),
    maxParticipants: null,
    Ticket: { id: 1, TicketOptions: [{ id: 1, name: 'Regular', price: 4900 }] },
    ...overrides,
  } as unknown as React.ComponentProps<typeof Registration>['course']);

const enrollment = (status: string) =>
  ({ id: 9, status, Invoices: [], invitationExpirationDate: null } as unknown as React.ComponentProps<
    typeof Registration
  >['courseEnrollment']);

beforeEach(() => {
  mockIsLoggedIn = false;
  jest.clearAllMocks();
});

describe('Registration on a course with application and payment (until #2361)', () => {
  it.each([true, false])('offers no way to apply (logged in: %p)', (loggedIn) => {
    mockIsLoggedIn = loggedIn;
    render(<Registration course={course()} />);

    expect(screen.getByText('registration.paid_applications_not_open')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no waitlist when the course is full', () => {
    mockIsLoggedIn = true;
    render(<Registration course={course({ maxParticipants: 1, activeParticipantCount: 1 })} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says when applications have closed', () => {
    render(<Registration course={course({ applicationEnd: new Date('2020-01-31') })} />);

    expect(screen.getByText('status.application_period_ended_title')).toBeInTheDocument();
    expect(screen.queryByText('registration.paid_applications_not_open')).not.toBeInTheDocument();
  });

  it.each(['APPLIED', 'CANCELLED'])('keeps showing the status of someone %s, without a way to pay or re-apply', (status) => {
    mockIsLoggedIn = true;
    render(<Registration course={course()} courseEnrollment={enrollment(status)} />);

    expect(screen.getByText('status')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Registration on other courses', () => {
  it('applies through the registration form on a free application course', () => {
    mockIsLoggedIn = true;
    render(<Registration course={course({ registrationType: 'APPROVAL_WITH_INPUT', Ticket: null })} />);

    fireEvent.click(screen.getByRole('button', { name: 'registration.apply_now' }));
    expect(mockHandler.handleRegistration).toHaveBeenCalled();
  });

  it('opens the buying page on direct registration with a Ticket', () => {
    render(<Registration course={course({ registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' })} />);

    fireEvent.click(screen.getByRole('button', { name: 'registration.register_with_payment' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
  });
});
