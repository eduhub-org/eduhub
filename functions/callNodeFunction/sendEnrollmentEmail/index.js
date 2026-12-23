import { gql } from 'graphql-request';
import { createEnrollmentVariableReplacer, createRefundVariableReplacer } from '../lib/emailTemplateVariables.js';
import { queueEmail } from '../lib/queueEmail.js';
import { appendGuestMailFooter, guestSafeCopyRecipients } from '../lib/guestRegistration.js';
import { endedPaidApplication } from './applicationRefund.js';
import { isDeclinedByParticipant, notifyOrganizersOfDecline } from './invitationDeclined.js';
import { buildCourseCalendar } from '../lib/courseCalendar.js';
import { createHasuraClient } from '../lib/hasura.js';
import { personName } from '../lib/ticketRefunds.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';
import { sellsTickets, ticketTotal, withTicketPrices } from '../lib/ticketMail.js';

const PAID_REGISTRATION_TYPES = [
  'DIRECT_CONFIRMATION_AND_PAYMENT',
  'DIRECT_WITH_INPUT_AND_PAYMENT',
  // Nobody is invited on this type; only for invitations from before a course was switched to it.
  APPLICATION_WITH_PAYMENT,
];

// Mails that tell someone they have a place: these carry the course's sessions
// as an .ics file, so the dates can go straight into their calendar.
const CALENDAR_TEMPLATE_TYPES = [
  'REGISTRATION_CONFIRMED',
  'APPLICATION_CONFIRMED',
  'WAITLIST_CONFIRMED',
  'GUEST_ENROLLED_BY_ORGANIZER',
  'TICKET_BOUGHT_FOR_YOU',
];

/**
 * Sends enrollment status emails when CourseEnrollment status or invitationExpirationDate changes
 * 
 * @param {Object} req - Request object from Hasura event trigger
 * @param {Object} logger - Winston logger instance
 * @returns {Object} Response object
 */
