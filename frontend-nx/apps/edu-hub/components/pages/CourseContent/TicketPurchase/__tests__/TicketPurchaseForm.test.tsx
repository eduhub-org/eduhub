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

const baseProps: TicketPurchaseFormProps = {
  ticket: ticket([]),
  tierId: null,
  onTierChange: jest.fn(),
  account: 'loggedIn',
  termsAccepted: false,
  onTermsChange: jest.fn(),
  onContinue: jest.fn(),
};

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

    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeDisabled();
    expect(screen.getByText('Choose a ticket type.')).toBeInTheDocument();
    expect(screen.getByText('Accept the terms and conditions.')).toBeInTheDocument();
  });

  it('lets a logged-in buyer continue with a tier and the terms accepted', () => {
    const { onContinue } = renderForm({ tierId: '1', termsAccepted: true });

    fireEvent.click(screen.getByRole('button', { name: 'Order with obligation to pay' }));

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

  it('keeps the explanation out of the label, and the price part of it', () => {
    const { onTierChange } = renderForm();

    expect(screen.getByRole('button', { name: 'More about Student' }).closest('label')).toBeNull();
    const student = screen.getByRole('radio', { name: /Student.*€/ }) as HTMLInputElement;
    fireEvent.click(student.labels?.[1] as HTMLElement);
    expect(onTierChange).toHaveBeenCalledWith(student.value);
  });

  it('offers a free tier as registration, not payment', () => {
    renderForm({ ticket: ticket([tier('1', { name: 'Free', price: 0 })]), tierId: '1', termsAccepted: true });

    expect(screen.getByRole('button', { name: 'Register' })).toBeEnabled();
  });

  it('cannot be submitted as a preview', () => {
    renderForm({ account: 'preview', tierId: '1', termsAccepted: true });

    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeDisabled();
  });

  it('shows why the server refused', () => {
    renderForm({ tierId: '1', termsAccepted: true, errorKey: 'SOLD_OUT' });

    expect(screen.getByRole('alert')).toHaveTextContent('Something you chose was sold out just now');
  });
});

