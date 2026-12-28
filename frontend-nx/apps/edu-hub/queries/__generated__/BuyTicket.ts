/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: BuyTicket
// ====================================================

export interface BuyTicket_buyTicket {
  __typename: "BuyTicketResult";
  success: boolean;
  checkoutUrl: string | null;
  orderId: number | null;
  messageKey: string | null;
  personIndex: number | null;
}

export interface BuyTicket {
  /**
   * Buys the Tickets of one Order of a course (ADR 0015) and opens its Stripe checkout
   */
  buyTicket: BuyTicket_buyTicket;
}

export interface BuyTicketVariables {
  courseId: number;
  tierId?: number | null;
  addonIds?: number[] | null;
  acceptTerms: boolean;
  acceptEarlyStart?: boolean | null;
  returnUrl?: string | null;
  answers?: any | null;
  order?: any | null;
  locale?: string | null;
}
