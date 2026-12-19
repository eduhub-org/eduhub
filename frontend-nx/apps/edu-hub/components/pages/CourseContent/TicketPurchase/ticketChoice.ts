/**
 * The buyer's choice, kept in the tab while they log in (ADR 0010): Keycloak's redirect reloads
 * the page, and nothing is reserved before checkout, so the browser is the only place to keep it.
 */

const keyOf = (courseId: number) => `eduhub.ticketChoice.${courseId}`;

export interface TicketChoice {
  tierId: string | null;
}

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
    return parsed && (typeof parsed.tierId === 'string' || parsed.tierId === null) ? { tierId: parsed.tierId } : null;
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
