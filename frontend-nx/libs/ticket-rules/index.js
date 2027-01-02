// @ts-check
/**
 * Ticket rules (ADR "Define Tickets in EduHub", issue #2332): what a Ticket
 * must have before its course is published, what a buyer can choose, how much
 * capacity is left and what an Order costs.
 *
 * Exists once and is imported by the edu-hub and StuJo frontends (alias
 * `@opencampus/ticket-rules`) and by the Node functions (callNodeFunction's
 * `./ticketRules` symlink, which the function zips carry as a real copy).
 * Plain ESM JavaScript with JSDoc types, no dependencies and no side effects,
 * so Node runs it without a build step and TypeScript reads its types.
 *
 * Prices are integer cents, gross. Problems are codes, not text: callers
 * translate them.
 */

import { ticketFromRow } from './rows.js';
import { rightOfWithdrawalOf } from './withdrawal.js';

/**
 * VAT choice of an option: like the organization, 19 %, 7 % or exempt.
 * @typedef {'org' | '19' | '7' | '0'} Vat
 */

/**
 * A Ticket Tier or an Add-on.
 * @typedef {object} Option
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {number} price cents, gross
 * @property {number | null} capacity null = unlimited
 * @property {number} sold paid purchases; on a course with selection only those of accepted people
 * @property {number} inCheckout open checkouts; none on a course with selection
 * @property {boolean} hidden not offered to buyers any more
 * @property {Vat} vat
 * @property {boolean} [freeConfirmed] the organizer confirmed a price of 0 on a paid course
 * @property {string[]} onlyWith ids of tiers or add-ons; empty = always offered
 */

/** @typedef {'short' | 'long' | 'single' | 'multi' | 'checkbox'} QuestionType */

/**
 * A Ticket Question.
 * @typedef {object} Question
 * @property {string} id
 * @property {string} label
 * @property {QuestionType} type
 * @property {string[]} options the answers to pick from (single, multi)
 * @property {boolean} required a required checkbox must be ticked
 * @property {string[]} onlyWith ids of tiers or add-ons; empty = always asked
 */

/**
 * @typedef {object} Ticket
 * @property {Option[]} tiers
 * @property {Option[]} addons
 * @property {Question[]} questions
 * @property {number} maxPerOrder most Tickets in one Order
 * @property {boolean | null} [rightOfWithdrawal] whether consumers can withdraw from the contract;
 *   null = the organizers have not chosen (see `rightOfWithdrawalOf`)
 */

/**
 * One Ticket of an Order: the person it is for and what they chose.
 * @typedef {object} Person
 * @property {string | null} tierId
 * @property {string[]} addonIds
 * @property {Record<string, unknown>} answers by question id
 * @property {string} name not needed for the buyer
 * @property {string} email not needed for the buyer
 */

/**
 * When the buyer attends, `people[0]` is the buyer, whose name and email come
 * from their account. Otherwise every person is someone else.
 * @typedef {object} Order
 * @property {boolean} buyerAttends
 * @property {Person[]} people
 */

/**
 * @typedef {'noTier' | 'unnamedTier' | 'unnamedAddon' | 'unlabelledQuestion'
 *   | 'tooFewChoices' | 'unconfirmedFreeTier' | 'unknownCondition'
 *   | 'chainedCondition' | 'withdrawalUndecided'} PublishProblemCode
 */

/**
 * @typedef {'noPeople' | 'tooManyTickets' | 'selectionOnlyBuyer' | 'tierMissing'
 *   | 'addonNotAvailable' | 'soldOut' | 'answerMissing' | 'invalidAnswer'
 *   | 'nameMissing' | 'emailMissing' | 'emailInvalid' | 'duplicateEmail'} OrderProblemCode
 */

/**
 * Something that must be fixed. The ids say where; absent ones do not apply.
 * @typedef {object} Problem
 * @property {PublishProblemCode | OrderProblemCode} code
 * @property {number} [personIndex] index into `order.people`
 * @property {string} [optionId]
 * @property {string} [questionId]
 */

/**
 * One line of an Order's bill.
 * @typedef {object} LineItem
 * @property {number} personIndex
 * @property {string} optionId
 * @property {'tier' | 'addon'} kind
 * @property {string} name
 * @property {number} price cents, gross
 * @property {number} vatRate percent, 0 = exempt
 */

/** @param {string} s */
const isBlank = (s) => s.trim() === '';

/**
 * A course is paid when at least one of its prices is above 0.
 * @param {Ticket} ticket
 */
export const isPaid = (ticket) => [...ticket.tiers, ...ticket.addons].some((o) => o.price > 0);

/**
 * What blocks publishing the course: the organizer's checklist.
 * @param {Ticket} ticket
 * @param {{ isEvent: boolean }} course whether it belongs to a program of type EVENTS
 * @returns {Problem[]}
 */
