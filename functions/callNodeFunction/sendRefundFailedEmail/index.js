import { gql } from 'graphql-request';

import { createRefundVariableReplacer } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { collectOrganizerRecipients } from '../sendCancellationRequestEmail/index.js';
import { createHasuraClient } from '../lib/hasura.js';
import { personName } from '../lib/ticketRefunds.js';
import * as config from '../lib/config.js';

/**
 * Event trigger refund_failed_email on Refund (UPDATE of status), issue #2338.
 *
 * Stripe accepted a refund and later reported it failed (refund.updated, e.g. a closed card): the
 * money did not go back, and nobody would know but the error log. The course's organizers - its
 * instructors and the org admins whose grant covers its program type, as for cancellation
 * requests - get REFUND_FAILED_ORGANIZER with the buyer, the Ticket's holder, the amount and
 * Stripe's reason.
 *
 * Any refund that reached Stripe and failed counts (it has a stripeRefundId): usually PENDING or
 * SUCCEEDED -> FAILED, but also REQUESTED -> FAILED when refund.updated beats the action's own
 * write. A refund that never reached Stripe is reported in the cancel dialog that asked for it.
 */

const GET_REFUND_DETAILS = gql`
  query GetFailedRefundDetails($refundId: Int!) {
    Refund_by_pk(id: $refundId) {
      id
      amount
      currency
      failureMessage
      CourseEnrollment {
        User {
          firstName
          lastName
        }
      }
      Order {
        User {
          id
          firstName
          lastName
          email
        }
        Course {
          id
          title
          CourseInstructors {
            User {
              id
              firstName
              lastName
              email
            }
          }
          Program {
            type
            Organization {
              OrganizationAdmins {
                canManageCourses
                canManageEvents
                canManageDegrees
                canManageSettings
                User {
                  id
                  firstName
                  lastName
                  email
                }
              }
            }
          }
        }
      }
    }
  }
`;

/** Gross cents as German money, e.g. 4900 EUR -> "49,00 €". */
export const formatRefundAmount = (cents, currency = 'EUR') =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: currency || 'EUR' }).format(cents / 100);

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function } }} [deps]
 */
export default async function sendRefundFailedEmail(req, logger, { client: providedClient } = {}) {
  const { op, data } = req.body?.event ?? {};
  const failedLater =
    op === 'UPDATE' && data?.new?.status === 'FAILED' && data?.old?.status !== 'FAILED' && !!data?.new?.stripeRefundId;
  if (!failedLater) {
    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Not a refund that failed after Stripe accepted it' };
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const { Refund_by_pk: refund } = await client.request(GET_REFUND_DETAILS, { refundId: data.new.id });
    const course = refund?.Order?.Course;
    if (!course) return { success: false, messageKey: 'REFUND_NOT_FOUND', error: `Refund ${data.new.id} not found` };

    const buyer = refund.Order.User;
    const details = {
      buyerName: personName(buyer),
      buyerEmail: buyer?.email ?? '',
      // A released Order's refund pays back the whole checkout, nobody's Ticket in particular.
      participantName: refund.CourseEnrollment ? personName(refund.CourseEnrollment.User) : personName(buyer),
      amount: formatRefundAmount(refund.amount, refund.currency),
      failureReason: refund.failureMessage || '-',
      manageLink: `${config.frontendUrl()}/manage/course/${course.id}`,
    };

    let queued = 0;
    for (const organizer of collectOrganizerRecipients(course, null)) {
      const result = await queueEmail({
        templateType: 'REFUND_FAILED_ORGANIZER',
        variableReplacer: createRefundVariableReplacer(organizer, course, details),
        recipientEmail: organizer.email,
        courseId: course.id,
        // One event, several organizers: the template's own copies go out once.
        includeTemplateCopies: queued === 0,
        client,
        logger,
      });
      if (result.success) queued += 1;
      else logger.error('Could not queue the failed refund mail', { refundId: refund.id, recipientUserId: organizer.id, error: result.error });
    }
    if (queued === 0) logger.error('A Ticket refund failed and no organizer could be mailed', { refundId: refund.id, courseId: course.id });
    return { success: true, messageKey: 'EMAIL_QUEUED_SUCCESS', queued };
  } catch (error) {
    logger.error(`Could not mail the organizers about a failed refund: ${error.message}`, { refundId: data.new.id });
    return { success: false, messageKey: 'EMAIL_PROCESSING_FAILED', error: error.message };
  }
}
