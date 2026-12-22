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
    />
  );

beforeEach(() => mockUpdate.mockClear());

describe('RegistrationTypeSwitches', () => {
  it.each([
    ['APPROVAL_WITH_INPUT', 'APPROVAL_WITH_INPUT_AND_PAYMENT'],
    ['APPROVAL_WITH_INPUT_AND_PAYMENT', 'APPROVAL_WITH_INPUT'],
  ])('switches payment on an application: %s → %s', (from, to) => {
    renderSwitches(from);
    fireEvent.click(payment());
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { itemId: 7, value: to } });
  });

  it('does not combine application and payment on a degree, which has no Ticket', () => {
    renderSwitches('APPROVAL_WITH_INPUT', false);
    expect(payment()).toBeDisabled();
  });

  it('drops the payment when a paid degree gets an application process', () => {
    renderSwitches('DIRECT_CONFIRMATION_AND_PAYMENT', false);
    fireEvent.click(application());
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { itemId: 7, value: 'APPROVAL_WITH_INPUT' } });
  });
});
