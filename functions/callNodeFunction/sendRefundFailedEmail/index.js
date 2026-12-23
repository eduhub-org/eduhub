import { gql } from 'graphql-request';

import { applyConditionalBlocks } from '../lib/conditionalBlocks.js';
import { createRefundVariableReplacer } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { collectOrganizerRecipients } from '../sendCancellationRequestEmail/index.js';
import { createHasuraClient } from '../lib/hasura.js';
import { formatRefundAmount, personName } from '../lib/ticketRefunds.js';
import * as config from '../lib/config.js';

/**
 * Event trigger refund_failed_email on Refund (INSERT, UPDATE of status), issues #2338 and #2368.
 *
 * A refund became FAILED: Stripe refused it at once, or accepted it and reported later that it did
 * not get through (refund.updated, e.g. a closed card). Either way the money did not go back. The
 * course's organizers - its instructors and the org admins whose grant covers its program type, as
 * for cancellation requests - get REFUND_FAILED_ORGANIZER with the buyer, the Ticket's holder, the
 * amount and Stripe's reason, also when one of them is at the screen: the others are not.
 *
 * Each failure is one event, so a new attempt that fails is mailed again.
 */

const GET_REFUND_DETAILS = gql`
  query GetFailedRefundDetails($refundId: Int!) {
    Refund_by_pk(id: $refundId) {
      id
      amount
      currency
      failureMessage
      stripeCreditNoteId
      CourseEnrollment {
        id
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

/**
 * What the organizers can do, as blocks of the template. The refund is tried again on the person's
 * row in EduHub, except where that is not possible: a released Order's refund is on nobody's row,
 * and a refund with a credit note counts as settled (see UPSERT_REFUND in lib/ticketRefunds.js).
 */
const adviceFlags = (refund) => {
  const canRetry = !!refund.CourseEnrollment && !refund.stripeCreditNoteId;
  return { RetryInEduHub: canRetry, SettleByHand: !canRetry };
};

/**
 * Mails `templateType` about a refund to every organizer of its course.
 * @returns {Promise<number | null>} mails queued, or null when the refund does not exist
 */
export async function mailOrganizersAboutRefund({ client, logger, refundId, templateType }) {
  const { Refund_by_pk: refund } = await client.request(GET_REFUND_DETAILS, { refundId });
  const course = refund?.Order?.Course;
  if (!course) return null;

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

  const flags = adviceFlags(refund);
  let queued = 0;
  for (const organizer of collectOrganizerRecipients(course, null)) {
    const replacer = createRefundVariableReplacer(organizer, course, details);
    const result = await queueEmail({
      templateType,
      variableReplacer: (text, options) => replacer(applyConditionalBlocks(text, flags), options),
      recipientEmail: organizer.email,
      courseId: course.id,
      // One event, several organizers: the template's own copies go out once.
      includeTemplateCopies: queued === 0,
      client,
      logger,
    });
    if (result.success) queued += 1;
    else logger.error('Could not queue a refund mail to an organizer', { refundId: refund.id, recipientUserId: organizer.id, error: result.error });
  }
  if (queued === 0) logger.error('No organizer could be mailed about a Ticket refund', { refundId: refund.id, templateType, courseId: course.id });
  return queued;
}

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function } }} [deps]
 */
export default async function sendRefundFailedEmail(req, logger, { client: providedClient } = {}) {
  const { op, data } = req.body?.event ?? {};
  const failedNow = (op === 'INSERT' || op === 'UPDATE') && data?.new?.status === 'FAILED' && data?.old?.status !== 'FAILED';
  if (!failedNow) {
    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Not a refund that just failed' };
  }

  try {
    const client = providedClient ?? createHasuraClient();
    const queued = await mailOrganizersAboutRefund({ client, logger, refundId: data.new.id, templateType: 'REFUND_FAILED_ORGANIZER' });
    if (queued === null) return { success: false, messageKey: 'REFUND_NOT_FOUND', error: `Refund ${data.new.id} not found` };
    // Delivered again only while nobody was mailed, so nobody is mailed twice.
    if (queued === 0) return { success: false, retryable: true, messageKey: 'EMAIL_QUEUE_FAILED', error: 'No organizer could be mailed' };
    return { success: true, messageKey: 'EMAIL_QUEUED_SUCCESS', queued };
  } catch (error) {
    logger.error(`Could not mail the organizers about a failed refund: ${error.message}`, { refundId: data.new.id });
    return { success: false, retryable: true, messageKey: 'EMAIL_PROCESSING_FAILED', error: error.message };
  }
}
