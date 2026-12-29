import { FC, useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { Option, Order, Ticket } from '@opencampus/ticket-rules';

import { TicketPurchaseForm, TicketPurchaseFormProps } from '../TicketPurchaseForm';

// Several Tickets in one Order (#2337). The English texts, looked up by key, so the assertions read
// what buyers read.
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

const TICKET: Ticket = {
  tiers: [tier('1', { name: 'Student', price: 2900, capacity: 1 }), tier('2', { name: 'Regular' })],
  addons: [],
  questions: [],
  maxPerOrder: 3,
};

const person = (fields: Partial<Order['people'][number]> = {}) => ({
  tierId: null,
  addonIds: [],
  answers: {},
  name: '',
  email: '',
  ...fields,
});

/** The form with its Order kept in state, as the buying page keeps it. */
const Stateful: FC<{ initial: Order; onChange?: (order: Order) => void } & Partial<TicketPurchaseFormProps>> = ({
  initial,
  onChange,
  ...props
}) => {
  const [order, setOrder] = useState(initial);
  return (
    <TicketPurchaseForm
      ticket={TICKET}
      tierId={null}
      order={order}
      onOrderChange={(next) => {
        setOrder(next);
        onChange?.(next);
      }}
      allowOthers
      account="loggedIn"
      termsAccepted
      onTermsChange={jest.fn()}
      onContinue={jest.fn()}
      {...props}
    />
  );
};

const block = (label: string) => screen.getByRole('group', { name: label });

describe('TicketPurchaseForm: several people', () => {
  it('adds a person with their own tier, name and email', () => {
    const onChange = jest.fn();
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' })] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /Add a person/ }));
    const second = block('Person 2');
    fireEvent.click(within(second).getByRole('radio', { name: /Regular/ }));
    fireEvent.change(within(second).getByLabelText('Name'), { target: { value: 'Kim Kind' } });
    fireEvent.change(within(second).getByLabelText('Email'), { target: { value: 'kim@example.org' } });

    expect(onChange).toHaveBeenLastCalledWith({
      buyerAttends: true,
      people: [person({ tierId: '2' }), person({ tierId: '2', name: 'Kim Kind', email: 'kim@example.org' })],
    });
    expect(screen.getByText('€98.00')).toBeInTheDocument(); // the total of both
    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeEnabled();
  });

  it('says what is missing for whom', () => {
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' }), person({ tierId: '2' })] }} />);

    expect(screen.getByText('Person 2: Enter the name.')).toBeInTheDocument();
    expect(screen.getByText('Person 2: Enter the email address.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Order with obligation to pay' })).toBeDisabled();
  });

  it('shows "None left" when earlier people in the Order took the last places', () => {
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '1' }), person()] }} />);

    const second = block('Person 2');
    expect(within(second).getByRole('radio', { name: /Student/ })).toBeDisabled();
    expect(within(second).getByText('None left')).toBeInTheDocument();
    expect(within(block('You')).getByRole('radio', { name: /Student/ })).toBeEnabled();
  });

  it('removes a person again', () => {
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' }), person()] }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Person 2' }));

    expect(screen.queryByRole('group', { name: 'Person 2' })).not.toBeInTheDocument();
  });

  it('lets the buyer pay without taking part', () => {
    const onChange = jest.fn();
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' })] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole('checkbox', { name: "I'm taking part myself" }));

    expect(onChange).toHaveBeenLastCalledWith({ buyerAttends: false, people: [person({ tierId: '2' })] });
    expect(within(block('Person 1')).getByLabelText('Name')).toBeInTheDocument();
  });

  it("drops the buyer's own block when others are in the Order, and keeps them when ticked again", () => {
    const onChange = jest.fn();
    const kim = person({ tierId: '2', name: 'Kim Kind', email: 'kim@example.org' });
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' }), kim] }} onChange={onChange} />);

    const attends = screen.getByRole('checkbox', { name: "I'm taking part myself" });
    fireEvent.click(attends);
    expect(onChange).toHaveBeenLastCalledWith({ buyerAttends: false, people: [kim] });

    fireEvent.click(attends);
    expect(onChange).toHaveBeenLastCalledWith({ buyerAttends: true, people: [person(), kim] });
  });

  it('offers no more people than the course allows per Order', () => {
    render(
      <Stateful
        initial={{ buyerAttends: true, people: [person({ tierId: '2' }), person({ tierId: '2' }), person({ tierId: '2' })] }}
      />
    );

    expect(screen.queryByRole('button', { name: /Add a person/ })).not.toBeInTheDocument();
    expect(screen.getByText('At most 3 tickets per order.')).toBeInTheDocument();
  });

  it('buys only for the buyer where others cannot be added', () => {
    render(<Stateful initial={{ buyerAttends: true, people: [person({ tierId: '2' })] }} allowOthers={false} />);

    expect(screen.queryByRole('button', { name: /Add a person/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: "I'm taking part myself" })).not.toBeInTheDocument();
  });
});
