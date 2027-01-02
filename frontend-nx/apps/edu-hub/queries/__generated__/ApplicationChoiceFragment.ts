/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL fragment: ApplicationChoiceFragment
// ====================================================

export interface ApplicationChoiceFragment_TicketAddons {
  __typename: "CourseEnrollmentTicketAddon";
  id: number;
  orderId: number;
  ticketOptionId: number;
}

export interface ApplicationChoiceFragment_User {
  __typename: "User";
  id: any;
  /**
   * The user's first name
   */
  firstName: string;
  /**
   * The user's last name
   */
  lastName: string;
}

export interface ApplicationChoiceFragment {
  __typename: "CourseEnrollment";
  id: number;
  /**
   * The Order this Ticket was last bought through (ADR 0015).
   */
  orderId: number | null;
  /**
   * The Ticket Tier chosen.
   */
  ticketOptionId: number | null;
  /**
   * An array relationship
   */
  TicketAddons: ApplicationChoiceFragment_TicketAddons[];
  /**
   * An object relationship
   */
  User: ApplicationChoiceFragment_User;
}
