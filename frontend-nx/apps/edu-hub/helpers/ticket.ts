import { publishProblems, type Option, type Ticket, type Vat } from '@opencampus/ticket-rules';

/**
 * Glue between a course's Ticket as stored (tables `Ticket`, `TicketOption`) and the shared
 * Ticket rules module, plus the euro amounts organizers type and visitors read. The rules
 * themselves live in `@opencampus/ticket-rules`; nothing here decides what a Ticket may be.
 */

/** One `TicketOption` row as the GraphQL documents select it. */
export interface TicketOptionRow {
  id: number;
  kind: string;
  name: string;
  description: string;
  price: number;
  capacity: number | null;
  vat: string;
  hidden: boolean;
  freeConfirmed: boolean;
  /** jsonb: ids of options this one is limited to. */
  onlyWith: unknown;
  sortOrder: number;
}

export interface TicketRow {
  maxPerOrder: number;
  TicketOptions: TicketOptionRow[];
}

/**
 * Whether a course sells Tickets: every course with direct registration (ADR 0010). Paid courses
 * with selection follow with #2339; external registrations sell elsewhere.
 */
export const sellsTickets = (registrationType: string | null | undefined): boolean =>
  !!registrationType?.startsWith('DIRECT');

/** Most Tickets in one Order when the course sets nothing else (column default of `Ticket`). */
export const DEFAULT_MAX_PER_ORDER = 10;

const bySortOrder = (a: TicketOptionRow, b: TicketOptionRow) => a.sortOrder - b.sortOrder || a.id - b.id;

const toOption = (row: TicketOptionRow): Option => ({
  id: String(row.id),
  name: row.name,
  description: row.description,
  price: row.price,
  capacity: row.capacity,
  // Orders do not exist yet (#2334); until then nothing is sold or in checkout.
  sold: 0,
  inCheckout: 0,
  hidden: row.hidden,
  vat: row.vat as Vat,
  freeConfirmed: row.freeConfirmed,
  onlyWith: Array.isArray(row.onlyWith) ? row.onlyWith.map(String) : [],
});

/** The stored Ticket in the shape the rules module reads. A course without one has an empty Ticket. */
export const toRulesTicket = (ticket: TicketRow | null | undefined): Ticket => {
  const options = [...(ticket?.TicketOptions ?? [])].sort(bySortOrder);
  return {
    tiers: options.filter((o) => o.kind === 'TIER').map(toOption),
    addons: options.filter((o) => o.kind === 'ADDON').map(toOption),
    questions: [],
    maxPerOrder: ticket?.maxPerOrder ?? DEFAULT_MAX_PER_ORDER,
  };
};

/**
 * The courses whose Ticket still has problems, so they may not be published. A course without a
 * Ticket is not checked: it registers as before until the buying page replaces that (#2334).
 */
export const coursesWithTicketProblems = (tickets: ReadonlyArray<TicketRow & { courseId: number }>): number[] =>
  tickets.filter((ticket) => publishProblems(toRulesTicket(ticket)).length > 0).map((ticket) => ticket.courseId);

/**
 * Cents from what an organizer typed in a euro field: "12", "12,5", "12.50". Null when it is not
 * a plain non-negative amount with at most two decimals (no thousands separators, no symbol).
 */
export const parseEuroToCents = (text: string): number | null => {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
};

/** A price in cents as the euro field shows it: "12" for whole euros, else "12,50" (de) / "12.50". */
export const centsToEuroInput = (cents: number, locale: string): string => {
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  if (rest === 0) return String(euros);
  return `${euros}${locale === 'de' ? ',' : '.'}${String(rest).padStart(2, '0')}`;
};

export type TierPriceSummary<T> = { kind: 'list'; tiers: T[] } | { kind: 'from'; price: number };

/** Most tiers the course page lists one by one; with more it only says "from" the cheapest. */
export const MAX_LISTED_TIERS = 3;

/** What the public course page says about the price of the tiers buyers can choose. */
export const tierPriceSummary = <T extends { price: number }>(tiers: T[]): TierPriceSummary<T> | null => {
  if (tiers.length === 0) return null;
  if (tiers.length <= MAX_LISTED_TIERS) return { kind: 'list', tiers };
  return { kind: 'from', price: Math.min(...tiers.map((t) => t.price)) };
};

/** A price in cents for reading: "12,50 €" (de) / "€12.50" (en). */
export const formatCents = (cents: number, locale: string): string =>
  new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-US', { style: 'currency', currency: 'EUR' }).format(
    cents / 100
  );
