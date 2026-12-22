import { gql } from 'graphql-request';

import { createEnrollmentVariableReplacer, formatGermanLongDate } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { createHasuraClient } from '../lib/hasura.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';

/**
 * Event trigger application_received_email on Order (UPDATE of status), issue #2362.
 *
 * On a course with application and payment, someone has applied once their Order is COMPLETED: paid
 * by card, a direct debit confirmed (its money comes days later), or a free tier. Nothing on the
 * enrollment changes then, so the mail hangs on the Order; sendEnrollmentEmail stays silent.
 *
 * The amounts are the ones stored with the Ticket at purchase, not the course's base price and not
 * the invoice, which the webhook writes only after it has completed the Order. A Ticket that
 * costs nothing in all gets APPLICATION_RECEIVED, which speaks of no payment.
 *
 * An applicant decided about, or whose debit bounced, before this event arrives gets that mail only.
 *
 * Every mail carries its Order in MailLog.metadata, so an event delivered again mails nobody twice;
 * for two deliveries at the same moment the unique index MailLog_application_received_order_unique
 * decides. That makes it safe to have Hasura try a failed one again (`retryable`).
 */

const GET_APPLICATION_ORDER = gql`
  query GetApplicationOrder($orderId: Int!) {
    Order_by_pk(id: $orderId) {
      id
      created_at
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
      CourseEnrollments(where: { status: { _eq: APPLIED }, isTest: { _eq: false } }) {
        id
        priceAtPurchase
        User {
          id
          firstName
          lastName
          email
          status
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

const APPLICATION_RECEIVED_MAILS_SENT = gql`
  query ApplicationReceivedMailsSent($metadata: jsonb!) {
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
export default async function sendApplicationReceivedEmail(req, logger, { client: providedClient } = {}) {
  const { op, data } = req.body?.event ?? {};
  const completedNow = op === 'UPDATE' && data?.new?.status === 'COMPLETED' && data?.old?.status !== 'COMPLETED';
  if (!completedNow) return noAction('Not an Order that was just completed');

  const orderId = data.new.id;
  try {
    const client = providedClient ?? createHasuraClient();
    const { Order_by_pk: order } = await client.request(GET_APPLICATION_ORDER, { orderId });
    if (!order) return { success: false, messageKey: 'ORDER_NOT_FOUND', error: `Order ${orderId} not found` };
    if (order.Course?.registrationType !== APPLICATION_WITH_PAYMENT) return noAction('Not an application with payment');
    // An application is for one person, the buyer.
    const [enrollment] = order.CourseEnrollments;
    if (!enrollment?.User?.email || enrollment.User.status === 'DELETED') return noAction('No undecided applicant to mail');

    const metadata = { type: 'APPLICATION_RECEIVED', orderId };
    const { MailLog: sent } = await client.request(APPLICATION_RECEIVED_MAILS_SENT, { metadata });
    if (sent.length > 0) return noAction('Already mailed for this Order');

    const addons = order.TicketAddons.filter((addon) => addon.courseEnrollmentId === enrollment.id);
    const total = [enrollment, ...addons].reduce((sum, item) => sum + (item.priceAtPurchase ?? 0), 0);

    const result = await queueEmail({
      templateType: total > 0 ? 'APPLICATION_RECEIVED_PAID' : 'APPLICATION_RECEIVED',
      variableReplacer: createEnrollmentVariableReplacer(
        {
          ...enrollment,
          // Applied with this Order; the enrollment may be from an earlier try.
          created_at: order.created_at,
          // The template's price variables, with what this Ticket cost.
          Course: { ...order.Course, basePrice: enrollment.priceAtPurchase ?? 0 },
          CourseEnrollmentAddons: addons.map((addon) => ({
            name: addon.TicketOption?.name,
            priceAtPurchase: addon.priceAtPurchase,
          })),
        },
        formatGermanLongDate
      ),
      recipientEmail: enrollment.User.email,
      recipientUser: enrollment.User,
      courseId: order.Course.id,
      metadata,
      client,
      logger,
    });
    return result.success ? result : { ...result, retryable: true };
  } catch (error) {
    logger.error(`Could not mail an applicant that the application was received: ${error.message}`, { orderId });
    return { success: false, messageKey: 'EMAIL_PROCESSING_FAILED', error: error.message, retryable: true };
  }
}
