import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { Option, Question, Ticket } from '@opencampus/ticket-rules';

import { TicketPurchaseForm, TicketPurchaseFormProps } from '../TicketPurchaseForm';

// The English texts, looked up by key, so the assertions read what buyers read.
jest.mock('next-intl', () => {
  const messages = jest.requireActual('../../../../../locales/en.json');
  const lookup = (namespace: string, key: string): string | undefined =>
    `${namespace}.${key}`.split('.').reduce((node: any, part) => node?.[part], messages);
  const fill = (text: string, values: Record<string, unknown> = {}) =>
    text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
  return {
    useTranslations: (namespace: string) => {
      const t = (key: string, values?: Record<string, unknown>) => fill(lookup(namespace, key) ?? key, values);
      t.has = (key: string) => lookup(namespace, key) !== undefined;
      t.rich = (key: string) => (lookup(namespace, key) ?? key).replace(/<\/?\w+>/g, '');
      return t;
    },
    useLocale: () => 'en',
  };
});

const tier = (id: string, fields: Partial<Option> = {}): Option => ({
  id,
  name: `Tier ${id}`,
  description: '',
  price: 4900,
  capacity: null,
  sold: 0,
  inCheckout: 0,
  hidden: false,
  vat: 'org',
  onlyWith: [],
  ...fields,
});

const ticket = (tiers: Option[]): Ticket => ({ tiers, addons: [], questions: [], maxPerOrder: 10 });

const renderForm = (props: Partial<TicketPurchaseFormProps> = {}) => {
  const onContinue = jest.fn();
  const onTierChange = jest.fn();
  render(
      <TicketPurchaseForm
        ticket={ticket([tier('1', { name: 'Student', price: 2900, description: 'For students' }), tier('2', { name: 'Regular' })])}
        tierId={null}
        onTierChange={onTierChange}
        account="loggedIn"
        termsAccepted={false}
        onTermsChange={jest.fn()}
        onContinue={onContinue}
        {...props}
      />
  );
  return { onContinue, onTierChange };
};

describe('TicketPurchaseForm', () => {
  it('lists the tiers with their prices and reports the chosen one', () => {
    const { onTierChange } = renderForm();

    fireEvent.click(screen.getByRole('radio', { name: /Regular/ }));

    expect(screen.getByText('€29.00')).toBeInTheDocument();
    expect(onTierChange).toHaveBeenCalledWith('2');
  });

  it('keeps Continue disabled and says what is missing until a tier is chosen and the terms accepted', () => {
    renderForm();

    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeDisabled();
    expect(screen.getByText('Choose a ticket type.')).toBeInTheDocument();
    expect(screen.getByText('Accept the terms and conditions.')).toBeInTheDocument();
  });

  it('lets a logged-in buyer continue with a tier and the terms accepted', () => {
    const { onContinue } = renderForm({ tierId: '1', termsAccepted: true });

    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));

    expect(onContinue).toHaveBeenCalled();
    expect(screen.getAllByText('€29.00').length).toBeGreaterThan(1); // the tier and the total
  });

  it('asks a visitor to log in, without the terms yet', () => {
    const { onContinue } = renderForm({ account: 'loggedOut', tierId: '1' });

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log in to continue' }));

    expect(onContinue).toHaveBeenCalled();
  });

  it('greys out a sold-out tier and warns when few places are left', () => {
    renderForm({
      ticket: ticket([
        tier('1', { name: 'Student', capacity: 2, sold: 1, inCheckout: 1 }),
        tier('2', { name: 'Regular', capacity: 10, sold: 7 }),
      ]),
    });

    expect(screen.getByRole('radio', { name: /Student/ })).toBeDisabled();
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('Only 3 left')).toBeInTheDocument();
  });

  it('opens the explanation of a tier on tap', () => {
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'More about Student' }));

    expect(screen.getByRole('tooltip')).toHaveTextContent('For students');
    expect(screen.getByRole('button', { name: 'More about Student' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('does not choose a tier when its explanation is tapped', () => {
    const { onTierChange } = renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'More about Student' }));
    fireEvent.click(screen.getByRole('tooltip'));

    expect(onTierChange).not.toHaveBeenCalled();
  });

  it('offers a free tier as registration, not payment', () => {
    renderForm({ ticket: ticket([tier('1', { name: 'Free', price: 0 })]), tierId: '1', termsAccepted: true });

    expect(screen.getByRole('button', { name: 'Register' })).toBeEnabled();
  });

  it('cannot be submitted as a preview', () => {
    renderForm({ account: 'preview', tierId: '1', termsAccepted: true });

    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeDisabled();
  });

  it('shows why the server refused', () => {
    renderForm({ tierId: '1', termsAccepted: true, errorKey: 'SOLD_OUT' });

    expect(screen.getByRole('alert')).toHaveTextContent('This ticket type was sold out just now');
  });
});

