import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { TicketSetup, TicketSetupProps, TierDraft } from '../TicketSetup';
import { QuestionActions, QuestionDraft } from '../QuestionEditor';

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

    expect(screen.getByText('problems.tooFewChoices:{"number":1,"name":"Food"}')).toBeInTheDocument();
    expect(publishButton()).toBeDisabled();
  });

  it('flags a question without text', () => {
    setup({ questions: [question({ label: ' ', type: 'SHORT' })], questionActions: actions() });

    expect(screen.getByText('problems.unlabelledQuestion:{"number":1,"name":" "}')).toBeInTheDocument();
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

    expect(screen.getByText('problems.unknownCondition:{"number":1,"name":"Food"}')).toBeInTheDocument();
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
