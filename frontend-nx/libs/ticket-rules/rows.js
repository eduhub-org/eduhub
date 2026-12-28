// @ts-check
/**
 * A course's Ticket as stored (tables `Ticket`, `TicketOption`, `TicketQuestion`, as the GraphQL
 * documents select them) in the shape the rules read. Lives here so the buying page and buyTicket read a Ticket the
 * same way.
 */

/** Most Tickets in one Order when the course sets nothing else (column default of `Ticket`). */
export const DEFAULT_MAX_PER_ORDER = 10;

/**
 * One `TicketOption` row. The counts are the computed fields `soldCount` and `inCheckoutCount`;
 * documents that do not select them count as nothing sold.
 * @typedef {object} TicketOptionRow
 * @property {number | string} id
 * @property {string} kind 'TIER' or 'ADDON'
 * @property {string} name
 * @property {string} description
 * @property {number} price
 * @property {number | null} capacity
 * @property {string} vat
 * @property {boolean} hidden
 * @property {boolean} [freeConfirmed]
 * @property {unknown} onlyWith jsonb: option ids
 * @property {number} sortOrder
 * @property {number | null} [soldCount]
 * @property {number | null} [inCheckoutCount]
 */

/**
 * One `TicketQuestion` row.
 * @typedef {object} TicketQuestionRow
 * @property {number | string} id
 * @property {string} label
 * @property {string} type 'SHORT', 'LONG', 'SINGLE', 'MULTI' or 'CHECKBOX'
 * @property {unknown} choices jsonb: the answers to pick from
 * @property {boolean} required
 * @property {unknown} onlyWith jsonb: option ids
 * @property {number} sortOrder
 */

/**
 * @typedef {object} TicketRow
 * @property {number} maxPerOrder
 * @property {boolean | null} [rightOfWithdrawal]
 * @property {TicketOptionRow[]} TicketOptions
 * @property {TicketQuestionRow[]} [TicketQuestions] documents that do not select them read none
 */

/**
 * @param {{ id: number | string, sortOrder: number }} a
 * @param {{ id: number | string, sortOrder: number }} b
 */
const bySortOrder = (a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id);

/**
 * @param {TicketOptionRow} row
 * @returns {import('./index.js').Option}
 */
const toOption = (row) => ({
  id: String(row.id),
  name: row.name,
  description: row.description,
  price: row.price,
  capacity: row.capacity,
  sold: row.soldCount ?? 0,
  inCheckout: row.inCheckoutCount ?? 0,
  hidden: row.hidden,
  vat: /** @type {import('./index.js').Vat} */ (row.vat),
  freeConfirmed: row.freeConfirmed ?? false,
  onlyWith: idList(row.onlyWith),
});

/** @param {unknown} ids */
const idList = (ids) => (Array.isArray(ids) ? ids.map(String) : []);

/**
 * @param {TicketQuestionRow} row
 * @returns {import('./index.js').Question}
 */
const toQuestion = (row) => ({
  id: String(row.id),
  label: row.label,
  type: /** @type {import('./index.js').QuestionType} */ (row.type.toLowerCase()),
  options: Array.isArray(row.choices) ? row.choices.filter((c) => typeof c === 'string') : [],
  required: row.required,
  onlyWith: idList(row.onlyWith),
});

/**
 * The stored Ticket for the rules. A course without one has an empty Ticket.
 * @param {TicketRow | null | undefined} ticket
 * @returns {import('./index.js').Ticket}
 */
export function ticketFromRow(ticket) {
  const options = [...(ticket?.TicketOptions ?? [])].sort(bySortOrder);
  return {
    tiers: options.filter((o) => o.kind === 'TIER').map(toOption),
    addons: options.filter((o) => o.kind === 'ADDON').map(toOption),
    questions: [...(ticket?.TicketQuestions ?? [])].sort(bySortOrder).map(toQuestion),
    maxPerOrder: ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER,
    rightOfWithdrawal: ticket?.rightOfWithdrawal ?? null,
  };
}

/**
 * The Ticket without the places some open checkouts hold: a buyer who tries again gives up their
 * own earlier checkouts, so those must not count as taken by others.
 * @param {import('./index.js').Ticket} ticket
 * @param {ReadonlyArray<number | string>} heldOptionIds one entry per place (`Order.heldOptionIds`)
 * @returns {import('./index.js').Ticket}
 */
export function withoutCheckouts(ticket, heldOptionIds) {
  if (heldOptionIds.length === 0) return ticket;
  const held = heldOptionIds.map(String);
  /** @param {import('./index.js').Option} option */
  const release = (option) => ({
    ...option,
    inCheckout: Math.max(0, option.inCheckout - held.filter((id) => id === option.id).length),
  });
  return { ...ticket, tiers: ticket.tiers.map(release), addons: ticket.addons.map(release) };
}
