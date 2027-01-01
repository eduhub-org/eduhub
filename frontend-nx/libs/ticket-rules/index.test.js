// Run: node --test frontend-nx/libs/ticket-rules/*.test.js (CI: functions-code-checks.yml)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buyerOnlyOrder,
  capacityExceededBy,
  coursePublishProblems,
  isPaid,
  lineItems,
  orderProblems,
  orderTotal,
  placesLeftFor,
  publishProblems,
  tidy,
  visibleAddons,
  visibleQuestions,
} from './index.js';

/** @returns {import('./index.js').Option} */
const option = (id, fields = {}) => ({
  id,
  name: `Option ${id}`,
  description: '',
  price: 0,
  capacity: null,
  sold: 0,
  inCheckout: 0,
  hidden: false,
  vat: 'org',
  onlyWith: [],
  ...fields,
});

/** @returns {import('./index.js').Question} */
const question = (id, fields = {}) => ({
  id,
  label: `Question ${id}`,
  type: 'short',
  options: [],
  required: false,
  onlyWith: [],
  ...fields,
});

/** @returns {import('./index.js').Ticket} */
const ticket = (fields = {}) => ({
  tiers: [option('t1', { price: 4900 })],
  addons: [],
  questions: [],
  maxPerOrder: 10,
  ...fields,
});

/** @returns {import('./index.js').Person} */
const person = (fields = {}) => ({
  tierId: 't1',
  addonIds: [],
  answers: {},
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  ...fields,
});

const codes = (problems) => problems.map((p) => p.code);

describe('isPaid', () => {
  const cases = [
    ['all free', ticket({ tiers: [option('t1')] }), false],
    ['a paid tier', ticket(), true],
    ['only a paid add-on', ticket({ tiers: [option('t1')], addons: [option('a1', { price: 500 })] }), true],
  ];
  for (const [name, t, expected] of cases) {
    it(name, () => assert.equal(isPaid(t), expected));
  }
});

describe('publishProblems', () => {
  const cases = [
    ['a valid ticket has none', ticket(), []],
    ['no tier at all', ticket({ tiers: [] }), [{ code: 'noTier' }]],
    ['only hidden tiers', ticket({ tiers: [option('t1', { hidden: true, price: 100 })] }), [{ code: 'noTier' }]],
    [
      'an unnamed tier',
      ticket({ tiers: [option('t1', { name: '  ', price: 100 })] }),
      [{ code: 'unnamedTier', optionId: 't1' }],
    ],
    [
      'an unnamed add-on',
      ticket({ addons: [option('a1', { name: '' })] }),
      [{ code: 'unnamedAddon', optionId: 'a1' }],
    ],
    [
      'an unlabelled question',
      ticket({ questions: [question('q1', { label: ' ' })] }),
      [{ code: 'unlabelledQuestion', questionId: 'q1' }],
    ],
    [
      'pick-one with one answer',
      ticket({ questions: [question('q1', { type: 'single', options: ['S', ' '] })] }),
      [{ code: 'tooFewChoices', questionId: 'q1' }],
    ],
    [
      'pick-several with the same answer twice',
      ticket({ questions: [question('q1', { type: 'multi', options: ['S', 'S'] })] }),
      [{ code: 'tooFewChoices', questionId: 'q1' }],
    ],
    [
      'pick-one with two answers is fine',
      ticket({ questions: [question('q1', { type: 'single', options: ['S', 'M'] })] }),
      [],
    ],
    [
      'unconfirmed free tier on a paid course',
      ticket({ tiers: [option('t1', { price: 4900 }), option('t2')] }),
      [{ code: 'unconfirmedFreeTier', optionId: 't2' }],
    ],
    [
      'confirmed free tier on a paid course',
      ticket({ tiers: [option('t1', { price: 4900 }), option('t2', { freeConfirmed: true })] }),
      [],
    ],
    [
      'hidden free tier on a paid course needs no confirmation',
      ticket({ tiers: [option('t1', { price: 4900 }), option('t2', { hidden: true })] }),
      [],
    ],
    ['free tier on a free course', ticket({ tiers: [option('t1')] }), []],
    [
      'a condition naming an option that does not exist',
      ticket({ questions: [question('q1', { onlyWith: ['gone'] })] }),
      [{ code: 'unknownCondition', questionId: 'q1' }],
    ],
    [
      'a chained condition (add-on limited to a limited add-on)',
      ticket({
        tiers: [option('t1', { price: 100 }), option('t2', { price: 200 })],
        addons: [option('a1', { onlyWith: ['t2'] }), option('a2', { onlyWith: ['a1'] })],
      }),
      [{ code: 'chainedCondition', optionId: 'a2' }],
    ],
    [
      'a question limited to a limited add-on is one level',
      ticket({
        tiers: [option('t1', { price: 100 }), option('t2', { price: 200 })],
        addons: [option('a1', { onlyWith: ['t2'] })],
        questions: [question('q1', { onlyWith: ['a1'] })],
      }),
      [],
    ],
  ];
  for (const [name, t, expected] of cases) {
    it(name, () => assert.deepEqual(publishProblems(t, { isEvent: false }), expected));
  }
});

