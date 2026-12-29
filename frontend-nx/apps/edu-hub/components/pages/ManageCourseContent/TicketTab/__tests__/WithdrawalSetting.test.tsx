import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketSetup } from '../TicketSetup';
import { OptionDraft, TicketSetupProps } from '../types';

// Whether buyers can withdraw from the contract.
// DropDownSelector asks for a mutation even when it only reports the choice.
jest.mock('../../../../../hooks/authedMutation', () => ({ useRoleMutation: () => [jest.fn(), {}] }));
jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key);
    t.has = () => false;
    t.rich = t;
    return t;
  },
  useLocale: () => 'de',
}));

const tier: OptionDraft = {
  id: 1,
  kind: 'TIER',
  name: 'Regular',
  description: '',
  price: 2000,
  capacity: null,
  vat: 'org',
  hidden: false,
  freeConfirmed: false,
  onlyWith: [],
  sortOrder: 0,
  priceText: '20',
  priceInvalid: false,
};

const setup = (overrides: Partial<TicketSetupProps> = {}) => {
  const props: TicketSetupProps = {
    tiers: [tier],
    maxPerOrder: 10,
    published: false,
    canPublish: true,
    onNameChange: jest.fn(),
    onPriceChange: jest.fn(),
    onCommit: jest.fn(),
    onFreeConfirmedChange: jest.fn(),
    onCapacityChange: jest.fn(),
    onDescriptionChange: jest.fn(),
    onSettingsChange: jest.fn(),
    onAdd: jest.fn(),
    onRemove: jest.fn(),
    onMove: jest.fn(),
    onPublish: jest.fn(),
    onMaxPerOrderChange: jest.fn(),
    onMaxPerOrderCommit: jest.fn(),
    ...overrides,
  };
  render(<TicketSetup {...props} />);
  return props;
};

describe('TicketSetup: right of withdrawal (#2358)', () => {
  const applies = () => screen.queryByRole('radio', { name: /^withdrawal_applies/ });
  const none = () => screen.getByRole('radio', { name: /^withdrawal_none/ });

  it('preselects nothing for a paid event and blocks publishing until it is chosen', () => {
    const onRightOfWithdrawalChange = jest.fn();
    setup({ programType: 'EVENTS', onRightOfWithdrawalChange });
    expect(applies()).not.toBeChecked();
    expect(none()).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'publish' })).toBeDisabled();
    fireEvent.click(none());
    expect(onRightOfWithdrawalChange).toHaveBeenCalledWith(false);
  });

  it('allows publishing a paid event once it is chosen', () => {
    setup({ programType: 'EVENTS', rightOfWithdrawal: false, onRightOfWithdrawalChange: jest.fn() });
    expect(none()).toBeChecked();
    expect(screen.getByRole('button', { name: 'publish' })).toBeEnabled();
  });

  it('starts courses with the right and lets it be switched off', () => {
    const onRightOfWithdrawalChange = jest.fn();
    setup({ programType: 'COURSES', onRightOfWithdrawalChange });
    expect(applies()).toBeChecked();
    fireEvent.click(none());
    expect(onRightOfWithdrawalChange).toHaveBeenCalledWith(false);
  });

  it('is not asked for a free Ticket', () => {
    setup({ programType: 'EVENTS', tiers: [{ ...tier, price: 0 }] });
    expect(applies()).not.toBeInTheDocument();
  });
});
