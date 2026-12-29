// @ts-check
/**
 * The right of withdrawal (Widerrufsrecht, §§ 312g, 355-357a BGB): which Tickets have it, when a
 * buyer must ask for an early start, and until when an Order can be revoked. The buying page,
 * buyTicket, the withdrawal page and revokeOrder all decide by these.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long EduHub takes a withdrawal: the 14 days, counted from the day after the contract to the
 * end of the last one, and 4 more. The period runs on to the next working day when it ends on a
 * weekend or public holiday (§ 193 BGB; at most the 4 days of Easter), so nobody is turned away too
 * early and no calendar of holidays is needed.
 */
const TAKEN_FOR_MS = (14 + 4 + 1) * DAY_MS;

/**
 * Whether consumers who buy this Ticket can withdraw. Without a choice by the organizers the right
 * applies; only a paid event has no answer (null), because the exemption for leisure events on a
 * fixed date (§ 312g Abs. 2 Nr. 9 BGB) fits a concert but not a workshop.
 * @param {import('./index.js').Ticket} ticket
 * @param {{ isEvent: boolean }} course
 * @returns {boolean | null}
 */
export const rightOfWithdrawalOf = (ticket, { isEvent }) => ticket.rightOfWithdrawal ?? (isEvent ? null : true);

/**
 * When a course starts and ends, by its Sessions.
 * @param {ReadonlyArray<{ startDateTime: string, endDateTime: string }>} sessions
 */
const spanOf = (sessions) => ({
  start: Math.min(...sessions.map((s) => Date.parse(s.startDateTime))),
  end: Math.max(...sessions.map((s) => Date.parse(s.endDateTime))),
});

/**
 * Whether the course may start while the buyer can still withdraw, so that they must ask for it and
 * confirm what it means for their right (§ 356 BGB). Unknown counts as yes: a course without a
 * Session, or an application, whose period only begins when it is accepted.
 * @param {{ selection: boolean, sessions: ReadonlyArray<{ startDateTime: string, endDateTime: string }>, now: Date }} course
 */
export const asksForEarlyStart = ({ selection, sessions, now }) =>
  selection || sessions.length === 0 || spanOf(sessions).start <= now.getTime() + TAKEN_FOR_MS;

/**
 * Whether the buyer can still withdraw from the contract of this Order. An application nobody has
 * accepted is no contract yet and is withdrawn as such.
 * @param {{ status: string, rightOfWithdrawal: boolean | null, contractFormedAt: string | null,
 *   earlyStartAcceptedAt: string | null, revokedAt: string | null }} order
 * @param {{ sessions: ReadonlyArray<{ startDateTime: string, endDateTime: string }>, now: Date }} course
 */
export function isRevocable(order, { sessions, now }) {
  if (order.status !== 'COMPLETED' || !order.rightOfWithdrawal || !order.contractFormedAt || order.revokedAt) return false;
  if (now.getTime() > Date.parse(order.contractFormedAt) + TAKEN_FOR_MS) return false;
  const provided = sessions.length > 0 && spanOf(sessions).end < now.getTime();
  return !(provided && order.earlyStartAcceptedAt);
}
