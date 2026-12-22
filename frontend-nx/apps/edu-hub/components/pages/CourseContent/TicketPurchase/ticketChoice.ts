/**
 * The buyer's choice, kept in the tab while they log in (ADR 0010): Keycloak's redirect reloads
 * the page, and nothing is reserved before checkout, so the browser is the only place to keep it.
 */

import type { Order } from '@opencampus/ticket-rules';

const keyOf = (courseId: number) => `eduhub.ticketChoice.${courseId}`;

export interface TicketChoice {
  tierId: string | null;
  addonIds: string[];
  /** Answers to the Ticket Questions so far, by question id. */
  answers?: Record<string, unknown>;
  /** The whole Order with everyone in it (#2337); the server checks it again. */
  order?: Order;
}

const isAnswers = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOrder = (value: unknown): value is Order =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as Order).buyerAttends === 'boolean' &&
  Array.isArray((value as Order).people) &&
  (value as Order).people.every((p) => p && typeof p === 'object' && typeof p.name === 'string' && typeof p.email === 'string');

export const saveTicketChoice = (courseId: number, choice: TicketChoice): void => {
  try {
    window.sessionStorage.setItem(keyOf(courseId), JSON.stringify(choice));
  } catch {
    // Storage disabled: the buyer chooses again after logging in.
  }
};

export const loadTicketChoice = (courseId: number): TicketChoice | null => {
  try {
    const raw = window.sessionStorage.getItem(keyOf(courseId));
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || !(typeof parsed.tierId === 'string' || parsed.tierId === null)) return null;
    // Saved before add-ons existed, or tampered with: no add-ons.
    const addonIds = Array.isArray(parsed.addonIds) ? parsed.addonIds.filter((id: unknown) => typeof id === 'string') : [];
    const answers = isAnswers(parsed.answers) ? parsed.answers : {};
    return isOrder(parsed.order)
      ? { tierId: parsed.tierId, addonIds, answers, order: parsed.order }
      : { tierId: parsed.tierId, addonIds, answers };
  } catch {
    return null;
  }
};

export const clearTicketChoice = (courseId: number): void => {
  try {
    window.sessionStorage.removeItem(keyOf(courseId));
  } catch {
    // Nothing to clear.
  }
};