describe('conditions', () => {
  const t = ticket({
    tiers: [option('t1', { price: 4900 }), option('t2', { price: 9900 })],
    addons: [
      option('a1'),
      option('a2', { onlyWith: ['t2'] }),
      option('a3', { hidden: true }),
      option('a4', { capacity: 1, sold: 1 }),
      option('a5', { onlyWith: ['a3', 'gone'] }),
    ],
    questions: [question('q1'), question('q2', { onlyWith: ['a2'] }), question('q3', { onlyWith: ['t1', 't2'] })],
  });
  const ids = (items) => items.map((i) => i.id);

  const cases = [
    ['no tier yet', person({ tierId: null }), ['a1', 'a4'], ['q1']],
    ['tier without the dinner', person({ tierId: 't1' }), ['a1', 'a4'], ['q1', 'q3']],
    ['tier that offers the dinner', person({ tierId: 't2' }), ['a1', 'a2', 'a4'], ['q1', 'q3']],
    ['dinner chosen', person({ tierId: 't2', addonIds: ['a2'] }), ['a1', 'a2', 'a4'], ['q1', 'q2', 'q3']],
  ];
  for (const [name, p, addons, questions] of cases) {
    it(`${name}: add-ons (sold out stay, hidden go)`, () => assert.deepEqual(ids(visibleAddons(t, p)), addons));
    it(`${name}: questions`, () => assert.deepEqual(ids(visibleQuestions(t, p)), questions));
  }

  const tidyCases = [
    [
      'drops an add-on whose condition no longer holds, and its answers',
      person({ tierId: 't1', addonIds: ['a1', 'a2'], answers: { q1: 'x', q2: 'vegan' } }),
      person({ tierId: 't1', addonIds: ['a1'], answers: { q1: 'x' } }),
    ],
    [
      'keeps a valid choice as it is',
      person({ tierId: 't2', addonIds: ['a2'], answers: { q2: 'vegan' } }),
      person({ tierId: 't2', addonIds: ['a2'], answers: { q2: 'vegan' } }),
    ],
    [
      'drops hidden, unknown and repeated add-ons',
      person({ tierId: 't1', addonIds: ['a1', 'a3', 'nope', 'a1'] }),
      person({ tierId: 't1', addonIds: ['a1'] }),
    ],
    [
      'clears an unknown or hidden tier, and what depended on it',
      person({ tierId: 'nope', addonIds: ['a2'], answers: { q3: 'x' } }),
      person({ tierId: null, addonIds: [], answers: {} }),
    ],
    [
      'drops an add-on limited to a hidden or unknown add-on, even if that is still chosen',
      person({ tierId: 't1', addonIds: ['a3', 'gone', 'a5'] }),
      person({ tierId: 't1', addonIds: [] }),
    ],
    [
      'drops answers to questions that do not exist',
      person({ answers: { q1: 'x', old: 'y' } }),
      person({ answers: { q1: 'x' } }),
    ],
  ];
  for (const [name, p, expected] of tidyCases) {
    it(`tidy ${name}`, () => assert.deepEqual(tidy(t, p), expected));
  }

  it('tidy is idempotent', () => {
    const once = tidy(t, person({ tierId: 't1', addonIds: ['a3', 'a5', 'a1'] }));
    assert.deepEqual(tidy(t, once), once);
  });

  it('tidy does not change its input', () => {
    const p = person({ tierId: 't1', addonIds: ['a2'] });
    tidy(t, p);
    assert.deepEqual(p.addonIds, ['a2']);
  });
});

