import {
  canOrderForOthers,
  centsToEuroInput,
  coursesWithTicketProblems,
  hasTicketTab,
  isApplicationWithPayment,
  sellsTickets,
  parseEuroToCents,
  problemKey,
  tierPriceSummary,
  toRulesTicket,
  TicketOptionRow,
} from './ticket';

const row = (overrides: Partial<TicketOptionRow> = {}): TicketOptionRow => ({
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
  ...overrides,
});

describe('hasTicketTab', () => {
  it.each([
    ['COURSES', 'DIRECT_CONFIRMATION', null, true],
    ['COURSES', 'APPROVAL_WITH_INPUT', null, false],
    // A link kept from an earlier external registration hides the tab, unless a Ticket is required.
    ['COURSES', 'DIRECT_CONFIRMATION', 'https://example.com', false],
    ['COURSES', 'DIRECT_CONFIRMATION_AND_PAYMENT', 'https://example.com', true],
    ['DEGREES', 'DIRECT_CONFIRMATION_AND_PAYMENT', null, false],
  ])('%s with %s and the link %s: %s', (type, registrationType, externalRegistrationLink, expected) => {
    expect(hasTicketTab({ Program: { type }, registrationType, externalRegistrationLink })).toBe(expected);
  });
});

describe('parseEuroToCents', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12,50', 1250],
    ['12.50', 1250],
    [' 0 ', 0],
    ['0,99', 99],
    ['1234', 123400],
  ])('reads %p as %p cents', (text, cents) => {
    expect(parseEuroToCents(text)).toBe(cents);
  });

  it.each(['', 'abc', '12,345', '-5', '1.000,00', '12 €'])('rejects %p', (text) => {
    expect(parseEuroToCents(text)).toBeNull();
  });
});

describe('centsToEuroInput', () => {
  it('writes whole euros without decimals and cents with two, in the locale', () => {
    expect(centsToEuroInput(1200, 'de')).toBe('12');
    expect(centsToEuroInput(1250, 'de')).toBe('12,50');
    expect(centsToEuroInput(1250, 'en')).toBe('12.50');
    expect(centsToEuroInput(5, 'de')).toBe('0,05');
  });

  it('round-trips through parseEuroToCents', () => {
    for (const cents of [0, 1, 99, 1250, 123456]) {
      expect(parseEuroToCents(centsToEuroInput(cents, 'de'))).toBe(cents);
    }
  });
});

describe('toRulesTicket', () => {
  it('splits tiers from add-ons in their order and uses string ids', () => {
    const ticket = toRulesTicket({
      maxPerOrder: 4,
      TicketOptions: [
        row({ id: 3, name: 'Supporter', sortOrder: 2 }),
        row({ id: 7, kind: 'ADDON', name: 'Dinner', onlyWith: [3] }),
        row({ id: 2, name: 'Student', sortOrder: 0 }),
      ],
    });

    expect(ticket.tiers.map((t) => t.id)).toEqual(['2', '3']);
    expect(ticket.addons).toEqual([expect.objectContaining({ id: '7', onlyWith: ['3'] })]);
    expect(ticket.questions).toEqual([]);
    expect(ticket.maxPerOrder).toBe(4);
  });

  it('counts nothing as sold while there are no Orders yet', () => {
    const [tier] = toRulesTicket({ maxPerOrder: 10, TicketOptions: [row()] }).tiers;
    expect(tier).toMatchObject({ sold: 0, inCheckout: 0 });
  });

  it('gives a course without a Ticket an empty one', () => {
    expect(toRulesTicket(null)).toEqual({ tiers: [], addons: [], questions: [], maxPerOrder: 10, rightOfWithdrawal: null });
  });
});

