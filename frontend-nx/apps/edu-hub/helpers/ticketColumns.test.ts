import { ticketColumns } from './ticketColumns';

const labels = { tier: 'Ticket', yes: 'Yes', unlabelled: '(no text)' };

const ticket = {
  TicketOptions: [
    { id: 1, kind: 'TIER', name: 'Student' },
    { id: 2, kind: 'TIER', name: 'Regular' },
  ],
  TicketQuestions: [
    { id: 11, label: 'Food', type: 'MULTI', choices: ['Veggie', 'Vegan'], required: false, onlyWith: [], sortOrder: 2 },
    { id: 10, label: 'City', type: 'SHORT', choices: [], required: true, onlyWith: [], sortOrder: 1 },
    { id: 12, label: 'Photos', type: 'CHECKBOX', choices: [], required: false, onlyWith: [], sortOrder: 3 },
  ],
};

const values = (columns: ReturnType<typeof ticketColumns>, enrollment: Parameters<ReturnType<typeof ticketColumns>[number]['value']>[0]) =>
  columns.map((c) => c.value(enrollment));

describe('ticketColumns', () => {
  it('gives no columns to a course without a Ticket', () => {
    expect(ticketColumns(null, labels)).toEqual([]);
  });

  it('has the tier, then one column per question in order', () => {
    expect(ticketColumns(ticket, labels).map((c) => c.header)).toEqual(['Ticket', 'City', 'Food', 'Photos']);
  });

  it('shows the tier name and each answer as text', () => {
    const columns = ticketColumns(ticket, labels);

    expect(values(columns, { ticketOptionId: 2, ticketAnswers: { 10: 'Kiel', 11: ['Veggie', 'Vegan'], 12: true } })).toEqual([
      'Regular',
      'Kiel',
      'Veggie, Vegan',
      'Yes',
    ]);
  });

  it('leaves cells empty for what was not bought or not answered', () => {
    const columns = ticketColumns(ticket, labels);

    expect(values(columns, { ticketOptionId: null, ticketAnswers: null })).toEqual(['', '', '', '']);
    expect(values(columns, { ticketOptionId: 99, ticketAnswers: { 12: false, 11: [] } })).toEqual(['', '', '', '']);
  });

  it('lists the add-ons of the current Order when asked for, after the tier', () => {
    const withAddons = {
      ...ticket,
      TicketOptions: [...ticket.TicketOptions, { id: 5, kind: 'ADDON', name: 'Dinner' }, { id: 6, kind: 'ADDON', name: 'Shirt' }],
    };
    const columns = ticketColumns(withAddons, { ...labels, addons: 'Extras' });

    expect(columns.map((c) => c.header)).toEqual(['Ticket', 'Extras', 'City', 'Food', 'Photos']);
    expect(
      columns[1].value({
        orderId: 8,
        TicketAddons: [
          { orderId: 7, ticketOptionId: 6 },
          { orderId: 8, ticketOptionId: 5 },
        ],
      })
    ).toBe('Dinner');
    expect(columns[1].value({ orderId: null, TicketAddons: [{ orderId: 7, ticketOptionId: 6 }] })).toBe('');
    expect(ticketColumns(ticket, { ...labels, addons: 'Extras' })).toHaveLength(4);
  });
});