describe('placesLeftFor', () => {
  const t = ticket({
    tiers: [option('t1', { price: 4900 }), option('t2', { price: 9900, capacity: 5, sold: 2, inCheckout: 1 })],
    addons: [option('a1', { capacity: 3, sold: 3 }), option('a2', { capacity: 2 })],
  });
  const order = {
    buyerAttends: true,
    people: [
      person({ tierId: 't2', addonIds: ['a2'] }),
      person({ tierId: 't2', addonIds: ['a2'] }),
      person({ tierId: 't2' }),
    ],
  };
  const cases = [
    ['unlimited option', 't1', 0, null],
    ['first person: sold and in checkout count', 't2', 0, 2],
    ['second person: the first one counts too', 't2', 1, 1],
    ['third person: none left', 't2', 2, 0],
    ['sold out', 'a1', 0, 0],
    ['add-on chosen by both earlier people', 'a2', 2, 0],
    ['never below zero', 'a2', 3, 0],
  ];
  for (const [name, id, index, expected] of cases) {
    it(name, () => assert.equal(placesLeftFor(t, order, id, index), expected));
  }

  it('oversold counts give zero, not a negative number', () => {
    const over = ticket({ tiers: [option('t1', { capacity: 1, sold: 3 })] });
    assert.equal(placesLeftFor(over, { buyerAttends: true, people: [] }, 't1', 0), 0);
  });

  it('throws for an option the ticket does not have', () => {
    assert.throws(() => placesLeftFor(t, order, 'nope', 0));
  });
});

