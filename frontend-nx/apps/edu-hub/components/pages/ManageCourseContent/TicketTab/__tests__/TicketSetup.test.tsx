import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketSetup } from '../TicketSetup';
import { OptionDraft, TicketSetupProps } from '../types';
import { QuestionActions, QuestionDraft } from '../QuestionEditor';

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

    expect(screen.getByText('problems.no_tier:{"number":0,"name":""}')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('disables publish while a tier has no name, naming it by position', () => {
    setup({ tiers: [tier(), tier({ id: 2, name: ' ', sortOrder: 1 })] });

    expect(screen.getByText(/problems\.unnamed_tier:\{"number":2/)).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('asks to confirm a free tier on a paid course and blocks publishing until then', () => {
    const props = setup({ tiers: [tier(), tier({ id: 2, name: 'Free place', price: 0, priceText: '0', sortOrder: 1 })] });

    expect(screen.getByText(/problems\.unconfirmed_free_tier/)).toBeInTheDocument();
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

    expect(screen.getByText(/problems\.unnamed_addon:\{"number":1/)).toBeInTheDocument();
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

describe('TicketSetup questions', () => {
  const question = (overrides: Partial<QuestionDraft> = {}): QuestionDraft => ({
    id: 20,
    label: 'Food',
    type: 'SINGLE',
    choices: ['Veggie', 'Vegan'],
    choicesText: 'Veggie\nVegan',
    required: false,
    onlyWith: [],
    sortOrder: 0,
    ...overrides,
  });
  const actions = (overrides: Partial<QuestionActions> = {}): QuestionActions => ({
    canAdd: true,
    onChange: jest.fn(),
    onCommit: jest.fn(),
    onSet: jest.fn(),
    onAdd: jest.fn(),
    onRemove: jest.fn(),
    onMove: jest.fn(),
    ...overrides,
  });

  it('flags a pick-one question without two answers and keeps publish disabled', () => {
    setup({ questions: [question({ choices: ['Veggie'], choicesText: 'Veggie' })], questionActions: actions() });

    expect(screen.getByText('problems.too_few_choices:{"number":1,"name":"Food"}')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('flags a question without text', () => {
    setup({ questions: [question({ label: ' ', type: 'SHORT' })], questionActions: actions() });

    expect(screen.getByText('problems.unlabelled_question:{"number":1,"name":" "}')).toBeInTheDocument();
  });

  it('publishes with complete questions', () => {
    setup({ questions: [question()], questionActions: actions() });

    expect(publishButton()).toBeEnabled();
  });

  it('edits type, choices, required and the tiers a question is limited to', () => {
    const on = actions();
    setup({ tiers: [tier({ id: 1, name: 'Student' })], questions: [question()], questionActions: on });

    fireEvent.change(screen.getByRole('combobox', { name: 'question_type_label:{"number":1}' }), {
      target: { value: 'MULTI' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'question_choices_label' }), {
      target: { value: 'Veggie\n\n Vegan \nMeat' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'question_required' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Student' }));

    expect(on.onSet).toHaveBeenCalledWith(20, { type: 'MULTI' });
    expect(on.onChange).toHaveBeenCalledWith(20, {
      choicesText: 'Veggie\n\n Vegan \nMeat',
      choices: ['Veggie', 'Vegan', 'Meat'],
    });
    expect(on.onSet).toHaveBeenCalledWith(20, { required: true });
    expect(on.onSet).toHaveBeenCalledWith(20, { onlyWith: [1] });
  });

  it('lets a condition on a deleted tier be removed', () => {
    const on = actions();
    setup({ questions: [question({ onlyWith: [99] })], questionActions: on });

    expect(screen.getByText('problems.unknown_condition:{"number":1,"name":"Food"}')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'deleted_option' }));

    expect(on.onSet).toHaveBeenCalledWith(20, { onlyWith: [] });
  });

  it('adds questions only once the Ticket exists', () => {
    setup({ tiers: [], questions: [], questionActions: actions({ canAdd: false }) });

    expect(screen.getByText('questions_need_tier')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'add_question' })).not.toBeInTheDocument();
  });

  it('asks the questions in the preview', () => {
    setup({ questions: [question({ label: 'City', type: 'SHORT' })], questionActions: actions() });

    expect(screen.getByRole('textbox', { name: 'City' })).toBeInTheDocument();
  });
});

describe('TicketSetup as a Program\'s Ticket Template (#2340)', () => {
  it('shows the copying note instead of publishing', () => {
    setup({ template: true });

    expect(screen.queryByRole('button', { name: 'publish' })).not.toBeInTheDocument();
    expect(screen.getByText('template_note')).toBeInTheDocument();
    expect(screen.getByText('template_ready')).toBeInTheDocument();
  });

  it('still lists what is missing', () => {
    setup({ template: true, tiers: [] });

    expect(screen.getByText('problems.no_tier:{"number":0,"name":""}')).toBeInTheDocument();
    expect(screen.getByText('template_problems_heading:{"count":1}')).toBeInTheDocument();
  });

  it('shows no sold or in-checkout counts, since a template sells nothing', () => {
    setup({ template: true, tiers: [tier({ capacity: 20, capacityText: '20' })] });

    expect(screen.queryByText(/count_sold/)).not.toBeInTheDocument();
  });
});
