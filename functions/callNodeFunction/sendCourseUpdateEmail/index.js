import { gql } from 'graphql-request';
import { queueEmail } from '../lib/queueEmail.js';
import { withRetry } from '../lib/withRetry.js';
import { createEnrollmentVariableReplacer, formatGermanLongDate } from '../lib/emailTemplateVariables.js';
import { createHasuraClient } from '../lib/hasura.js';
import { withTicketPrices } from '../lib/ticketMail.js';

// Declined, cancelled or withdrawn, or not finished: whoever ended hears about their money in the
// mail about that, e.g. that a direct debit goes back once it is collected (#2374).
const ENDED = ['REJECTED', 'CANCELLED', 'ABORTED'];

/**
 * Sends emails for course-side changes:
 *   - send_payment_receipt_email on public.Invoice (UPDATE of status)
 *     -> PAYMENT_RECEIPT to the payer when an invoice becomes PAID (course/event
 *        enrollments only; job-posting invoices are skipped). In practice a direct debit that
 *        was collected: a card payment's invoice is PAID from the start. Not to someone whose
 *        registration has ended meanwhile or whose account was deleted.
 *
 * Session rescheduling is NOT handled here any more. It is no longer automatic:
 * the Sessions tab asks the editor whether participants should be informed and
 * calls the notifySessionParticipants action, which uses
 * lib/sessionRescheduledEmail.js.
 *
 * The originating table is read from req.body.table.name.
 *
 * @param {Object} req - Request object from Hasura event trigger
 * @param {Object} logger - Winston logger instance
 * @param {{ client?: { request: Function } }} [deps]
 * @returns {Object} Response object
 */
export default async function sendCourseUpdateEmail(req, logger, { client: providedClient } = {}) {
  logger.info('########## Send Course Update Email ##########');
  // Never log the raw body: Hasura event payloads carry full row data
  // (names, e-mail addresses, enrollment details). Allowlist metadata only.
  logger.debug(
    `Event: id=${req.body?.id} table=${req.body?.table?.name} op=${req.body?.event?.op}`
  );

  try {
    const { event, table } = req.body;
    const { op, data } = event;
    const tableName = table?.name;

    if (op !== 'UPDATE') {
      return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Only UPDATE is handled' };
    }

    const client = providedClient ?? createHasuraClient();

    const formatDate = formatGermanLongDate;

    if (tableName === 'Invoice') {
      const invoiceNew = data.new;
      const invoiceOld = data.old;

      // Only on transition into PAID, and only for course/event enrollments
      // (job-posting invoices have their own StuJo emails).
      if (invoiceNew.status !== 'PAID' || invoiceOld?.status === 'PAID') {
        return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Invoice not newly paid' };
      }
      if (!invoiceNew.courseEnrollmentId) {
        return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'Invoice not linked to a course enrollment' };
      }

      const GET_ENROLLMENT = gql`
        query GetEnrollmentForReceipt($enrollmentId: Int!) {
          CourseEnrollment_by_pk(id: $enrollmentId) {
            id
            status
            orderId
            priceAtPurchase
            created_at
            invitationExpirationDate
            User { id email firstName lastName status }
            Course {
              id title startTime endTime basePrice currency
              # For [Course:DateTime] / [Course:LocationList], same as sendEnrollmentEmail
              Sessions(order_by: [{ startDateTime: asc }, { id: asc }]) {
                startDateTime
                endDateTime
                SessionAddresses(order_by: { id: asc }) {
                  address
                  CourseLocation { locationOption }
                  LocationAddress { shortLabel address }
                }
              }
            }
            CourseEnrollmentAddons {
              id
              priceAtPurchase
              currency
              CourseAddonMapping { id description }
            }
            # Also those of earlier Orders of the enrollment.
            TicketAddons(order_by: { id: asc }) {
              orderId
              priceAtPurchase
              TicketOption { name }
            }
            Order {
              Refunds { courseEnrollmentId }
            }
          }
        }
      `;
      const enrollmentData = await withRetry(
        () => client.request(GET_ENROLLMENT, { enrollmentId: invoiceNew.courseEnrollmentId }),
        { logger, description: `enrollment ${invoiceNew.courseEnrollmentId} lookup` }
      );
      const enrollmentDetails = enrollmentData?.CourseEnrollment_by_pk;
      if (!enrollmentDetails?.User?.email) {
        return { success: false, error: 'Enrollment/recipient not found', messageKey: 'ENROLLMENT_NOT_FOUND' };
      }

      if (enrollmentDetails.User.status === 'DELETED' || ENDED.includes(enrollmentDetails.status)) {
        return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The registration has ended or the person was deleted' };
      }
      const orderId = invoiceNew.orderId ?? null;
      // They applied again since: this money belongs to the Order that ended.
      if (orderId !== null && enrollmentDetails.orderId !== orderId) {
        return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The registration has another Order by now' };
      }

      // Declined while the debit was being collected and taken back in since: the money goes back.
      if (orderId !== null && enrollmentDetails.Order?.Refunds.some((r) => r.courseEnrollmentId === enrollmentDetails.id)) {
        return { success: true, messageKey: 'NO_ACTION_NEEDED', message: 'The payment is refunded' };
      }

      const priced =
        orderId === null
          ? enrollmentDetails
          : withTicketPrices(
              enrollmentDetails,
              (enrollmentDetails.TicketAddons ?? []).filter((addon) => addon.orderId === orderId)
            );
      // The payment itself, which for an Order covers everyone's Tickets.
      const replacer = createEnrollmentVariableReplacer(priced, formatDate, { totalCost: invoiceNew.grossTotal });
      const result = await queueEmail({
        templateType: 'PAYMENT_RECEIPT',
        variableReplacer: replacer,
        recipientEmail: enrollmentDetails.User.email,
        courseId: enrollmentDetails.Course?.id ?? null,
        client,
        logger,
      });

      return {
        success: !!result?.success,
        messageKey: result?.success ? 'PAYMENT_RECEIPT_QUEUED' : 'PAYMENT_RECEIPT_FAILED',
        mailId: result?.mailId,
      };
    }

    return { success: true, messageKey: 'NO_ACTION_NEEDED', message: `Unhandled table: ${tableName}` };
  } catch (error) {
    logger.error(`Error processing course update email: ${error.message}`, { error });
    return { success: false, error: error.message, messageKey: 'COURSE_UPDATE_EMAIL_FAILED' };
  }
}