describe('orderProblems', () => {
  const t = ticket({
    tiers: [option('t1', { price: 4900 }), option('t2', { price: 9900, capacity: 1 })],
    addons: [option('a1', { onlyWith: ['t2'] }), option('a2', { capacity: 1, sold: 1 })],
    questions: [
      question('size', { type: 'single', options: ['S', 'M'], required: true }),
      question('topics', { type: 'multi', options: ['AI', 'Web'] }),
      question('consent', { type: 'checkbox', required: true }),
      question('note', { type: 'long', required: true, onlyWith: ['t2'] }),
    ],
    maxPerOrder: 2,
  });
  const ok = { size: 'S', consent: true };
  const buyer = (fields = {}) => person({ name: '', email: '', answers: ok, ...fields });
  const other = (fields = {}) => person({ name: 'Bo', email: 'bo@example.com', answers: ok, ...fields });

  const cases = [
    ['a valid single ticket', { buyerAttends: true, people: [buyer()] }, {}, []],
    ['an empty order', { buyerAttends: true, people: [] }, {}, [{ code: 'noPeople' }]],
    [
      'more tickets than the maximum',
      { buyerAttends: true, people: [buyer(), other(), other({ email: 'cy@example.com' })] },
      {},
      [{ code: 'tooManyTickets' }],
    ],
    [
      'selection course: buyer plus another person',
      { buyerAttends: true, people: [buyer(), other()] },
      { selection: true },
      [{ code: 'selectionOnlyBuyer' }],
    ],
    [
      'selection course: buyer not attending',
      { buyerAttends: false, people: [other()] },
      { selection: true },
      [{ code: 'selectionOnlyBuyer' }],
    ],
    ['selection course: only the buyer', { buyerAttends: true, people: [buyer()] }, { selection: true }, []],
    [
      'no tier chosen',
      { buyerAttends: true, people: [buyer({ tierId: null })] },
      {},
      [{ code: 'tierMissing', personIndex: 0 }],
    ],
    [
      'hidden or unknown tier',
      { buyerAttends: true, people: [buyer({ tierId: 'nope' })] },
      {},
      [{ code: 'tierMissing', personIndex: 0 }],
    ],
    [
      'an add-on whose condition does not hold',
      { buyerAttends: true, people: [buyer({ addonIds: ['a1'] })] },
      {},
      [{ code: 'addonNotAvailable', personIndex: 0, optionId: 'a1' }],
    ],
    [
      'a sold-out add-on',
      { buyerAttends: true, people: [buyer({ addonIds: ['a2'] })] },
      {},
      [{ code: 'soldOut', personIndex: 0, optionId: 'a2' }],
    ],
    [
      'the last place taken by an earlier person in the order',
      {
        buyerAttends: true,
        people: [buyer({ tierId: 't2', answers: { ...ok, note: 'x' } }), other({ tierId: 't2', answers: { ...ok, note: 'y' } })],
      },
      {},
      [{ code: 'soldOut', personIndex: 1, optionId: 't2' }],
    ],
    [
      'required answers missing',
      { buyerAttends: true, people: [buyer({ answers: { size: '', consent: false } })] },
      {},
      [
        { code: 'answerMissing', personIndex: 0, questionId: 'size' },
        { code: 'answerMissing', personIndex: 0, questionId: 'consent' },
      ],
    ],
    [
      'a required question shown only with the chosen tier',
      { buyerAttends: true, people: [buyer({ tierId: 't2', answers: { ...ok, note: '  ' } })] },
      {},
      [{ code: 'answerMissing', personIndex: 0, questionId: 'note' }],
    ],
    [
      'answers that do not fit the question',
      { buyerAttends: true, people: [buyer({ answers: { size: 'XXL', consent: 'yes', topics: ['AI', 'Cooking'] } })] },
      {},
      [
        { code: 'invalidAnswer', personIndex: 0, questionId: 'size' },
        { code: 'invalidAnswer', personIndex: 0, questionId: 'topics' },
        { code: 'invalidAnswer', personIndex: 0, questionId: 'consent' },
      ],
    ],
    [
      'an optional pick-several left empty',
      { buyerAttends: true, people: [buyer({ answers: { ...ok, topics: [] } })] },
      {},
      [],
    ],
    [
      'other people need a name and a valid email',
      { buyerAttends: true, people: [buyer(), other({ name: ' ', email: 'not-an-email' })] },
      {},
      [
        { code: 'nameMissing', personIndex: 1 },
        { code: 'emailInvalid', personIndex: 1 },
      ],
    ],
    [
      'buyer not attending: the first person is someone else',
      { buyerAttends: false, people: [other({ name: '', email: '' })] },
      {},
      [
        { code: 'nameMissing', personIndex: 0 },
        { code: 'emailMissing', personIndex: 0 },
      ],
    ],
    [
      'the same email twice',
      { buyerAttends: false, people: [other(), other({ email: 'BO@example.com ' })] },
      {},
      [{ code: 'duplicateEmail', personIndex: 1 }],
    ],
  ];
  for (const [name, order, flags, expected] of cases) {
    it(name, () => assert.deepEqual(orderProblems(t, order, { selection: false, ...flags }), expected));
  }
});

describe('an application (course with selection) for options that are all taken', () => {
  // Undecided applicants are the reserve: a taken option can still be applied for (ADR 0015).
  const t = ticket({
    tiers: [option('t1', { price: 4900, capacity: 2, sold: 2 })],
    addons: [option('a1', { price: 1500, capacity: 1, sold: 1 })],
  });
  const order = { buyerAttends: true, people: [person({ tierId: 't1', addonIds: ['a1'] })] };

  it('is accepted', () => assert.deepEqual(orderProblems(t, order, { selection: true }), []));

  it('is still sold out with direct registration', () =>
    assert.deepEqual(
      orderProblems(t, order, { selection: false }).map((p) => [p.code, p.optionId]),
      [
        ['soldOut', 't1'],
        ['soldOut', 'a1'],
      ]
    ));
});