export function publishProblems(ticket, { isEvent }) {
  /** @type {Problem[]} */
  const out = [];
  const paid = isPaid(ticket);
  const optionsById = new Map([...ticket.tiers, ...ticket.addons].map((o) => [o.id, o]));

  /**
   * @param {string[]} onlyWith
   * @param {{ optionId?: string, questionId?: string }} where
   */
  const checkCondition = (onlyWith, where) => {
    if (onlyWith.some((id) => !optionsById.has(id))) out.push({ code: 'unknownCondition', ...where });
  };

  if (!ticket.tiers.some((t) => !t.hidden)) out.push({ code: 'noTier' });

  for (const tier of ticket.tiers) {
    if (isBlank(tier.name)) out.push({ code: 'unnamedTier', optionId: tier.id });
    if (paid && !tier.hidden && tier.price === 0 && !tier.freeConfirmed) {
      out.push({ code: 'unconfirmedFreeTier', optionId: tier.id });
    }
  }

  for (const addon of ticket.addons) {
    if (isBlank(addon.name)) out.push({ code: 'unnamedAddon', optionId: addon.id });
    checkCondition(addon.onlyWith, { optionId: addon.id });
    // One level only: an add-on may not depend on an add-on that has a
    // condition itself.
    if (addon.onlyWith.some((id) => (optionsById.get(id)?.onlyWith.length ?? 0) > 0)) {
      out.push({ code: 'chainedCondition', optionId: addon.id });
    }
  }

  for (const q of ticket.questions) {
    if (isBlank(q.label)) out.push({ code: 'unlabelledQuestion', questionId: q.id });
    if ((q.type === 'single' || q.type === 'multi') && choicesOf(q).length < 2) {
      out.push({ code: 'tooFewChoices', questionId: q.id });
    }
    checkCondition(q.onlyWith, { questionId: q.id });
  }

  if (paid && rightOfWithdrawalOf(ticket, { isEvent }) === null) out.push({ code: 'withdrawalUndecided' });

  return out;
}

/**
 * Whether a course of this Registration Type sells Tickets, and so has a Ticket tab, publish checks
 * and tier prices: every course with direct registration (ADR 0015) and applications with payment
 * (#2339). Free applications have no Ticket; external registrations sell elsewhere.
 * @param {string | null | undefined} registrationType
 * @returns {boolean}
 */
export const sellsTickets = (registrationType) =>
  !!registrationType?.startsWith('DIRECT') || registrationType === 'APPROVAL_WITH_INPUT_AND_PAYMENT';

/**
 * Whether a course needs a Ticket: with payment there is no other price and no other way in. Free
 * direct registration works without one.
 * @param {string | null | undefined} registrationType
 * @returns {boolean}
 */
export const requiresTicket = (registrationType) => !!registrationType?.endsWith('_AND_PAYMENT');

/**
 * What its Ticket has to do with publishing a course: the problems that block it, or null when the
 * course sells no Ticket. One left over from an earlier Registration Type does not matter, and free
 * direct registration without a Ticket registers as before. With payment a missing Ticket is a
 * problem.
 * @param {object} course
 * @param {string | null | undefined} course.registrationType
 * @param {string | null | undefined} course.programType `Program.type`
 * @param {import('./rows.js').TicketRow | null | undefined} course.ticket the stored Ticket
 * @returns {Problem[] | null}
 */
export function coursePublishProblems({ registrationType, programType, ticket }) {
  if (!sellsTickets(registrationType)) return null;
  if (!ticket && !requiresTicket(registrationType)) return null;
  return publishProblems(ticketFromRow(ticket), { isEvent: programType === 'EVENTS' });
}

/**
 * The answers a pick-one or pick-several question offers: trimmed, without blanks and repeats.
 * @param {Question} q
 * @returns {string[]}
 */
export const choicesOf = (q) => [...new Set(q.options.map((o) => o.trim()).filter((o) => o !== ''))];

/**
 * @param {Ticket} ticket
 * @param {string | null} tierId
 */
const selectableTier = (ticket, tierId) => ticket.tiers.find((t) => t.id === tierId && !t.hidden) ?? null;

/**
 * @param {string[]} onlyWith
 * @param {string | null} tierId
 * @param {string[]} addonIds
 */
const conditionMet = (onlyWith, tierId, addonIds) =>
  onlyWith.length === 0 || onlyWith.some((id) => id === tierId || addonIds.includes(id));

/**
 * The add-ons a person can choose: not hidden, condition met. Sold-out ones
 * are included (shown greyed out).
 * @param {Ticket} ticket
 * @param {Person} person
 * @returns {Option[]}
 */