describe('TicketPurchaseForm: add-ons', () => {
  const addon = (id: string, fields: Partial<Option> = {}): Option => tier(id, { name: `Add-on ${id}`, price: 1500, ...fields });
  const withAddons = (...addons: Option[]): Ticket => ({
    tiers: [tier('1', { name: 'Student', price: 2900 }), tier('2', { name: 'Regular' })],
    addons,
    questions: [],
    maxPerOrder: 10,
  });
  const renderWithAddons = (addons: Option[], props: Partial<TicketPurchaseFormProps> = {}) => {
    const onAddonsChange = jest.fn();
    const onTierChange = jest.fn();
    render(
      <TicketPurchaseForm
        ticket={withAddons(...addons)}
        tierId="2"
        onTierChange={onTierChange}
        addonIds={[]}
        onAddonsChange={onAddonsChange}
        account="loggedIn"
        termsAccepted
        onTermsChange={jest.fn()}
        {...props}
      />
    );
    return { onAddonsChange, onTierChange };
  };

  it('offers the add-ons under "Extras" and reports a ticked one', () => {
    const { onAddonsChange } = renderWithAddons([addon('10', { name: 'Dinner' })]);

    expect(screen.getByRole('heading', { name: 'Extras' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Dinner/ }));

    expect(onAddonsChange).toHaveBeenCalledWith(['10']);
  });

  it('shows only the add-ons offered with the chosen tier', () => {
    renderWithAddons([addon('10', { name: 'Dinner', onlyWith: ['2'] }), addon('11', { name: 'Mug', onlyWith: ['1'] })]);

    expect(screen.getByRole('checkbox', { name: /Dinner/ })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Mug/ })).not.toBeInTheDocument();
  });

  it('drops chosen add-ons that do not fit a newly chosen tier', () => {
    const { onAddonsChange, onTierChange } = renderWithAddons(
      [addon('10', { name: 'Dinner', onlyWith: ['2'] }), addon('11', { name: 'Mug' })],
      { addonIds: ['10', '11'] }
    );

    fireEvent.click(screen.getByRole('radio', { name: /Student/ }));

    expect(onTierChange).toHaveBeenCalledWith('1');
    expect(onAddonsChange).toHaveBeenCalledWith(['11']);
  });

  it('drops an add-on that depended on an add-on being unticked', () => {
    const { onAddonsChange } = renderWithAddons(
      [addon('10', { name: 'Dinner' }), addon('11', { name: 'Wine', onlyWith: ['10'] })],
      { addonIds: ['10', '11'] }
    );

    fireEvent.click(screen.getByRole('checkbox', { name: /Dinner/ }));

    expect(onAddonsChange).toHaveBeenCalledWith([]);
  });

  it('adds chosen add-ons to the summary and the total', () => {
    renderWithAddons([addon('10', { name: 'Dinner', price: 1500 })], { addonIds: ['10'] });

    expect(screen.getByText('+ Dinner')).toBeInTheDocument();
    expect(screen.getByText('€64.00')).toBeInTheDocument(); // 49 + 15
  });

  it('greys out a sold-out add-on and warns when few are left', () => {
    renderWithAddons([
      addon('10', { name: 'Dinner', capacity: 20, sold: 20 }),
      addon('11', { name: 'Boat trip', capacity: 10, sold: 6, inCheckout: 2 }),
    ]);

    expect(screen.getByRole('checkbox', { name: /Dinner/ })).toBeDisabled();
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('Only 2 left')).toBeInTheDocument();
  });

  it('asks to remove a chosen add-on that sold out meanwhile', () => {
    renderWithAddons([addon('10', { name: 'Dinner', capacity: 20, sold: 20 })], { addonIds: ['10'] });

    expect(screen.getByRole('checkbox', { name: /Dinner/ })).toBeEnabled();
    expect(screen.getByText('Dinner is sold out. Remove it to continue.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeDisabled();
  });

  it('opens the explanation of an add-on on click, without ticking it', () => {
    const { onAddonsChange } = renderWithAddons([addon('10', { name: 'Dinner', description: 'Three courses' })]);

    fireEvent.click(screen.getByRole('button', { name: 'More about Dinner' }));

    expect(screen.getByRole('tooltip')).toHaveTextContent('Three courses');
    fireEvent.click(screen.getByRole('tooltip'));
    expect(onAddonsChange).not.toHaveBeenCalled();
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
    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeDisabled();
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

    fireEvent.click(screen.getByRole('button', { name: 'Order with obligation to pay' }));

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

describe('TicketPurchaseForm: applying with payment (#2361)', () => {
  const REFUND_PROMISE = "You pay now to apply. If you're not accepted, you get the full amount back.";
  const full = tier('1', { name: 'Regular', capacity: 1, sold: 1 });

  it('promises the refund before paying, and names the button after both', () => {
    const { onContinue } = renderForm({ selection: true, tierId: '1', termsAccepted: true });

    expect(screen.getByText(REFUND_PROMISE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Apply and pay' }));
    expect(onContinue).toHaveBeenCalled();
  });

  it('shows the promise to visitors too, and none on direct registration', () => {
    const { rerender } = render(
      <TicketPurchaseForm ticket={ticket([full])} tierId={null} account="loggedOut" termsAccepted={false} selection />
    );
    expect(screen.getByText(REFUND_PROMISE)).toBeInTheDocument();

    rerender(<TicketPurchaseForm ticket={ticket([full])} tierId={null} account="loggedOut" termsAccepted={false} />);
    expect(screen.queryByText(REFUND_PROMISE)).not.toBeInTheDocument();
  });

  it('takes an application for a free tier without talking of money', () => {
    renderForm({ selection: true, ticket: ticket([tier('1', { price: 0 })]), tierId: '1', termsAccepted: true });

    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(screen.queryByText(REFUND_PROMISE)).not.toBeInTheDocument();
  });

  it('says when the places of an option or the course are taken, and still takes the application', () => {
    const addon = tier('10', { name: 'Dinner', capacity: 1, sold: 1 });
    const onAddonsChange = jest.fn();
    const { onTierChange } = renderForm({
      selection: true,
      coursePlacesTaken: true,
      ticket: { ...ticket([full, tier('2', { capacity: 10, sold: 8 })]), addons: [addon] },
      tierId: '2',
      termsAccepted: true,
      onAddonsChange,
    });

    expect(screen.getByText(/All places are currently taken\. You can still apply/)).toBeInTheDocument();
    expect(screen.getAllByText('All places taken')).toHaveLength(2);
    expect(screen.queryByText('Sold out')).not.toBeInTheDocument();
    expect(screen.queryByText('Only 2 left')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Regular/ }));
    expect(onTierChange).toHaveBeenCalledWith('1');
    fireEvent.click(screen.getByRole('checkbox', { name: /Dinner/ }));
    expect(onAddonsChange).toHaveBeenCalledWith(['10']);
    expect(screen.getByRole('button', { name: 'Apply and pay' })).toBeEnabled();
  });

  it('keeps a taken option sold out where only the buyer can be added but nobody is chosen', () => {
    renderForm({ ticket: ticket([full]) });

    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByRole('radio')).toBeDisabled();
  });
});

describe('the right of withdrawal (#2358)', () => {
  const oneTier = ticket([tier('1')]);

  it('says before paying whether one can withdraw, and nothing for a free Order', () => {
    const { unmount } = render(<TicketPurchaseForm {...baseProps} ticket={oneTier} tierId="1" rightOfWithdrawal />);
    expect(screen.getByText(/withdraw from this order within 14 days/)).toBeInTheDocument();
    unmount();
    const second = render(<TicketPurchaseForm {...baseProps} ticket={oneTier} tierId="1" rightOfWithdrawal={false} />);
    expect(screen.getByText(/No right of withdrawal/)).toBeInTheDocument();
    second.unmount();
    render(<TicketPurchaseForm {...baseProps} ticket={ticket([tier('1', { price: 0 })])} tierId="1" rightOfWithdrawal asksEarlyStart />);
    expect(screen.queryByText(/withdrawal/)).not.toBeInTheDocument();
  });

  it('holds the purchase until the early start is asked for', () => {
    const onEarlyStartChange = jest.fn();
    const props = { ...baseProps, ticket: oneTier, tierId: '1', termsAccepted: true, rightOfWithdrawal: true, asksEarlyStart: true, onEarlyStartChange };
    const { rerender } = render(<TicketPurchaseForm {...props} />);
    expect(screen.getByText('Agree to the start during the withdrawal period.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /I ask for the offering to start/ }));
    expect(onEarlyStartChange).toHaveBeenCalledWith(true);
    rerender(<TicketPurchaseForm {...props} earlyStartAccepted />);
    expect(screen.queryByText('Agree to the start during the withdrawal period.')).not.toBeInTheDocument();
  });

  it('does not ask for it where there is no right to lose', () => {
    render(<TicketPurchaseForm {...baseProps} ticket={oneTier} tierId="1" rightOfWithdrawal={false} asksEarlyStart />);
    expect(screen.queryByRole('checkbox', { name: /I ask for the offering to start/ })).not.toBeInTheDocument();
  });
});
