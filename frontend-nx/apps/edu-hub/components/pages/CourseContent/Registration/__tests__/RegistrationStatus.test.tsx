import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { RegistrationStatus } from '../RegistrationStatus';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
jest.mock('../../../../../helpers/dateTimeHelpers', () => ({ useDisplayDate: () => (date: string) => date }));

type Props = React.ComponentProps<typeof RegistrationStatus>;

const renderStatus = (enrollment: Record<string, unknown>, onRetryPayment?: () => void, registrationType = 'APPROVAL_WITH_INPUT_AND_PAYMENT') =>
  render(
    <RegistrationStatus
      course={{ id: 42, registrationType } as unknown as Props['course']}
      courseEnrollment={{ status: 'APPLIED', Invoices: [], ...enrollment } as unknown as Props['courseEnrollment']}
      onRetryPayment={onRetryPayment}
    />
  );

describe('RegistrationStatus of an application with payment (#2361)', () => {
  it.each([
    ['paid', [{ status: 'PAID' }]],
    ['paid by a direct debit on its way', [{ status: 'ISSUED' }]],
    ['on a free tier', []],
  ])('is under review once applied, %s', (_label, Invoices) => {
    renderStatus({ isUnpaidApplication: false, Invoices });

    expect(screen.getByText('status.applied')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is not complete while the payment is missing', () => {
    renderStatus({ isUnpaidApplication: true }, jest.fn());

    expect(screen.getByText('status.application_unpaid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'registration.continue_application' })).toBeInTheDocument();
    expect(screen.queryByText('status.applied')).not.toBeInTheDocument();
  });

  it('does not claim to be under review when the deadline ended an unpaid checkout', () => {
    renderStatus({ isUnpaidApplication: true });

    expect(screen.getByText('status.application_unpaid_closed')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['CANCELLED', 'status.application_payment_failed'],
    ['PAID', 'status.aborted'],
  ])('tells a bounced direct debit from giving up (invoice %s)', (invoice, text) => {
    renderStatus({ status: 'ABORTED', Invoices: [{ status: invoice }] });

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('says that the applicant withdrew', () => {
    renderStatus({ status: 'CANCELLED', withdrawnAt: '2026-12-23T10:00:00Z' });
    expect(screen.getByText('status.application_withdrawn')).toBeInTheDocument();
  });

  it('asks for the payment of someone who registers again after a refund', () => {
    renderStatus({ Invoices: [{ status: 'REFUNDED' }] }, jest.fn(), 'DIRECT_CONFIRMATION_AND_PAYMENT');

    expect(screen.getByText('status.payment_pending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'registration.retry_payment' })).toBeInTheDocument();
  });

  it('keeps asking for the payment of an open direct registration', () => {
    renderStatus({ isUnpaidApplication: false }, jest.fn(), 'DIRECT_CONFIRMATION_AND_PAYMENT');

    expect(screen.getByText('status.payment_pending')).toBeInTheDocument();
  });
});
