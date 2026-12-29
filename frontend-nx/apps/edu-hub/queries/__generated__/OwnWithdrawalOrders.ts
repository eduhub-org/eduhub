/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { OrderStatus_enum } from "./../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: OwnWithdrawalOrders
// ====================================================

export interface OwnWithdrawalOrders_Order_Course_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
  /**
   * The day and time of the end of the session
   */
  endDateTime: any;
}

export interface OwnWithdrawalOrders_Order_Course_Program_Sessions {
  __typename: "Session";
  id: number;
  /**
   * The day and time of the start of the session
   */
  startDateTime: any;
  /**
   * The day and time of the end of the session
   */
  endDateTime: any;
}

export interface OwnWithdrawalOrders_Order_Course_Program {
  __typename: "Program";
  id: number;
  /**
   * An array relationship
   */
  Sessions: OwnWithdrawalOrders_Order_Course_Program_Sessions[];
}

export interface OwnWithdrawalOrders_Order_Course {
  __typename: "Course";
  id: number;
  /**
   * The title of the course (only editable by an admin user)
   */
  title: string;
  /**
   * An array relationship
   */
  Sessions: OwnWithdrawalOrders_Order_Course_Sessions[];
  /**
   * An object relationship
   */
  Program: OwnWithdrawalOrders_Order_Course_Program;
}

export interface OwnWithdrawalOrders_Order {
  __typename: "Order";
  id: number;
  courseId: number;
  status: OrderStatus_enum;
  created_at: any;
  /**
   * Whether the buyer was told that they can withdraw within 14 days. False for a free Order. NULL on Orders from before this was recorded.
   */
  rightOfWithdrawal: boolean | null;
  /**
   * When the withdrawal period began: the Order was completed, or, on a course with application and payment, the applicant was accepted (AGB § 3).
   */
  contractFormedAt: any | null;
  /**
   * When the buyer asked for the course to start within the withdrawal period and confirmed that the right ends once it is fully provided (§ 356 BGB). NULL when they were not asked.
   */
  earlyStartAcceptedAt: any | null;
  /**
   * When the buyer withdrew from the contract. Written once by the revokeOrder action; the order_revoked event trigger mails the receipt, cancels the Tickets and refunds them.
   */
  revokedAt: any | null;
  /**
   * An object relationship
   */
  Course: OwnWithdrawalOrders_Order_Course;
}

export interface OwnWithdrawalOrders {
  /**
   * fetch data from the table: "Order"
   */
  Order: OwnWithdrawalOrders_Order[];
}

export interface OwnWithdrawalOrdersVariables {
  userId: any;
}