export function visibleAddons(ticket, person) {
  const tierId = selectableTier(ticket, person.tierId)?.id ?? null;
  const offered = ticket.addons.filter((a) => !a.hidden);
  // Only chosen add-ons that are still offered can meet a condition. Their
  // own conditions need no check: conditions are one level (publishProblems).
  const chosen = offered.filter((a) => person.addonIds.includes(a.id)).map((a) => a.id);
  return offered.filter((a) => conditionMet(a.onlyWith, tierId, chosen));
}

/**
 * The questions a person is asked, given their tier and add-ons.
 * @param {Ticket} ticket
 * @param {Person} person
 * @returns {Question[]}
 */
export function visibleQuestions(ticket, person) {
  const { tierId, addonIds } = tidyChoice(ticket, person);
  return ticket.questions.filter((q) => conditionMet(q.onlyWith, tierId, addonIds));
}

/**
 * @param {Ticket} ticket
 * @param {Person} person
 */
function tidyChoice(ticket, person) {
  const tierId = selectableTier(ticket, person.tierId)?.id ?? null;
  const offered = new Set(visibleAddons(ticket, person).map((a) => a.id));
  const addonIds = [...new Set(person.addonIds)].filter((id) => offered.has(id));
  return { tierId, addonIds };
}

/**
 * The person's choice without what no longer applies: a hidden or unknown
 * tier, add-ons that are hidden, unknown, repeated or whose condition does
 * not hold, and answers to questions that are not asked. Returns a new Person.
 * @param {Ticket} ticket
 * @param {Person} person
 * @returns {Person}
 */
export function tidy(ticket, person) {
  const choice = tidyChoice(ticket, person);
  const asked = visibleQuestions(ticket, person).map((q) => q.id);
  const answers = Object.fromEntries(Object.entries(person.answers).filter(([id]) => asked.includes(id)));
  return { ...person, ...choice, answers };
}

/**
 * Places left of an option for `order.people[personIndex]`: capacity minus
 * paid purchases, open checkouts and the places earlier people in the same
 * Order chose. null = unlimited.
 * @param {Ticket} ticket
 * @param {Order} order
 * @param {string} optionId
 * @param {number} personIndex
 * @returns {number | null}
 */
export function placesLeftFor(ticket, order, optionId, personIndex) {
  const option = [...ticket.tiers, ...ticket.addons].find((o) => o.id === optionId);
  if (!option) throw new Error(`Ticket has no option ${optionId}`);
  if (option.capacity === null) return null;
  const chosenEarlier = order.people.slice(0, personIndex).filter((p) => {
    const { tierId, addonIds } = tidyChoice(ticket, p);
    return tierId === optionId || addonIds.includes(optionId);
  }).length;
  return Math.max(0, option.capacity - option.sold - option.inCheckout - chosenEarlier);
}

/**
 * An option that would be taken more often than its Option Capacity allows.
 * @typedef {object} ExceededCapacity
 * @property {string} optionId
 * @property {string} name
 * @property {number} exceededBy how many of the new people find no place left
 * @property {number} taken all who would then have it
 * @property {number} capacity
 */

/**
 * Which options run over their Option Capacity when all these people get what they chose: an
 * organizer accepting applicants is warned, not stopped. Hidden options count too, as the choice
 * was made while they were offered. Unlimited options never run over.
 * @param {Ticket} ticket
 * @param {ReadonlyArray<Pick<Person, 'tierId' | 'addonIds'>>} people
 * @returns {ExceededCapacity[]} tiers first, each in the Ticket's order
 */
