import { APPLICATION_WITH_PAYMENT } from './registrationTypes.js';

/** Whether people get into a course of this type by buying a Ticket, where it has one (as in buyTicket). */
export const sellsTickets = (registrationType) =>
  registrationType === APPLICATION_WITH_PAYMENT || String(registrationType ?? '').startsWith('DIRECT');

/**
 * The enrollment as createEnrollmentVariableReplacer takes it, with what its Ticket cost at
 * purchase instead of the course's base price and the Formbricks add-ons.
 *
 * @param {object} enrollment with `Course` and `priceAtPurchase` (cents)
 * @param {Array<{ priceAtPurchase: number, TicketOption?: { name: string } }>} addons the Ticket's own, of its current Order
 */
export const withTicketPrices = (enrollment, addons) => ({
  ...enrollment,
  Course: { ...enrollment.Course, basePrice: enrollment.priceAtPurchase ?? 0 },
  CourseEnrollmentAddons: addons.map((addon) => ({
    name: addon.TicketOption?.name,
    priceAtPurchase: addon.priceAtPurchase,
  })),
});

/** What a Ticket cost in all, in cents. */
export const ticketTotal = (enrollment, addons) =>
  [enrollment, ...addons].reduce((sum, item) => sum + (item.priceAtPurchase ?? 0), 0);
