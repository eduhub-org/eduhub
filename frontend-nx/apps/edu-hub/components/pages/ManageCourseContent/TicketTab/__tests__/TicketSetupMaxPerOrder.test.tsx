import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketSetup } from '../TicketSetup';
import { OptionDraft, TicketSetupProps } from '../types';

// "More options": the most Tickets in one Order (#2337).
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

describe('TicketSetup: most Tickets per Order', () => {
  it('changes the maximum under "More options" and saves it when the field is left', () => {
    const props = setup();

    fireEvent.click(screen.getByText('order_options'));
    const field = screen.getByRole('spinbutton', { name: 'max_per_order_label' });
    expect(field).toHaveValue(10);
    fireEvent.change(field, { target: { value: '4' } });
    fireEvent.blur(field);

    expect(props.onMaxPerOrderChange).toHaveBeenCalledWith(4);
    expect(props.onMaxPerOrderCommit).toHaveBeenCalled();
  });

  it('says when the maximum is not a whole number of at least 1', () => {
    setup({ maxPerOrder: 0 });

    expect(screen.getByText('max_per_order_invalid')).toBeInTheDocument();
  });

  it('is not offered before the Ticket exists', () => {
    setup({ tiers: [], onMaxPerOrderChange: undefined });

    expect(screen.queryByText('order_options')).not.toBeInTheDocument();
  });
});
