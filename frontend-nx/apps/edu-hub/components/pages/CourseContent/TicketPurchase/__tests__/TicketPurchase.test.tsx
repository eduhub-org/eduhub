import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { signIn } from 'next-auth/react';

import { TicketPurchase } from '..';
import { saveTicketChoice } from '../ticketChoice';

let mockRegistrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT';
let mockCourseFields: Record<string, unknown> = {};
let mockLoggedIn = true;
let mockOption: Record<string, unknown> = {};
let mockOwnOrders: unknown[] = [];
const mockBuy = jest.fn();

jest.mock('next-auth/react', () => ({ signIn: jest.fn() }));
jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.rich = (key: string) => key;
    t.has = () => true;
    return t;
  },
  useLocale: () => 'en',
}));
jest.mock('../../../../../hooks/authentication', () => ({ useIsLoggedIn: () => mockLoggedIn }));
jest.mock('../../../../../hooks/authedMutation', () => ({ useRoleMutation: () => [mockBuy, { loading: false }] }));
jest.mock('../../../../../hooks/authedQuery', () => {
  const ticket = () => [
    {
      id: 5,
      maxPerOrder: 10,
      TicketOptions: [
        { id: 1, kind: 'TIER', name: 'Regular', description: '', price: 4900, capacity: null, vat: 'org', hidden: false, onlyWith: [], sortOrder: 0, soldCount: 0, inCheckoutCount: 0, ...mockOption },
      ],
      TicketQuestions: [],
    },
  ];
  // The same object on every render, as Apollo gives it.
  let Ticket: unknown;
  let ticketOf: unknown;
  return {
    useRoleQuery: (document: { definitions: { name: { value: string } }[] }) => {
      if (document.definitions[0].name.value === 'OwnTicketCheckouts') {
        return { data: { Order: mockOwnOrders }, loading: false, refetch: jest.fn() };
      }
      if (ticketOf !== mockOption) {
        ticketOf = mockOption;
        Ticket = ticket();
      }
      return {
        data: { Course_by_pk: { id: 42, title: 'Coding', registrationType: mockRegistrationType, ...mockCourseFields }, Ticket },
        loading: false,
        refetch: jest.fn(),
      };
    },
  };
});

const person = (name: string) => ({ tierId: '1', addonIds: [], answers: {}, name, email: name && `${name}@example.org` });

beforeEach(() => {
  window.sessionStorage.clear();
  mockRegistrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT';
  mockCourseFields = {};
  mockOption = {};
  mockOwnOrders = [];
  mockBuy.mockReset().mockResolvedValue({ data: { buyTicket: { success: false, messageKey: 'ALREADY_APPLIED' } } });
});

describe('TicketPurchase on a course with application and payment (#2361)', () => {
  it('lets nobody be added', () => {
    render(<TicketPurchase courseId={42} />);

    expect(screen.queryByText('add_person')).not.toBeInTheDocument();
    expect(screen.queryByText('buyer_attends')).not.toBeInTheDocument();
    expect(screen.getByText('refund_promise')).toBeInTheDocument();
  });

  it('orders only for the buyer, also when a kept choice holds others', async () => {
    saveTicketChoice(42, {
      tierId: '1',
      addonIds: [],
      order: { buyerAttends: false, people: [person('bo'), person('cy')] },
    });
    render(<TicketPurchase courseId={42} />);

    screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole('button', { name: 'apply_and_pay' }));

    await waitFor(() => expect(mockBuy).toHaveBeenCalled());
    expect(mockBuy.mock.calls[0][0].variables.order).toEqual({ buyerAttends: true, people: [person('')] });
    expect(await screen.findByRole('alert')).toHaveTextContent('errors.ALREADY_APPLIED');
  });

  it('comes back in the language of the page, from the checkout and from logging in', async () => {
    const order = { buyerAttends: true, people: [person('')] };
    saveTicketChoice(42, { tierId: '1', addonIds: [], order });
    render(<TicketPurchase courseId={42} />);
    screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole('button', { name: 'apply_and_pay' }));
    await waitFor(() => expect(mockBuy).toHaveBeenCalled());
    expect(mockBuy.mock.calls[0][0].variables.locale).toBe('en');

    cleanup();
    mockLoggedIn = false;
    saveTicketChoice(42, { tierId: '1', addonIds: [], order });
    render(<TicketPurchase courseId={42} />);
    fireEvent.click(screen.getAllByRole('button').slice(-1)[0]);
    expect(signIn).toHaveBeenCalledWith('keycloak', { callbackUrl: `${window.location.origin}/en/course/42/ticket` });
  });

  it('announces a full course', () => {
    mockCourseFields = { maxParticipants: 2, activeParticipantCount: 2, waitlistCount: 0 };
    render(<TicketPurchase courseId={42} />);

    expect(screen.getByText('selection_course_full')).toBeInTheDocument();
  });

  it('still lets a buyer add people on direct registration', () => {
    mockRegistrationType = 'DIRECT_CONFIRMATION_AND_PAYMENT';
    render(<TicketPurchase courseId={42} />);

    expect(screen.getByText('buyer_attends')).toBeInTheDocument();
    expect(screen.queryByText('refund_promise')).not.toBeInTheDocument();
  });
});

describe('TicketPurchase after leaving the checkout unpaid', () => {
  const inAnHour = () => new Date(Date.now() + 3600_000).toISOString();

  beforeEach(() => {
    mockLoggedIn = true;
    mockRegistrationType = 'DIRECT_CONFIRMATION_AND_PAYMENT';
    mockOption = { capacity: 1, inCheckoutCount: 1 };
  });

  it("offers the last place again when the buyer's own open checkout holds it", () => {
    mockOwnOrders = [{ id: 3, expiresAt: inAnHour(), heldOptionIds: [1] }];
    render(<TicketPurchase courseId={42} />);

    expect(screen.getByRole('radio')).toBeEnabled();
  });

  it('leaves it taken when someone else holds it', () => {
    render(<TicketPurchase courseId={42} />);

    expect(screen.getByRole('radio')).toBeDisabled();
  });
});