describe('TicketPurchaseForm: Ticket Questions', () => {
  const question = (id: string, fields: Partial<Question> = {}): Question => ({
    id,
    label: `Question ${id}`,
    type: 'short',
    options: [],
    required: false,
    onlyWith: [],
    ...fields,
  });
  const withQuestions = (...questions: Question[]): Ticket => ({
    ...ticket([tier('1', { name: 'Student' }), tier('2', { name: 'Regular' })]),
    questions,
  });

  it('keeps Continue disabled and names a missing required answer', () => {
    renderForm({
      ticket: withQuestions(question('q1', { label: 'Your city', required: true })),
      tierId: '1',
      termsAccepted: true,
      answers: {},
    });

    expect(screen.getByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(screen.getByText('Answer “Your city”.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeDisabled();
  });

  it('lets the buyer continue once the required answers are given', () => {
    const { onContinue } = renderForm({
      ticket: withQuestions(
        question('q1', { label: 'Your city', required: true }),
        question('q2', { label: 'Photos are fine', type: 'checkbox', required: true })
      ),
      tierId: '1',
      termsAccepted: true,
      answers: { q1: 'Kiel', q2: true },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));

    expect(onContinue).toHaveBeenCalled();
  });

  it('reports each kind of answer as the buyer gives it', () => {
    const onAnswerChange = jest.fn();
    renderForm({
      ticket: withQuestions(
        question('short', { label: 'City' }),
        question('long', { label: 'Why', type: 'long' }),
        question('single', { label: 'Size', type: 'single', options: ['S', 'M'] }),
        question('multi', { label: 'Food', type: 'multi', options: ['Veggie', 'Vegan'] }),
        question('box', { label: 'Photos are fine', type: 'checkbox' })
      ),
      tierId: '1',
      answers: { multi: ['Veggie'] },
      onAnswerChange,
    });

    fireEvent.change(screen.getByRole('textbox', { name: 'City' }), { target: { value: 'Kiel' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Why' }), { target: { value: 'Curious' } });
    fireEvent.click(screen.getByRole('radio', { name: 'M' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Vegan' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Photos are fine/ }));

    expect(onAnswerChange.mock.calls).toEqual([
      ['short', 'Kiel'],
      ['long', 'Curious'],
      ['single', 'M'],
      ['multi', ['Veggie', 'Vegan']],
      ['box', true],
    ]);
  });

  it('drops a choice the organizer removed when the buyer changes their picks', () => {
    const onAnswerChange = jest.fn();
    renderForm({
      ticket: withQuestions(question('q1', { label: 'Food', type: 'multi', options: ['Veggie', 'Vegan'] })),
      tierId: '1',
      answers: { q1: ['Fish', 'Veggie'] },
      onAnswerChange,
    });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Vegan' }));

    expect(onAnswerChange).toHaveBeenCalledWith('q1', ['Veggie', 'Vegan']);
  });

  it('asks a question limited to a tier only once that tier is chosen', () => {
    const conditional = withQuestions(question('q1', { label: 'Student ID', onlyWith: ['1'] }));

    renderForm({ ticket: conditional, tierId: '2' });
    expect(screen.queryByRole('textbox', { name: 'Student ID' })).not.toBeInTheDocument();

    renderForm({ ticket: conditional, tierId: '1' });
    expect(screen.getByRole('textbox', { name: 'Student ID' })).toBeInTheDocument();
  });

  it('marks required questions and shows no section when nothing is asked', () => {
    renderForm({ ticket: withQuestions(question('q1', { label: 'City', required: true })), tierId: '1' });
    expect(screen.getByRole('textbox', { name: /City/ })).toBeRequired();

    renderForm({ ticket: withQuestions(question('q2', { onlyWith: ['2'] })), tierId: '1' });
    expect(screen.getAllByRole('heading', { name: 'About you' })).toHaveLength(1);
  });
});
