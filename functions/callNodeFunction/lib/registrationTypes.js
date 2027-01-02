/** Courses with application and payment: people get in only by buying a Ticket (ADR 0015). */
export const APPLICATION_WITH_PAYMENT = 'APPROVAL_WITH_INPUT_AND_PAYMENT';

/** With payment a Ticket is the only price and the only way in (#2358). */
export const requiresTicket = (registrationType) => !!registrationType?.endsWith('_AND_PAYMENT');