export default async function sendEnrollmentEmail(req, logger) {
  logger.info("########## Send Enrollment Email ##########");
  logger.debug(`Request body: ${JSON.stringify(req.body)}`);

  try {
    const { event } = req.body;
    const { op, data } = event;
    
    // Only process insert and update operations
    if (op !== 'INSERT' && op !== 'UPDATE') {
      return {
        success: true,
        messageKey: 'NO_ACTION_NEEDED',
        message: 'No action needed for this operation'
      };
    }

    const enrollment = data.new;
    const oldEnrollment = data.old;

    // A preview enrollment is an instructor looking at their own course, not a
    // participation. It must not generate a confirmation, an invitation, a
    // certificate mail or anything else addressed to a participant.
    if (enrollment?.isTest) {
      return {
        success: true,
        messageKey: 'NO_ACTION_NEEDED',
        message: 'Preview enrollment - no enrollment mail sent'
      };
    }

    // Create GraphQL client
    const client = createHasuraClient();

    if (isDeclinedByParticipant(event)) {
      await notifyOrganizersOfDecline(enrollment.id, client, logger);
    }

    // Get enrollment details with user, course, and add-ons information
    const GET_ENROLLMENT_DETAILS = gql`
      query GetEnrollmentDetails($enrollmentId: Int!) {
        CourseEnrollment_by_pk(id: $enrollmentId) {
          id
          status
          created_at
          invitationExpirationDate
          priceAtPurchase
          achievementCertificateURL
          attendanceCertificateURL
          Invoices(limit: 1, order_by: { created_at: desc }) {
            status
          }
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
            basePrice
            currency
            Sessions(order_by: [{ startDateTime: asc }, { id: asc }]) {
              id
              title
              startDateTime
              endDateTime
              SessionAddresses(order_by: { id: asc }) {
                address
                # The meeting link goes only into the calendar of the
                # confirmation mails (CALENDAR_TEMPLATE_TYPES), never into text.
                OnlineMeetingLink {
                  url
                }
                CourseLocation {
                  locationOption
                  OnlineMeetingLink {
                    url
                  }
                }
                LocationAddress {
                  shortLabel
                  address
                }
              }
            }
          }
          # The Ticket's Order (ADR 0015): its buyer may be someone else (#2337).
          Order {
            id
            userId
            status
            User {
              id
              firstName
              lastName
              email
              status
            }
          }
          # Also those of earlier, abandoned Orders of the enrollment.
          TicketAddons(order_by: { id: asc }) {
            orderId
            priceAtPurchase
            TicketOption {
              name
            }
          }
          CourseEnrollmentAddons {
            id
            priceAtPurchase
            currency
            CourseAddonMapping {
              id
              description
            }
          }
        }
      }
    `;

    const enrollmentData = await client.request(GET_ENROLLMENT_DETAILS, {
      enrollmentId: enrollment.id
    });

    if (!enrollmentData?.CourseEnrollment_by_pk) {
      logger.error(`Enrollment not found: ${enrollment.id}`);
      return {
        success: false,
        error: 'Enrollment not found',
        messageKey: 'ENROLLMENT_NOT_FOUND'
      };
    }

    const enrollmentDetails = enrollmentData.CourseEnrollment_by_pk;

    // buyTicket writes a Ticket's enrollment as APPLIED when the checkout opens, so APPLIED sends
    // nothing here. Once the Order is completed, a direct registration is CONFIRMED (someone else's
    // Ticket, #2337, with the mail that names the buyer), and an application with payment gets its
    // mail from the Order (#2362, sendApplicationReceivedEmail).
    // On a free application course an Order is left from before; it says nothing about applying now.
    const boughtByOther =
      !!enrollmentDetails.Order && enrollmentDetails.Order.userId !== enrollmentDetails.User?.id;
    const hasTicket = !!enrollmentDetails.Order && sellsTickets(enrollmentDetails.Course?.registrationType);
    if (enrollment.status === 'APPLIED' && (boughtByOther || hasTicket)) {
      return {
        success: true,
        messageKey: 'NO_ACTION_NEEDED',
        message: 'The Ticket of this enrollment is announced once its Order is completed - no mail sent'
      };
    }

    if (boughtByOther && isCancelledByOtherThanBuyer(event, enrollmentDetails.Order.userId)) {
      await notifyBuyerOfCancellation(enrollmentDetails, client, logger);
    }
    // The direct debit of the Order bounced after its places were confirmed (FailTicketOrder):
    // everyone in it hears that, not that their participation was marked unsuccessful.
    const paymentFailed =
      !!enrollmentDetails.Order && enrollmentDetails.Order.status === 'FAILED' && enrollment.status === 'ABORTED';

    // Get appropriate email template based on status
    // First try course-specific template, then fall back to default template
    const GET_EMAIL_TEMPLATE = gql`
      query GetEmailTemplate($type: MailTemplateType_enum!, $courseId: Int) {
        MailTemplate(
          where: {
            _and: [
              { type: { _eq: $type } }
              { courseId: { _eq: $courseId } }
            ]
          }
          limit: 1
        ) {
          id
          type
          courseId
          subject
          content
          from
          cc
          bcc
        }
      }
    `;

    // Detect a newly-issued certificate. The trigger also fires on updates to
    // achievementCertificateURL / attendanceCertificateURL, and certificate
    // issuance can happen without any status change. This takes priority over
    // the status-based mapping and is the signal that a course is completed
    // (there is deliberately no separate COURSE_COMPLETED email).
    const achievementNewlyIssued = !oldEnrollment?.achievementCertificateURL && !!enrollment.achievementCertificateURL;
    const attendanceNewlyIssued = !oldEnrollment?.attendanceCertificateURL && !!enrollment.attendanceCertificateURL;

    // An undecided paid application that ended: its mail announces the full refund.
    const endedApplication = await endedPaidApplication(event, client);

    // certificateLink is passed into the variable replacer for [Enrollment:CertificateLink]
    let certificateLink = null;

    // Determine base template type
    let baseTemplateType;
    if (achievementNewlyIssued || attendanceNewlyIssued) {
      // Prefer achievement over attendance if both are set in the same update
      if (achievementNewlyIssued) {
        baseTemplateType = 'CERTIFICATE_ACHIEVEMENT_READY';
        certificateLink = enrollmentDetails.achievementCertificateURL;
      } else {
        baseTemplateType = 'CERTIFICATE_ATTENDANCE_READY';
        certificateLink = enrollmentDetails.attendanceCertificateURL;
      }
    } else {
      // A waitlisted user who is moved up gets a "a spot opened up" email
      // instead of the plain invite/confirmation: as an invitation still to be
      // accepted (WAITLIST_PROMOTED), or with the place already confirmed
      // (WAITLIST_CONFIRMED).
      // Keep in sync with helpers/enrollmentStatusEmail.ts in the frontend,
      // which tells organizers in advance which template a change sends.
      const fromWaitlist = op === 'UPDATE' && oldEnrollment?.status === 'WAITLIST';
      // On a paid course an invitation is accepted by paying, whoever it went to.
      const paidCourse = PAID_REGISTRATION_TYPES.includes(enrollmentDetails.Course?.registrationType);

      if (paymentFailed) {
        baseTemplateType = 'TICKET_PAYMENT_FAILED';
      } else if (endedApplication) {
        baseTemplateType = endedApplication.templateType;
      } else if (paidCourse && enrollment.status === 'INVITED') {
        baseTemplateType = 'WAITLIST_PROMOTED_PAYMENT';
      } else if (fromWaitlist && enrollment.status === 'INVITED') {
        baseTemplateType = 'WAITLIST_PROMOTED';
      } else if (fromWaitlist && enrollment.status === 'CONFIRMED') {
        baseTemplateType = 'WAITLIST_CONFIRMED';
      } else if (boughtByOther && enrollment.status === 'CONFIRMED' && oldEnrollment?.status === 'APPLIED') {
        // The Order was paid (or was free): the person learns who registered them, like a guest
        // enrolled by an organizer, but naming the buyer.
        baseTemplateType = 'TICKET_BOUGHT_FOR_YOU';
      } else if (op === 'INSERT' && enrollment.status === 'CONFIRMED' && enrollmentDetails.User?.status === 'GUEST') {
        // A guest who registers themself is REGISTERED, and the account search
        // lists active accounts only, so a new CONFIRMED guest enrollment comes
        // from an Organizer enrolling them (enrollGuestForCourse, ADR 0012).
        // They never asked for this mail, so it says who entered their data,
        // links the privacy policy and, via the guest footer, their manage link.
        // Status changes later on (also enrollGuestForCourse confirming a
        // cancelled one again) send the ordinary mails, as
        // helpers/enrollmentStatusEmail.ts predicts for organizers.
        baseTemplateType = 'GUEST_ENROLLED_BY_ORGANIZER';
      } else {
        switch (enrollment.status) {
          case 'APPLIED':
            baseTemplateType = 'APPLICATION_RECEIVED';
            break;
          case 'CONFIRMED':
            // Signed-in direct signups use CONFIRMED, while guests use
            // REGISTERED. Both must use the event's registration template.
            baseTemplateType = [
              'DIRECT_CONFIRMATION',
              'DIRECT_WITH_INPUT',
              'DIRECT_CONFIRMATION_AND_PAYMENT',
              'DIRECT_WITH_INPUT_AND_PAYMENT',
            ].includes(enrollmentDetails.Course?.registrationType)
              ? 'REGISTRATION_CONFIRMED'
              : 'APPLICATION_CONFIRMED';
            break;
          case 'INVITED':
            baseTemplateType = 'INVITE';
            break;
          case 'REJECTED':
            baseTemplateType = 'DECLINE';
            break;
          case 'REGISTERED':
            baseTemplateType = 'REGISTRATION_CONFIRMED';
            break;
          case 'WAITLIST':
            baseTemplateType = 'WAITLIST_NOTICE';
            break;
          case 'CANCELLED':
            baseTemplateType = 'ENROLLMENT_CANCELLED';
            break;
          case 'ABORTED':
            baseTemplateType = 'ENROLLMENT_ABORTED';
            break;
          case 'EXPIRED':
            baseTemplateType = 'INVITATION_EXPIRED';
            break;
          default:
            // Don't send emails for other status changes (e.g. COMPLETED —
            // completion is signalled by the certificate email above).
            return {
              success: true,
              messageKey: 'NO_TEMPLATE_FOR_STATUS',
              message: `No email template for status: ${enrollment.status}`
            };
        }
      }
    }

    // Select the paid template variant. For a Ticket what it cost decides: the webhook writes the
    // invoice after it confirmed the enrollment, and a direct debit's stays ISSUED for days. Only the
    // confirmation of the purchase itself (from APPLIED) counts: a buyer added again after cancelling
    // may have been refunded. Without a Ticket the latest invoice decides.
    let templateType = baseTemplateType;
    const ticketAddons = (enrollmentDetails.TicketAddons ?? []).filter(
      (addon) => addon.orderId === enrollmentDetails.Order?.id
    );
    const isPaid = hasTicket
      ? enrollmentDetails.Order.status === 'COMPLETED' &&
        oldEnrollment?.status === 'APPLIED' &&
        ticketTotal(enrollmentDetails, ticketAddons) > 0
      : enrollmentDetails.Invoices?.[0]?.status === 'PAID';
    if (isPaid) {
      if (baseTemplateType === 'REGISTRATION_CONFIRMED') {
        templateType = 'REGISTRATION_CONFIRMED_PAID';
      } else if (baseTemplateType === 'APPLICATION_RECEIVED') {
        templateType = 'APPLICATION_RECEIVED_PAID';
      }
    }

    // Get courseId from enrollment
    const courseId = enrollmentDetails.Course?.id;

    // First try to get course-specific template
    let templateData = await client.request(GET_EMAIL_TEMPLATE, {
      type: templateType,
      courseId: courseId
    });

    // If no course-specific template found, fall back to default template (courseId = NULL)
    if (!templateData?.MailTemplate?.length) {
      const GET_DEFAULT_TEMPLATE = gql`
        query GetDefaultTemplate($type: MailTemplateType_enum!) {
          MailTemplate(
            where: {
              _and: [
                { type: { _eq: $type } }
                { courseId: { _is_null: true } }
              ]
            }
            limit: 1
          ) {
            id
            type
            courseId
            subject
            content
            from
            cc
            bcc
          }
        }
      `;
      templateData = await client.request(GET_DEFAULT_TEMPLATE, {
        type: templateType
      });
    }

    if (!templateData?.MailTemplate?.length) {
      logger.error(`Email template not found: ${templateType} for courseId: ${courseId || 'default'}`);
      return {
        success: false,
        error: `Email template not found: ${templateType}`,
        messageKey: 'TEMPLATE_NOT_FOUND'
      };
    }

    const template = templateData.MailTemplate[0];

    // Get app settings for locale determination
    const GET_APP_SETTINGS = gql`
      query GetAppSettings($appName: String!) {
        AppSettings(where: { appName: { _eq: $appName } }) {
          timeZone
        }
      }
    `;

    const appSettingsData = await client.request(GET_APP_SETTINGS, {
      appName: 'edu'
    });

    // Map timezone to appropriate locale for date formatting
    const getLocaleFromTimeZone = (timeZone) => {
      const timezoneLocaleMap = {
        'Europe/Berlin': 'de-DE',
        'Europe/London': 'en-GB', 
        'Europe/Paris': 'fr-FR',
        'America/New_York': 'en-US',
        'America/Los_Angeles': 'en-US',
        'Asia/Tokyo': 'ja-JP',
        'UTC': 'en-US'
      };
      return timezoneLocaleMap[timeZone] || 'de-DE'; // Default to German locale
    };

    const appTimeZone = appSettingsData?.AppSettings?.[0]?.timeZone || 'Europe/Berlin';
    const locale = getLocaleFromTimeZone(appTimeZone);

    // Replace placeholders in email content using centralized system
    const formatDate = (dateString) => {
      return new Date(dateString).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    };

    // Expose the certificate link (when a certificate was just issued) to the replacer
    enrollmentDetails.certificateLink = certificateLink;

    // Built before the text, so [#if:Calendar] only mentions a file that is
    // really attached. The calendar is optional: a failure here must not cost
    // the participant their confirmation, so the mail then goes out without it.
    let calendar = null;
    if (CALENDAR_TEMPLATE_TYPES.includes(baseTemplateType)) {
      try {
        calendar = buildCourseCalendar(enrollmentDetails.Course);
      } catch (error) {
        logger.error(`Calendar generation failed for enrollment ${enrollment.id}: ${error.message}`);
      }
    }
    const attachments = calendar
      ? [{ content: calendar, filename: `kurs-${courseId}.ics`, contentType: 'text/calendar' }]
      : null;

    const replaceVariables = createEnrollmentVariableReplacer(
      hasTicket ? withTicketPrices(enrollmentDetails, ticketAddons) : enrollmentDetails,
      formatDate,
      { calendarAttached: !!calendar, refund: endedApplication?.refund }
    );

    // The subject is plain text, so variables must not be HTML-escaped there
    const emailSubject = replaceVariables(template.subject, { html: false });
    // An anonymized recipient has a placeholder address that goes nowhere, so a
    // mail queued for them is dead on arrival. This happens for real: the
    // enrollment trigger is asynchronous, so a guest erasing their data has
    // their enrollments cancelled and the row anonymized before the trigger
    // runs, and the retention cron leaves past enrollments in place on records
    // it has already anonymized.
    if (enrollmentDetails.User?.status === 'DELETED') {
      logger.info(
        `Skipping ${templateType} for enrollment ${enrollment.id}: the recipient is anonymized`
      );
      return { success: true, messageKey: 'RECIPIENT_ANONYMIZED', skipped: true };
    }

    const emailContent = appendGuestMailFooter(
      replaceVariables(template.content),
      enrollmentDetails.User,
      logger
    );

    // Insert email into MailLog for sending
    const INSERT_MAIL_LOG = gql`
      mutation InsertMailLog(
        $subject: String!
        $content: String!
        $from: String!
        $to: String!
        $cc: String
        $bcc: String
        $status: String!
        $attachments: jsonb
      ) {
        insert_MailLog_one(
          object: {
            subject: $subject
            content: $content
            from: $from
            to: $to
            cc: $cc
            bcc: $bcc
            status: $status
            attachments: $attachments
          }
        ) {
          id
        }
      }
    `;

    const mailResult = await client.request(INSERT_MAIL_LOG, {
      subject: emailSubject,
      content: emailContent,
      from: template.from || 'noreply@opencampus.sh',
      to: enrollmentDetails.User.email,
      ...guestSafeCopyRecipients(enrollmentDetails.User, {
        cc: template.cc,
        bcc: template.bcc,
      }),
      status: 'READY_TO_SEND',
      attachments
    });

    logger.info(`Email queued for enrollment ${enrollment.id}, status: ${enrollment.status}, operation: ${op}, mailId: ${mailResult.insert_MailLog_one.id}`);
    
    return {
      success: true,
      messageKey: 'EMAIL_QUEUED_SUCCESS',
      mailId: mailResult.insert_MailLog_one.id,
      enrollmentId: enrollment.id,
      status: enrollment.status
    };

  } catch (error) {
    logger.error(`Error processing enrollment email: ${error.message}`, { error });
    return {
      success: false,
      error: error.message,
      messageKey: 'EMAIL_PROCESSING_FAILED'
    };
  }
}

