import { CourseRegistrationType_enum } from '../__generated__/globalTypes';
import { ProgramType } from '../types/enums';
import { publishProblems, ticketFromRow, type Problem, type Ticket } from '@opencampus/ticket-rules';

/**
 * Glue between a course's Ticket as stored (tables `Ticket`, `TicketOption`, `TicketQuestion`) and the shared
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
  /** Computed fields; documents that do not select them count as nothing sold. */
  soldCount?: number | null;
  inCheckoutCount?: number | null;
}

/** One `TicketQuestion` row as the GraphQL documents select it. */
export interface TicketQuestionRow {
  id: number;
  label: string;
  /** TicketQuestionType: SHORT, LONG, SINGLE, MULTI or CHECKBOX. */
  type: string;
  /** jsonb: the answers to pick from (SINGLE, MULTI). */
  choices: unknown;
  required: boolean;
  /** jsonb: ids of options this question is limited to. */
  onlyWith: unknown;
  sortOrder: number;
}

export interface TicketRow {
  maxPerOrder: number;
  /** Whether consumers can withdraw from the contract (#2358); null = not chosen. */
  rightOfWithdrawal?: boolean | null;
  TicketOptions: TicketOptionRow[];
  /** Documents that do not select them read a Ticket without questions. */
  TicketQuestions?: TicketQuestionRow[];
}

/**
 * Whether people apply by buying a Ticket and are chosen afterwards (#2361): everyone for
 * themselves, also when the places are taken, as only accepted people hold one.
 */
export const isApplicationWithPayment = (registrationType: string | null | undefined): boolean =>
  registrationType === CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT;

/**
 * Whether a course sells Tickets, and so has a Ticket tab, publish checks and tier prices: every
 * course with direct registration (ADR 0015) and applications with payment (#2339). Free
 * applications have no Ticket; external registrations sell elsewhere.
 */
export const sellsTickets = (registrationType: string | null | undefined): boolean =>
  !!registrationType?.startsWith('DIRECT') || isApplicationWithPayment(registrationType);

/**
 * Whether a course needs a Ticket: with payment there is no other price and no other way in. Free
 * direct registration works without one.
 */
export const requiresTicket = (registrationType: string | null | undefined): boolean =>
  !!registrationType?.endsWith('_AND_PAYMENT');

/** Events choose themselves whether their Tickets can be withdrawn from (`rightOfWithdrawalOf`). */
export const isEventProgram = (programType: string | null | undefined): boolean => programType === ProgramType.EVENTS;

/**
 * Whether people join this course by buying its Ticket: it sells Tickets and has a tier to choose.
 * The server decides by `course_sells_tickets`, where a hidden tier counts too.
 */
export const joinsByTicket = (course: {
  registrationType: string | null;
  externalRegistrationLink: string | null;
  Ticket: { TicketOptions: ReadonlyArray<unknown> } | null;
}): boolean =>
  sellsTickets(course.registrationType) &&
  !course.externalRegistrationLink &&
  (course.Ticket?.TicketOptions.length ?? 0) > 0;

/**
 * Whether one order may hold Tickets for other people: only on courses without selection, as
 * everyone applies for themselves (ADR 0015).
 */
export const canOrderForOthers = (registrationType: string | null | undefined): boolean =>
  !!registrationType?.startsWith('DIRECT');

export { DEFAULT_MAX_PER_ORDER } from '@opencampus/ticket-rules';

/**
 * The stored Ticket in the shape the rules module reads, with the sold and in-checkout counts when
 * the row selects them. A course without one has an empty Ticket.
 */
export const toRulesTicket = (ticket: TicketRow | null | undefined): Ticket => ticketFromRow(ticket);

/**
 * The courses whose Ticket still has problems, so they may not be published. Only courses that
 * sell Tickets are checked; one left over from an earlier registration type does not matter.
 * Free direct registration without a Ticket is not checked either: it registers as before. With
 * payment a missing Ticket is a problem (`requiresTicket`).
 */
export const coursesWithTicketProblems = (
  courses: ReadonlyArray<{ id: number; registrationType: string | null; Program: { type: string | null } | null }>,
  tickets: ReadonlyArray<TicketRow & { courseId: number | null }>
): number[] =>
  courses
    .filter(({ id, registrationType, Program: program }) => {
      if (!sellsTickets(registrationType)) return false;
      const ticket = tickets.find(({ courseId }) => courseId === id);
      if (!ticket && !requiresTicket(registrationType)) return false;
      return publishProblems(toRulesTicket(ticket), { isEvent: isEventProgram(program?.type) }).length > 0;
    })
    .map(({ id }) => id);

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

/** The translation key of a problem the rules module reports: "noTier" is `no_tier`. */
export const problemKey = (code: Problem['code']): string => code.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** The full buying page's address, where a visitor comes back to after logging in, in their language. */
export const ticketPagePath = (courseId: number, returnUrl?: string | null, locale?: string) =>
  `${locale === 'en' ? '/en' : ''}/course/${courseId}/ticket${returnUrl ? `?return=${encodeURIComponent(returnUrl)}` : ''}`;
