/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { TicketOptionKind_enum, TicketQuestionType_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: ProgramTicketTemplate
// ====================================================

export interface ProgramTicketTemplate_Ticket_TicketOptions {
  __typename: "TicketOption";
  id: number;
  kind: TicketOptionKind_enum;
  name: string;
  description: string;
  price: number;
  capacity: number | null;
  vat: string;
  hidden: boolean;
  freeConfirmed: boolean;
  onlyWith: any;
  sortOrder: number;
  /**
   * Tickets of this option in completed Orders that still hold their place (not of undecided applications)
   */
  soldCount: number | null;
  /**
   * Tickets of this option in Orders whose checkout is still open (none for applications)
   */
  inCheckoutCount: number | null;
}

export interface ProgramTicketTemplate_Ticket_TicketQuestions {
  __typename: "TicketQuestion";
  id: number;
  label: string;
  type: TicketQuestionType_enum;
  choices: any;
  required: boolean;
  onlyWith: any;
  sortOrder: number;
}

export interface ProgramTicketTemplate_Ticket {
  __typename: "Ticket";
  id: number;
  maxPerOrder: number;
  /**
   * Whether consumers who buy this Ticket can withdraw within 14 days. NULL = not chosen: the right applies to courses and degrees, and a paid event cannot be published or sold before it is chosen.
   */
  rightOfWithdrawal: boolean | null;
  /**
   * An array relationship
   */
  TicketOptions: ProgramTicketTemplate_Ticket_TicketOptions[];
  /**
   * An array relationship
   */
  TicketQuestions: ProgramTicketTemplate_Ticket_TicketQuestions[];
}

export interface ProgramTicketTemplate {
  /**
   * fetch data from the table: "Ticket"
   */
  Ticket: ProgramTicketTemplate_Ticket[];
}

export interface ProgramTicketTemplateVariables {
  programId: number;
}