/** Statuses that hold or wait for a place: leaving them is giving the Ticket up. */
const HOLDING_STATUSES = ['APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED'];

/**
 * Whether a held Ticket was given up by anyone but its buyer: the organizers (after a holder's
 * cancellation request, as a paid Ticket is never cancelled by its holder), or the holder of a
 * free one. The buyer cancelling knows already. A bounced debit fails the whole Order and is told
 * by TICKET_PAYMENT_FAILED instead.
 */
export const isCancelledByOtherThanBuyer = (event, buyerId) => {
  const { op, data, session_variables: session } = event ?? {};
  if (op !== 'UPDATE' || !['CANCELLED', 'ABORTED'].includes(data?.new?.status)) return false;
  if (!HOLDING_STATUSES.includes(data?.old?.status)) return false;
  const actor = session?.['x-hasura-user-id'];
  return !actor || String(actor).toLowerCase() !== String(buyerId ?? '').toLowerCase();
};

/**
 * Tells the buyer that a Ticket they bought for someone else was cancelled (#2338). A refund, which
 * the organizers decide when they cancel, comes with its own credit note mail. Never throws.
 */
async function notifyBuyerOfCancellation(enrollmentDetails, client, logger) {
  const buyer = enrollmentDetails.Order?.User;
  if (enrollmentDetails.Order?.status === 'FAILED' || !buyer?.email || buyer.status === 'DELETED') return;
  try {
    const result = await queueEmail({
      templateType: 'TICKET_CANCELLED_BUYER_NOTICE',
      variableReplacer: createRefundVariableReplacer(buyer, enrollmentDetails.Course, {
        participantName: personName(enrollmentDetails.User),
      }),
      recipientEmail: buyer.email,
      recipientUser: buyer,
      courseId: enrollmentDetails.Course?.id ?? null,
      client,
      logger,
    });
    if (!result.success) logger.error('Could not queue the buyer notice of a cancelled Ticket', { enrollmentId: enrollmentDetails.id, error: result.error });
  } catch (error) {
    logger.error(`Could not notify the buyer of a cancelled Ticket: ${error.message}`, { enrollmentId: enrollmentDetails.id });
  }
}
