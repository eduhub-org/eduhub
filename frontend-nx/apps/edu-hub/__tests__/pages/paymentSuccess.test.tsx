import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import PaymentSuccessPage from '../../pages/course/[courseId]/payment-success';

let mockSession: 'loading' | 'authenticated';
const mockQuery = jest.fn();

jest.mock('next/router', () => ({
  useRouter: () => ({ isReady: true, query: { courseId: '7' }, push: jest.fn() }),
}));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../hooks/authentication', () => ({
  useIsLoggedIn: () => mockSession === 'authenticated',
  useIsSessionLoading: () => mockSession === 'loading',
}));
jest.mock('../../hooks/authedQuery', () => ({
  useRoleQuery: (_: unknown, options: { skip: boolean }) => mockQuery(options),
}));
jest.mock('../../components/pages/CourseContent/TicketPurchase/TicketReturnLink', () => ({
  TicketReturnLink: () => null,
}));

const course = { id: 7, title: 'AI Summit', registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', Program: null };

describe('PaymentSuccessPage', () => {
  beforeEach(() => {
    mockQuery.mockImplementation(({ skip }) => ({ data: skip ? undefined : { Course_by_pk: course }, loading: false }));
  });

  it('waits for the session instead of reading the course as anonymous', () => {
    mockSession = 'loading';
    const { rerender } = render(<PaymentSuccessPage />);
    expect(mockQuery).toHaveBeenLastCalledWith(expect.objectContaining({ skip: true }));
    expect(screen.getByText('modal.payment.verifying')).toBeInTheDocument();
    expect(screen.queryByText('modal.payment.success_title')).not.toBeInTheDocument();

    mockSession = 'authenticated';
    rerender(<PaymentSuccessPage />);
    expect(screen.getByText('modal.payment.application_title')).toBeInTheDocument();
  });
});