export function capacityExceededBy(ticket, people) {
  return [...ticket.tiers, ...ticket.addons].flatMap(({ id, name, capacity, sold, inCheckout }) => {
    if (capacity === null) return [];
    const chosen = people.filter((p) => p.tierId === id || p.addonIds.includes(id)).length;
    const held = sold + inCheckout;
    const exceededBy = chosen - Math.max(0, capacity - held);
    return exceededBy > 0 ? [{ optionId: id, name, exceededBy, taken: held + chosen, capacity }] : [];
  });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @param {Question} q
 * @param {unknown} answer
 * @returns {'answerMissing' | 'invalidAnswer' | null}
 */
function answerProblem(q, answer) {
  const empty =
    answer === undefined ||
    answer === null ||
    (typeof answer === 'string' && isBlank(answer)) ||
    (Array.isArray(answer) && answer.length === 0) ||
    (q.type === 'checkbox' && answer === false);
  if (empty) return q.required ? 'answerMissing' : null;

  const choices = choicesOf(q);
  switch (q.type) {
    case 'short':
    case 'long':
      return typeof answer === 'string' ? null : 'invalidAnswer';
    case 'single':
      return typeof answer === 'string' && choices.includes(answer) ? null : 'invalidAnswer';
    case 'multi':
      return Array.isArray(answer) && answer.every((a) => choices.includes(a)) ? null : 'invalidAnswer';
    case 'checkbox':
      return answer === true ? null : 'invalidAnswer';
  }
}

/**
 * What keeps an Order from going to checkout, per person where it applies.
 * On a course with selection an Order holds only the buyer, and a taken option can still be
 * applied for: undecided applicants are the reserve (ADR 0015).
 * @param {Ticket} ticket
 * @param {Order} order
 * @param {{ selection: boolean }} course
 * @returns {Problem[]}
 */
export function orderProblems(ticket, order, { selection }) {
  /** @type {Problem[]} */
  const out = [];
  const { people } = order;
  /** @param {string} optionId @param {number} personIndex */
  const soldOut = (optionId, personIndex) => !selection && placesLeftFor(ticket, order, optionId, personIndex) === 0;

  if (people.length === 0) out.push({ code: 'noPeople' });
  if (people.length > ticket.maxPerOrder) out.push({ code: 'tooManyTickets' });
  if (selection && (!order.buyerAttends || people.length > 1)) out.push({ code: 'selectionOnlyBuyer' });

  /** @type {Set<string>} */
  const emails = new Set();
  people.forEach((person, personIndex) => {
    /** @param {Omit<Problem, 'personIndex'>} problem */
    const add = (problem) => out.push({ ...problem, personIndex });

    const tier = selectableTier(ticket, person.tierId);
    if (!tier) add({ code: 'tierMissing' });
    else if (soldOut(tier.id, personIndex)) add({ code: 'soldOut', optionId: tier.id });

    const offered = new Set(visibleAddons(ticket, person).map((a) => a.id));
    for (const id of new Set(person.addonIds)) {
      if (!offered.has(id)) add({ code: 'addonNotAvailable', optionId: id });
      else if (soldOut(id, personIndex)) add({ code: 'soldOut', optionId: id });
    }

    for (const q of visibleQuestions(ticket, person)) {
      const code = answerProblem(q, person.answers[q.id]);
      if (code) add({ code, questionId: q.id });
    }

    if (order.buyerAttends && personIndex === 0) return;
    if (isBlank(person.name)) add({ code: 'nameMissing' });
    const email = person.email.trim().toLowerCase();
    if (email === '') add({ code: 'emailMissing' });
    else if (!EMAIL.test(email)) add({ code: 'emailInvalid' });
    else if (emails.has(email)) add({ code: 'duplicateEmail' });
    emails.add(email);
  });

  return out;
}

/**
 * The bill: per person their tier and add-ons, gross, with the VAT rate of
 * each option. Only what the person can still choose is billed (see `tidy`).
 * @param {Ticket} ticket
 * @param {Order} order
 * @param {number | null} orgVatRate the organization's defaultVatRate; null = exempt
 * @returns {LineItem[]}
 */
export function lineItems(ticket, order, orgVatRate) {
  /** @param {Option} o */
  const vatRate = (o) => (o.vat === 'org' ? orgVatRate ?? 0 : Number(o.vat));
  /**
   * @param {Option} o
   * @param {'tier' | 'addon'} kind
   * @param {number} personIndex
   * @returns {LineItem}
   */
  const item = (o, kind, personIndex) => ({
    personIndex,
    optionId: o.id,
    kind,
    name: o.name,
    price: o.price,
    vatRate: vatRate(o),
  });

  return order.people.flatMap((person, personIndex) => {
    const { tierId, addonIds } = tidyChoice(ticket, person);
    const tier = selectableTier(ticket, tierId);
    const addons = ticket.addons.filter((a) => addonIds.includes(a.id));
    return [
      ...(tier ? [item(tier, 'tier', personIndex)] : []),
      ...addons.map((a) => item(a, 'addon', personIndex)),
    ];
  });
}

/**
 * An Order of one Ticket, for the buyer, of the given tier and add-ons, with their answers to the
 * Ticket Questions: all there is until Orders hold several people (#2337).
 * @param {string | null} tierId
 * @param {string[]} [addonIds]
 * @param {Record<string, unknown>} [answers] by question id
 * @returns {Order}
 */
export const buyerOnlyOrder = (tierId, addonIds = [], answers = {}) => ({
  buyerAttends: true,
  people: [{ tierId, addonIds, answers, name: '', email: '' }],
});

/**
 * What the whole Order costs, in cents, gross.
 * @param {Ticket} ticket
 * @param {Order} order
 * @returns {number}
 */
export const orderTotal = (ticket, order) => lineItems(ticket, order, 0).reduce((sum, i) => sum + i.price, 0);

export { ticketFromRow, withoutCheckouts, DEFAULT_MAX_PER_ORDER } from './rows.js';
export { asksForEarlyStart, isRevocable, rightOfWithdrawalOf } from './withdrawal.js';
