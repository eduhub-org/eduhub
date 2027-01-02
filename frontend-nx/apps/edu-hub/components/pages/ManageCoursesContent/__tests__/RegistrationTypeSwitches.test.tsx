import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import RegistrationTypeSwitches from '../RegistrationTypeSwitches';

const mockUpdate = jest.fn().mockResolvedValue({});
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../../../hooks/authedMutation', () => ({ useManageMutation: () => [mockUpdate] }));
jest.mock('../../../inputs/CheckboxSelector', () => ({
  __esModule: true,
  default: ({ label, checked, disabled, onValueUpdated }: Record<string, never>) => (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={() => (onValueUpdated as (value: boolean) => void)(!checked)}
    />
  ),
}));

const payment = () => screen.getByRole('checkbox', { name: 'registration_switches.payment.label' });
const application = () => screen.getByRole('checkbox', { name: 'registration_switches.application.label' });
const renderSwitches = (registrationType: string, hasTicketTab = true) =>
  render(
    <RegistrationTypeSwitches
      courseId={7}
      registrationType={registrationType as CourseRegistrationType_enum}
      hasTicketTab={hasTicketTab}
      ticketTabPath="/manage/course/7#ticket"
    />
  );

beforeEach(() => mockUpdate.mockClear());

describe('RegistrationTypeSwitches', () => {
  // Switching payment on also drops an old external link, which would keep the Ticket off sale.
  it.each([
    ['APPROVAL_WITH_INPUT', { registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', externalRegistrationLink: null }],
    ['DIRECT_CONFIRMATION', { registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', externalRegistrationLink: null }],
    ['APPROVAL_WITH_INPUT_AND_PAYMENT', { registrationType: 'APPROVAL_WITH_INPUT' }],
  ])('switches payment from %s', (from, changes) => {
    renderSwitches(from);
    fireEvent.click(payment());
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { id: 7, changes } });
  });

  it('leads to the Ticket with payment only', () => {
    const { unmount } = renderSwitches('DIRECT_CONFIRMATION_AND_PAYMENT');
    expect(screen.getByRole('link', { name: 'registration_switches.to_ticket' })).toHaveAttribute(
      'href',
      '/manage/course/7#ticket'
    );
    unmount();
    renderSwitches('DIRECT_CONFIRMATION');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each(['APPROVAL_WITH_INPUT', 'DIRECT_CONFIRMATION'])('has no payment on a degree, which has no Ticket (%s)', (type) => {
    renderSwitches(type, false);
    expect(payment()).toBeDisabled();
  });

  it('lets a paid degree switch the payment off', () => {
    renderSwitches('DIRECT_CONFIRMATION_AND_PAYMENT', false);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    fireEvent.click(payment());
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { id: 7, changes: { registrationType: 'DIRECT_CONFIRMATION' } } });
  });

  it('drops the payment when a paid degree gets an application process', () => {
    renderSwitches('DIRECT_CONFIRMATION_AND_PAYMENT', false);
    fireEvent.click(application());
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { id: 7, changes: { registrationType: 'APPROVAL_WITH_INPUT' } } });
  });
});
