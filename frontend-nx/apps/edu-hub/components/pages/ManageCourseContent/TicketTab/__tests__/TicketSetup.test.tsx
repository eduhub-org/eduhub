import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { OptionDraft, TicketSetup, TicketSetupProps } from '../TicketSetup';

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key);
    t.has = () => false;
    t.rich = t;
    return t;
  },
  useLocale: () => 'de',
}));

const tier = (overrides: Partial<OptionDraft> = {}): OptionDraft => ({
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
    onCapacityChange: jest.fn(),
    onDescriptionChange: jest.fn(),
    onSettingsChange: jest.fn(),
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

const addon = (overrides: Partial<OptionDraft> = {}): OptionDraft =>
  tier({ id: 10, kind: 'ADDON', name: 'Dinner', price: 1500, priceText: '15', ...overrides });

const openMoreOptions = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `more_options_for:${JSON.stringify({ name })}` }));

describe('TicketSetup add-ons', () => {
  it('adds an extra', () => {
    const props = setup();

    fireEvent.click(screen.getByRole('button', { name: 'add_addon' }));

    expect(props.onAdd).toHaveBeenCalledWith('ADDON');
  });

  it('edits an extra like a tier and shows it in the preview', () => {
    const props = setup({ addons: [addon()] });

    fireEvent.change(screen.getByRole('textbox', { name: 'addon_name_label:{"number":1}' }), {
      target: { value: 'Closing dinner' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'addon_price_label:{"number":1}' }), {
      target: { value: '18' },
    });

    expect(props.onNameChange).toHaveBeenCalledWith(10, 'Closing dinner');
    expect(props.onPriceChange).toHaveBeenCalledWith(10, '18');
    expect(screen.getByTestId('ticket-preview')).toHaveTextContent('Dinner');
  });

  it('names an unnamed extra in the checklist by position', () => {
    setup({ addons: [addon({ name: '' })] });

    expect(screen.getByText(/problems\.unnamedAddon:\{"number":1/)).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('sets the capacity of any option', () => {
    const props = setup({ addons: [addon()] });

    fireEvent.change(screen.getByRole('textbox', { name: 'capacity_label:{"name":"Dinner"}' }), {
      target: { value: '40' },
    });
    fireEvent.blur(screen.getByRole('textbox', { name: 'capacity_label:{"name":"Dinner"}' }));

    expect(props.onCapacityChange).toHaveBeenCalledWith(10, '40');
    expect(props.onCommit).toHaveBeenCalledWith(10);
  });

  it('blocks publishing while a capacity is not a whole number', () => {
    setup({ tiers: [tier({ capacityText: '1.5', capacityInvalid: true })] });

    expect(screen.getByText('capacity_invalid')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('shows sold, in checkout and left per option', () => {
    setup({ addons: [addon({ capacity: 40, soldCount: 12, inCheckoutCount: 3 })] });

    expect(
      screen.getByText('count_sold:{"count":12} · count_in_checkout:{"count":3} · count_left:{"count":25}')
    ).toBeInTheDocument();
  });

  it('does not delete an option already bought, only offers to hide it', () => {
    setup({ addons: [addon({ soldCount: 1 })] });

    expect(screen.getByRole('button', { name: 'delete_bought_hint' })).toBeDisabled();
    openMoreOptions('Dinner');
    expect(screen.getByText('bought_price_note:{"count":1}')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'hidden_label' })).toBeInTheDocument();
  });

  it('asks before deleting an extra nobody bought', () => {
    const props = setup({ addons: [addon()] });

    fireEvent.click(screen.getByRole('button', { name: 'delete_addon:{"number":1}' }));
    expect(screen.getByText('delete_addon_question:{"name":"Dinner"}')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'delete_tier_confirm' }));

    expect(props.onRemove).toHaveBeenCalledWith(10);
  });
});

describe('TicketSetup more options', () => {
  it('is closed until opened', () => {
    setup();

    expect(screen.queryByText('info_for_buyers')).not.toBeInTheDocument();
    openMoreOptions('Regular');
    expect(screen.getByRole('textbox', { name: 'info_for_buyers' })).toBeInTheDocument();
  });

  it('edits the info for buyers and saves it when left', () => {
    const props = setup();
    openMoreOptions('Regular');

    const info = screen.getByRole('textbox', { name: 'info_for_buyers' });
    fireEvent.change(info, { target: { value: 'For everyone else' } });
    fireEvent.blur(info);

    expect(props.onDescriptionChange).toHaveBeenCalledWith(1, 'For everyone else');
    expect(props.onCommit).toHaveBeenCalledWith(1);
  });

  it('sets the VAT rate and hides an option', () => {
    const props = setup();
    openMoreOptions('Regular');

    fireEvent.change(screen.getByRole('combobox', { name: 'vat_label' }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'hidden_label' }));

    expect(props.onSettingsChange).toHaveBeenCalledWith(1, { vat: '7' });
    expect(props.onSettingsChange).toHaveBeenCalledWith(1, { hidden: true });
  });

  it('limits an extra to tiers and to extras without a condition of their own', () => {
    const props = setup({
      tiers: [tier({ id: 1, name: 'Student' }), tier({ id: 2, name: 'Regular', sortOrder: 1 })],
      addons: [
        addon({ id: 10, name: 'Dinner' }),
        addon({ id: 11, name: 'Wine', onlyWith: [10], sortOrder: 1 }),
        addon({ id: 12, name: 'Boat', sortOrder: 2 }),
      ],
    });
    openMoreOptions('Boat');

    expect(screen.getByRole('checkbox', { name: 'Student' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Dinner' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Wine' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Boat' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Regular' }));
    expect(props.onSettingsChange).toHaveBeenCalledWith(12, { onlyWith: [2] });
  });

  it('offers no condition on a tier', () => {
    setup();
    openMoreOptions('Regular');

    expect(screen.queryByText('only_with_label')).not.toBeInTheDocument();
  });
});