describe('lineItems and orderTotal', () => {
  const t = ticket({
    tiers: [option('t1', { name: 'Student', price: 4900 }), option('t2', { name: 'Regular', price: 9900, vat: '7' })],
    addons: [
      option('a1', { name: 'Certificate', price: 1500 }),
      option('a2', { name: 'Dinner', price: 3500, vat: '19', onlyWith: ['t2'] }),
      option('a3', { name: 'Workshop', price: 2500, vat: '0' }),
    ],
  });
  const order = {
    buyerAttends: true,
    people: [
      person({ tierId: 't1', addonIds: ['a1'] }),
      person({ tierId: 't2', addonIds: ['a2', 'a3'] }),
    ],
  };

  const vatCases = [
    ['organization rate 19', 19],
    ['organization exempt (0)', 0],
    ['organization rate unset (null) counts as exempt', null],
  ];
  for (const [name, orgVatRate] of vatCases) {
    it(`VAT per option, ${name}`, () => {
      const org = orgVatRate ?? 0;
      assert.deepEqual(lineItems(t, order, orgVatRate), [
        { personIndex: 0, optionId: 't1', kind: 'tier', name: 'Student', price: 4900, vatRate: org },
        { personIndex: 0, optionId: 'a1', kind: 'addon', name: 'Certificate', price: 1500, vatRate: org },
        { personIndex: 1, optionId: 't2', kind: 'tier', name: 'Regular', price: 9900, vatRate: 7 },
        { personIndex: 1, optionId: 'a2', kind: 'addon', name: 'Dinner', price: 3500, vatRate: 19 },
        { personIndex: 1, optionId: 'a3', kind: 'addon', name: 'Workshop', price: 2500, vatRate: 0 },
      ]);
    });
  }

  const totalCases = [
    ['the whole order', order, 4900 + 1500 + 9900 + 3500 + 2500],
    ['an empty order', { buyerAttends: true, people: [] }, 0],
    ['no tier chosen yet', { buyerAttends: true, people: [person({ tierId: null, addonIds: ['a1'] })] }, 1500],
    [
      'an add-on whose condition does not hold is not charged',
      { buyerAttends: true, people: [person({ tierId: 't1', addonIds: ['a2'] })] },
      4900,
    ],
  ];
  for (const [name, o, expected] of totalCases) {
    it(`orderTotal: ${name}`, () => assert.equal(orderTotal(t, o), expected));
  }
});

describe('buyerOnlyOrder', () => {
  it('is one Ticket for the buyer, checked like any Order', () => {
    const ticket = { tiers: [option('t')], addons: [], questions: [], maxPerOrder: 10 };
    assert.deepEqual(orderProblems(ticket, buyerOnlyOrder('t'), { selection: true }), []);
    assert.deepEqual(
      orderProblems(ticket, buyerOnlyOrder(null), { selection: false }).map((p) => p.code),
      ['tierMissing']
    );
  });

  it('carries the buyer\'s add-ons into the bill', () => {
    const ticket = {
      tiers: [option('t', { price: 1000 })],
      addons: [option('a', { price: 500, vat: '19' }), option('b', { price: 300 })],
      questions: [],
      maxPerOrder: 10,
    };
    const order = buyerOnlyOrder('t', ['a']);
    assert.deepEqual(orderProblems(ticket, order, { selection: false }), []);
    assert.deepEqual(
      lineItems(ticket, order, 7).map((i) => [i.optionId, i.kind, i.price, i.vatRate]),
      [
        ['t', 'tier', 1000, 7],
        ['a', 'addon', 500, 19],
      ]
    );
  });
});

