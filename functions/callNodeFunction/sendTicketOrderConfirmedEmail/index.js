import { gql } from 'graphql-request';

import { createTicketOrderVariableReplacer, formatGermanLongDate } from '../lib/emailTemplateVariables.js';
import { createHasuraClient } from '../lib/hasura.js';
import { queueEmail } from '../lib/queueEmail.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';
import { sellsTickets, ticketTotal } from '../lib/ticketMail.js';

/**
 * Event trigger ticket_order_confirmed_email on Order (UPDATE of status), issue #2358.
 *
 * Whoever buys a Ticket for themself is mailed about their enrollment (sendEnrollmentEmail), and that
 * mail carries the terms (AGB) when it cost something. Two buyers would get no terms, although § 3
 * promises them: one who only buys for others has no enrollment, and one whose own Ticket is free
 * while the others cost something gets the mail about a free registration. They get
 * TICKET_ORDER_CONFIRMED with everything the Order holds.
 *
 * Every mail carries its Order in MailLog.metadata, so an event delivered again mails nobody twice;
 * for two deliveries at the same moment the unique index MailLog_ticket_order_confirmed_unique
 * decides. That makes it safe to have Hasura try a failed one again (`retryable`).
 */

const GET_CONFIRMED_TICKET_ORDER = gql`
  query GetConfirmedTicketOrder($orderId: Int!) {
    Order_by_pk(id: $orderId) {
      id
      status
      userId
      created_at
      rightOfWithdrawal
      earlyStartAcceptedAt
      User {
        id
        firstName
        lastName
        email
        status
      }
      Course {
        id
        title
        registrationType
        startTime
        endTime
        Sessions(order_by: [{ startDateTime: asc }, { id: asc }]) {
          id
          title
          startDateTime
          endDateTime
          SessionAddresses(order_by: { id: asc }) {
            address
            CourseLocation {
              locationOption
            }
            LocationAddress {
              shortLabel
              address
            }
          }
        }
      }
      CourseEnrollments(order_by: { id: asc }) {
        id
        userId
        priceAtPurchase
        TicketOption {
          name
        }
        User {
          firstName
          lastName
        }
      }
      TicketAddons(order_by: { id: asc }) {
        courseEnrollmentId
        priceAtPurchase
        TicketOption {
          name
        }
      }
    }
  }
`;

const TICKET_ORDER_CONFIRMED_MAILS_SENT = gql`
  query TicketOrderConfirmedMailsSent($metadata: jsonb!) {
    MailLog(where: { metadata: { _contains: $metadata } }, limit: 1) {
      id
    }
  }
`;

const noAction = (message) => ({ success: true, messageKey: 'NO_ACTION_NEEDED', message });

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function } }} [deps]
 */
export default async function sendTicketOrderConfirmedEmail(req, logger, { client: providedClient } = {}) {
  const { op, data } = req.body?.event ?? {};
  const completedNow = op === 'UPDATE' && data?.new?.status === 'COMPLETED' && data?.old?.status !== 'COMPLETED';
  if (!completedNow) return noAction('Not an Order that was just completed');

  const orderId = data.new.id;
  try {
    const client = providedClient ?? createHasuraClient();
    const { Order_by_pk: order } = await client.request(GET_CONFIRMED_TICKET_ORDER, { orderId });
    if (!order) return { success: false, messageKey: 'ORDER_NOT_FOUND', error: `Order ${orderId} not found` };
    const registrationType = order.Course?.registrationType;
    if (registrationType === APPLICATION_WITH_PAYMENT || !sellsTickets(registrationType)) {
      return noAction('Not a course with direct registration');
    }
    // A direct debit that bounced meanwhile.
    if (order.status !== 'COMPLETED') return noAction('The Order is no longer completed');
    if (!order.User?.email || order.User.status === 'DELETED') return noAction('No buyer to mail');

    const tickets = order.CourseEnrollments.map((enrollment) => {
      const addons = order.TicketAddons.filter((addon) => addon.courseEnrollmentId === enrollment.id);
      return {
        own: enrollment.userId === order.userId,
        name: [enrollment.User?.firstName, enrollment.User?.lastName].filter(Boolean).join(' '),
        options: [enrollment, ...addons].map((item) => item.TicketOption?.name).filter(Boolean),
        price: ticketTotal(enrollment, addons),
      };
    });
    if (tickets.length === 0) return noAction('The Order holds no Ticket');
    const total = tickets.reduce((sum, ticket) => sum + ticket.price, 0);
    const own = tickets.find((ticket) => ticket.own);
    if (own && (own.price > 0 || total === 0)) return noAction('The mail about their own Ticket says it all');

    const metadata = { type: 'TICKET_ORDER_CONFIRMED', orderId };
    const { MailLog: sent } = await client.request(TICKET_ORDER_CONFIRMED_MAILS_SENT, { metadata });
    if (sent.length > 0) return noAction('Already mailed for this Order');

    const result = await queueEmail({
      templateType: 'TICKET_ORDER_CONFIRMED',
      variableReplacer: createTicketOrderVariableReplacer(
        order.User,
        order.Course,
        { createdAt: order.created_at, tickets, total },
        order,
        formatGermanLongDate
      ),
      recipientEmail: order.User.email,
      recipientUser: order.User,
      courseId: order.Course.id,
      metadata,
      client,
      logger,
    });
    return result.success ? result : { ...result, retryable: true };
  } catch (error) {
    logger.error(`Could not mail a buyer that their Ticket order is confirmed: ${error.message}`, { orderId });
    return { success: false, messageKey: 'EMAIL_PROCESSING_FAILED', error: error.message, retryable: true };
  }
}
