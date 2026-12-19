import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketSetup, TicketSetupProps, TierDraft } from '../TicketSetup';

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key);
    t.has = () => false;
    t.rich = t;
    return t;
  },
  useLocale: () => 'de',
}));

const tier = (overrides: Partial<TierDraft> = {}): TierDraft => ({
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
  ...overrides,
});

const setup = (overrides: Partial<TicketSetupProps> = {}) => {
  const props: TicketSetupProps = {
    tiers: [tier()],
    maxPerOrder: 10,
    published: false,
    canPublish: true,
    onNameChange: jest.fn(),
    onPriceChange: jest.fn(),
    onCommit: jest.fn(),
    onFreeConfirmedChange: jest.fn(),
    onAdd: jest.fn(),
    onRemove: jest.fn(),
    onMove: jest.fn(),
    onPublish: jest.fn(),
    ...overrides,
  };
  render(<TicketSetup {...props} />);
  return props;
};

const publishButton = () => screen.getByRole('button', { name: 'publish' });

describe('TicketSetup publishing', () => {
  it('disables publish while the course has no tier', () => {
    setup({ tiers: [] });

    expect(screen.getByText('problems.noTier:{"number":0,"name":""}')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('disables publish while a tier has no name, naming it by position', () => {
    setup({ tiers: [tier(), tier({ id: 2, name: ' ', sortOrder: 1 })] });

    expect(screen.getByText(/problems\.unnamedTier:\{"number":2/)).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('asks to confirm a free tier on a paid course and blocks publishing until then', () => {
    const props = setup({ tiers: [tier(), tier({ id: 2, name: 'Free place', price: 0, priceText: '0', sortOrder: 1 })] });

    expect(screen.getByText(/problems\.unconfirmedFreeTier/)).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: 'free_on_purpose' }));
    expect(props.onFreeConfirmedChange).toHaveBeenCalledWith(2, true);
  });

  it('does not ask for a confirmation when every tier is free', () => {
    setup({ tiers: [tier({ price: 0, priceText: '0' })] });

    expect(screen.queryByRole('checkbox', { name: 'free_on_purpose' })).not.toBeInTheDocument();
    expect(publishButton()).toBeEnabled();
  });

  it('publishes once the checklist is clear', () => {
    const props = setup({ tiers: [tier(), tier({ id: 2, name: 'Free place', price: 0, freeConfirmed: true })] });

    expect(screen.getByText('ready_to_publish')).toBeInTheDocument();
    fireEvent.click(publishButton());
    expect(props.onPublish).toHaveBeenCalled();
  });

  it('leaves publishing to admins when the viewer may not publish', () => {
    setup({ canPublish: false });

    expect(screen.queryByRole('button', { name: 'publish' })).not.toBeInTheDocument();
    expect(screen.getByText('publish_by_admin')).toBeInTheDocument();
  });
});

describe('TicketSetup editing', () => {
  it('blocks publishing while a price field holds no valid amount', () => {
    setup({ tiers: [tier({ priceText: '12,345', priceInvalid: true })] });

    expect(screen.getByText('price_invalid')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('deletes a tier only after confirming', () => {
    const props = setup({ tiers: [tier({ id: 7, name: 'Student' })] });

    fireEvent.click(screen.getByRole('button', { name: 'delete_tier:{"number":1}' }));
    expect(props.onRemove).not.toHaveBeenCalled();
    expect(screen.getByText('delete_tier_question:{"name":"Student"}')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'delete_tier_confirm' }));
    expect(props.onRemove).toHaveBeenCalledWith(7);
  });
});

describe('TicketSetup preview', () => {
  it('shows the tiers buyers choose from, with their prices', () => {
    setup({ tiers: [tier({ name: 'Student', price: 1250 }), tier({ id: 2, name: 'Regular', price: 0, sortOrder: 1 })] });

    const preview = screen.getByTestId('ticket-preview');
    expect(preview).toHaveTextContent('Student');
    expect(preview).toHaveTextContent('12,50');
    expect(preview).toHaveTextContent('free');
  });
});