describe('capacityExceededBy', () => {
  const dinner = option('dinner', { capacity: 5, sold: 4 });
  const offer = (tier = {}) => ticket({ tiers: [option('t1', { capacity: 10, sold: 8, ...tier })], addons: [dinner] });
  const choice = (tierId = 't1', addonIds = []) => ({ tierId, addonIds });

  /** @type {[string, import('./index.js').Ticket, { tierId: string | null, addonIds: string[] }[], object[]][]} */
  const cases = [
    ['nobody', offer(), [], []],
    ['exactly the places left', offer(), [choice(), choice()], []],
    [
      'one more than a tier has left',
      offer(),
      [choice(), choice(), choice()],
      [{ optionId: 't1', name: 'Option t1', exceededBy: 1, taken: 11, capacity: 10 }],
    ],
    [
      'a tier and an add-on at once',
      offer(),
      [choice('t1', ['dinner']), choice('t1', ['dinner']), choice('t1', ['dinner'])],
      [
        { optionId: 't1', name: 'Option t1', exceededBy: 1, taken: 11, capacity: 10 },
        { optionId: 'dinner', name: 'Option dinner', exceededBy: 2, taken: 7, capacity: 5 },
      ],
    ],
    ['an option without a limit', offer({ capacity: null }), [choice(), choice(), choice()], []],
    [
      'an option that is over its limit already: only the new people are counted',
      offer({ sold: 12 }),
      [choice()],
      [{ optionId: 't1', name: 'Option t1', exceededBy: 1, taken: 13, capacity: 10 }],
    ],
    ['an overbooked option nobody here chose', offer({ sold: 12 }), [choice(null)], []],
    [
      'an option hidden since they bought it',
      offer({ sold: 10, hidden: true }),
      [choice()],
      [{ optionId: 't1', name: 'Option t1', exceededBy: 1, taken: 11, capacity: 10 }],
    ],
  ];
  for (const [name, offered, people, expected] of cases) {
    it(name, () => assert.deepEqual(capacityExceededBy(offered, people), expected));
  }
});

describe('coursePublishProblems', () => {
  const row = (TicketOptions) => ({ maxPerOrder: 10, TicketOptions, TicketQuestions: [] });
  const tierRow = (changes = {}) => ({
    id: 1,
    kind: 'TIER',
    name: 'Regular',
    description: '',
    price: 0,
    capacity: null,
    vat: 'org',
    hidden: false,
    onlyWith: [],
    sortOrder: 0,
    ...changes,
  });
  const problems = (registrationType, ticket, programType = 'COURSES') =>
    coursePublishProblems({ registrationType, programType, ticket })?.map((p) => p.code) ?? null;

  it('null for a course that sells no Ticket, also when one is left over', () => {
    assert.equal(problems('APPROVAL_WITH_INPUT', row([])), null);
    assert.equal(problems('EXTERNAL_REGISTRATION', row([])), null);
    assert.equal(problems(null, row([])), null);
  });
  it('free direct registration works without a Ticket, but one that exists is checked', () => {
    assert.equal(problems('DIRECT_WITH_INPUT', null), null);
    assert.deepEqual(problems('DIRECT_WITH_INPUT', row([])), ['noTier']);
    assert.deepEqual(problems('DIRECT_WITH_INPUT', row([tierRow()])), []);
  });
  it('with payment a missing Ticket is a problem', () => {
    assert.deepEqual(problems('DIRECT_CONFIRMATION_AND_PAYMENT', null), ['noTier']);
    assert.deepEqual(problems('APPROVAL_WITH_INPUT_AND_PAYMENT', undefined), ['noTier']);
  });
  it('only events have to choose about withdrawal', () => {
    const paid = row([tierRow({ price: 1000 })]);
    assert.deepEqual(problems('DIRECT_CONFIRMATION_AND_PAYMENT', paid), []);
    assert.deepEqual(problems('DIRECT_CONFIRMATION_AND_PAYMENT', paid, 'EVENTS'), ['withdrawalUndecided']);
  });
});
