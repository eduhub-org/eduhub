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
jest.mock('../ParticipationExitButton', () => ({ ParticipationExitButton: () => <span>cancel unpaid</span> }));
jest.mock('../CancellationRequestButton', () => ({ CancellationRequestButton: () => <span>request cancellation</span> }));
jest.mock('../WithdrawApplicationButton', () => ({
  WithdrawApplicationButton: ({ refund }: { refund: number }) => <span>withdraw and refund {refund}</span>,
}));
jest.mock('../RegistrationStatus', () => ({
  RegistrationStatus: ({ onRetryPayment, onPayInvitation }: { onRetryPayment?: () => void; onPayInvitation?: () => void }) => (
    <div>
      status
      {onRetryPayment && <button onClick={onRetryPayment}>retry payment</button>}
      {onPayInvitation && <button onClick={onPayInvitation}>accept invitation</button>}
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

const enrollment = (status: string, fields: Record<string, unknown> = {}) =>
  ({ id: 9, status, Invoices: [], invitationExpirationDate: null, ...fields } as unknown as React.ComponentProps<
    typeof Registration
  >['courseEnrollment']);

beforeEach(() => {
  mockIsLoggedIn = false;
  jest.clearAllMocks();
});

describe('Registration on a course with application and payment (#2361)', () => {
  it.each([true, false])('applies on the buying page (logged in: %p)', (loggedIn) => {
    mockIsLoggedIn = loggedIn;
    render(<Registration course={course()} />);

    fireEvent.click(screen.getByRole('button', { name: 'registration.apply_now' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
    expect(mockHandler.handleRegistration).not.toHaveBeenCalled();
  });

  it('still takes applications when the course is full, and says so instead of offering the waitlist', () => {
    mockIsLoggedIn = true;
    render(<Registration course={course({ maxParticipants: 1, activeParticipantCount: 1 })} />);

    expect(screen.getByText('status.places_taken_notice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'registration.apply_now' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
  });

  it('says when applications have closed', () => {
    render(<Registration course={course({ applicationEnd: new Date('2020-01-31') })} />);

    expect(screen.getByText('status.application_period_ended_title')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no way in while the course has no Ticket', () => {
    mockIsLoggedIn = true;
    render(<Registration course={course({ Ticket: null })} />);

    expect(screen.getByText('not_on_sale')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lets someone who left the checkout unpaid try again, with nothing to withdraw', () => {
    mockIsLoggedIn = true;
    render(<Registration course={course()} courseEnrollment={enrollment('APPLIED', { isUnpaidApplication: true })} />);

    expect(screen.queryByText('cancel unpaid')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'retry payment' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
    expect(mockHandler.retryPayment).not.toHaveBeenCalled();
  });

  it('offers no retry after the deadline', () => {
    mockIsLoggedIn = true;
    render(
      <Registration
        course={course({ applicationEnd: new Date('2020-01-31') })}
        courseEnrollment={enrollment('APPLIED', { isUnpaidApplication: true })}
      />
    );

    expect(screen.queryByRole('button', { name: 'retry payment' })).not.toBeInTheDocument();
  });

  it.each([
    ['paid', [{ status: 'PAID' }]],
    ['a direct debit on its way', [{ status: 'ISSUED' }]],
    ['applied before the course asked for payment', []],
  ])('offers no second payment to someone who applied (%s)', (_label, Invoices) => {
    mockIsLoggedIn = true;
    render(
      <Registration course={course()} courseEnrollment={enrollment('APPLIED', { isUnpaidApplication: false, Invoices })} />
    );

    expect(screen.getByText('cancel unpaid')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no new application to someone declined, but to someone who cancelled', () => {
    mockIsLoggedIn = true;
    const { unmount } = render(<Registration course={course()} courseEnrollment={enrollment('REJECTED')} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    render(<Registration course={course()} courseEnrollment={enrollment('CANCELLED')} />);
    fireEvent.click(screen.getByRole('button', { name: 'registration.apply_now' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
  });
});

describe('withdrawing a paid application (#2366)', () => {
  /** 49 € and a 10 € dinner in Order 2; the add-on of the earlier Order 1 is history. */
  const paid = {
    isPaid: true,
    isUnpaidApplication: false,
    orderId: 2,
    priceAtPurchase: 4900,
    TicketAddons: [
      { id: 1, orderId: 2, priceAtPurchase: 1000 },
      { id: 2, orderId: 1, priceAtPurchase: 700 },
    ],
  };
  const renderWith = (status: string, fields = {}, courseFields = {}) => {
    mockIsLoggedIn = true;
    render(<Registration course={course(courseFields)} courseEnrollment={enrollment(status, { ...paid, ...fields })} />);
  };

  it.each(['APPLIED', 'WAITLIST', 'INVITED'])('offers it while the application is undecided (%s), instead of a request', (status) => {
    renderWith(status);

    expect(screen.getByText('withdraw and refund 5900')).toBeInTheDocument();
    expect(screen.queryByText('request cancellation')).not.toBeInTheDocument();
    expect(screen.queryByText('cancel unpaid')).not.toBeInTheDocument();
  });

  it('offers it on after payment was switched off for the course, and once the course runs', () => {
    renderWith('APPLIED', {}, {
      registrationType: 'APPROVAL_WITH_INPUT',
      Sessions: [{ startDateTime: '2020-01-01T10:00:00Z', endDateTime: '2020-01-01T12:00:00Z' }],
    });
    expect(screen.getByText('withdraw and refund 5900')).toBeInTheDocument();
  });

  it('gives accepted people the cancellation request instead', () => {
    renderWith('CONFIRMED');

    expect(screen.queryByText(/withdraw and refund/)).not.toBeInTheDocument();
    expect(screen.getByText('request cancellation')).toBeInTheDocument();
  });

  it.each([
    ['a free ticket type', { isPaid: false, priceAtPurchase: 0, TicketAddons: [] }, {}],
    ['a paid place on a course with direct registration', {}, { registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT' }],
  ])('is not for %s', (_label, fields, courseFields) => {
    renderWith('APPLIED', fields, courseFields);
    expect(screen.queryByText(/withdraw and refund/)).not.toBeInTheDocument();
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

describe('Registration on a course with direct registration and payment, but no Ticket', () => {
  it.each([false, true])('offers no way in (logged in: %s)', (loggedIn) => {
    mockIsLoggedIn = loggedIn;
    render(<Registration course={course({ registrationType: 'DIRECT_WITH_INPUT_AND_PAYMENT', Ticket: null })} />);

    expect(screen.getByText('not_on_sale')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no second try of a failed payment', () => {
    mockIsLoggedIn = true;
    render(
      <Registration
        course={course({ registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', Ticket: null })}
        courseEnrollment={enrollment('APPLIED', { Invoices: [{ status: 'FAILED' }] })}
      />
    );

    expect(screen.queryByRole('button', { name: 'retry payment' })).not.toBeInTheDocument();
  });
});

describe('Registration of someone invited from the waitlist', () => {
  const invited = enrollment('INVITED', { invitationExpirationDate: new Date('2099-01-31') });

  it.each(['DIRECT_CONFIRMATION', 'DIRECT_WITH_INPUT_AND_PAYMENT'])('buys the Ticket when the course has one (%s)', (registrationType) => {
    mockIsLoggedIn = true;
    render(<Registration course={course({ registrationType })} courseEnrollment={invited} />);

    fireEvent.click(screen.getByRole('button', { name: 'accept invitation' }));
    expect(screen.getByText('buying page')).toBeInTheDocument();
    expect(mockHandler.retryPayment).not.toHaveBeenCalled();
  });

  it('cannot pay while the course has no Ticket', () => {
    mockIsLoggedIn = true;
    render(
      <Registration course={course({ registrationType: 'DIRECT_WITH_INPUT_AND_PAYMENT', Ticket: null })} courseEnrollment={invited} />
    );

    expect(screen.queryByRole('button', { name: 'accept invitation' })).not.toBeInTheDocument();
  });
});