describe('tierPriceSummary', () => {
  const tier = (name: string, price: number) => ({ name, price });

  it('is null without tiers', () => {
    expect(tierPriceSummary([])).toBeNull();
  });

  it('lists up to three tiers with their prices', () => {
    const tiers = [tier('Student', 1000), tier('Regular', 2000), tier('Supporter', 5000)];
    expect(tierPriceSummary(tiers)).toEqual({ kind: 'list', tiers });
  });

  it('names only the cheapest price, as "from", for more than three', () => {
    const tiers = [tier('A', 2000), tier('B', 1500), tier('C', 3000), tier('D', 2500)];
    expect(tierPriceSummary(tiers)).toEqual({ kind: 'from', price: 1500 });
  });
});

describe('coursesWithTicketProblems', () => {
  const direct = (id: number, type = 'COURSES') => ({ id, registrationType: 'DIRECT_CONFIRMATION', Program: { type } });
  const paidApplication = (id: number) => ({ id, registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', Program: { type: 'COURSES' } });

  it('names the courses whose Ticket blocks publishing; free direct registration without a Ticket is not checked', () => {
    const tickets = [
      { courseId: 1, maxPerOrder: 10, TicketOptions: [row()] },
      { courseId: 2, maxPerOrder: 10, TicketOptions: [] },
      { courseId: 3, maxPerOrder: 10, TicketOptions: [row(), row({ id: 2, price: 0 })] },
    ];
    expect(coursesWithTicketProblems([direct(1), direct(2), direct(3), direct(4)], tickets)).toEqual([2, 3]);
  });

  it('blocks a paid event until its right of withdrawal is chosen (#2358)', () => {
    const tickets = [
      { courseId: 1, maxPerOrder: 10, TicketOptions: [row()] },
      { courseId: 2, maxPerOrder: 10, rightOfWithdrawal: false, TicketOptions: [row()] },
    ];
    expect(coursesWithTicketProblems([direct(1, 'EVENTS'), direct(2, 'EVENTS')], tickets)).toEqual([1]);
  });

  it('blocks an application with payment that has no Ticket: nobody could apply', () => {
    const tickets = [{ courseId: 1, maxPerOrder: 10, TicketOptions: [row()] }];
    expect(coursesWithTicketProblems([paidApplication(1), paidApplication(2)], tickets)).toEqual([2]);
  });

  it.each(['DIRECT_CONFIRMATION_AND_PAYMENT', 'DIRECT_WITH_INPUT_AND_PAYMENT'])(
    'blocks direct registration with payment that has no Ticket (%s)',
    (registrationType) => {
      expect(coursesWithTicketProblems([{ id: 1, registrationType, Program: { type: 'COURSES' } }], [])).toEqual([1]);
    }
  );

  it('ignores the unfinished Ticket of a course switched back to a free application', () => {
    const tickets = [{ courseId: 1, maxPerOrder: 10, TicketOptions: [] }];
    expect(coursesWithTicketProblems([{ id: 1, registrationType: 'APPROVAL_WITH_INPUT', Program: { type: 'COURSES' } }], tickets)).toEqual([]);
  });
});

describe('sellsTickets, canOrderForOthers and isApplicationWithPayment', () => {
  it.each([
    ['DIRECT_CONFIRMATION', true, true, false],
    ['DIRECT_WITH_INPUT_AND_PAYMENT', true, true, false],
    ['APPROVAL_WITH_INPUT_AND_PAYMENT', true, false, true],
    ['APPROVAL_WITH_INPUT', false, false, false],
    ['EXTERNAL_REGISTRATION', false, false, false],
    [null, false, false, false],
  ])('%p → sells %p, for others %p, application with payment %p', (type, sells, forOthers, application) => {
    expect(sellsTickets(type)).toBe(sells);
    expect(canOrderForOthers(type)).toBe(forOthers);
    expect(isApplicationWithPayment(type)).toBe(application);
  });
});

describe('problemKey', () => {
  it.each([
    ['noTier', 'no_tier'],
    ['unconfirmedFreeTier', 'unconfirmed_free_tier'],
  ] as const)('%s → %s', (code, key) => {
    expect(problemKey(code)).toBe(key);
  });
});
