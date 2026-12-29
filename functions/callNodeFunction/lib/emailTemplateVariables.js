import { applyConditionalBlocks } from './conditionalBlocks.js';
import { describeCourseSchedule } from './courseSchedule.js';
import * as config from './config.js';
import { escapeHtml as escapeHtmlString } from './html.js';
import { termsHtml, withdrawalNoteHtml } from '../legalTexts/index.js';

/**
 * Centralized Email Template Variables System
 * 
 * This module provides a single source of truth for all email template variables
 * and consistent replacement logic across all email functions.
 */

/**
 * Escapes HTML special characters to prevent XSS attacks
 * @param {string} text - Text to escape
 * @returns {string} Escaped text
 */
/**
 * German date (dd.mm.yyyy) for a submission deadline, or '' when there is none.
 * Deadlines are date-only, so the date part is read verbatim instead of going
 * through a Date (which would shift the day across time zones).
 */
export function formatSubmissionDeadlineForEmail(value) {
  if (value == null) return '';
  const iso = String(value).trim();
  // The whole value has to be a date, optionally followed by a time — anchoring
  // only the start would let a malformed value through as a plausible date.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ][^\s]*)?$/.exec(iso);
  if (!match) return '';
  const [, year, month, day] = match;
  // Reject impossible calendar dates (2026-02-31, 2026-13-01), which a Date
  // would silently roll forward — same guard as submissionDeadlineToCalendarDate
  // in the app. The variable must expand to nothing rather than invent a day.
  const y = Number(year);
  const m = Number(month) - 1;
  const d = Number(day);
  const probe = new Date(Date.UTC(y, m, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m ||
    probe.getUTCDate() !== d
  ) {
    return '';
  }
  return `${day}.${month}.${year}`;
}

/**
 * "3. März 2026" for template dates; empty for a missing value.
 * @param {string | Date | null | undefined} dateString
 */
export const formatGermanLongDate = (dateString) =>
  dateString ? new Date(dateString).toLocaleDateString('de-DE', { year: 'numeric', month: 'long', day: 'numeric' }) : '';

export function escapeHtml(text) {
  // Empty values (null, undefined, '', 0) render as nothing in a template.
  if (!text) return '';
  return escapeHtmlString(text);
}

/**
 * Registry of all available email template variables
 * Organized by category for better maintainability
 */
export const EMAIL_VARIABLES = {
  // User-related variables
  USER: {
    '[User:FirstName]': {
      description: 'User\'s first name',
      example: 'John',
      categories: ['enrollment', 'session', 'general']
    },
    '[User:LastName]': {
      description: 'User\'s last name', 
      example: 'Doe',
      categories: ['enrollment', 'session', 'general']
    }
  },

  // Course-related variables
  COURSE: {
    '[Enrollment:CourseId--Course:Name]': {
      description: 'Course title',
      example: 'Introduction to Data Science',
      categories: ['enrollment', 'session', 'announcement']
    },
    '[Course:StartTime]': {
      description: 'Course start date (formatted)',
      example: '15. Januar 2024',
      categories: ['enrollment']
    },
    '[Course:EndTime]': {
      description: 'Course end date (formatted)',
      example: '20. März 2024',
      categories: ['enrollment']
    },
    '[Course:DateTime]': {
      description: 'When the course takes place, from its Sessions: date and time for one Session, first to last date for several, the start date when it has none',
      example: '26.11.2026, 18:00–20:00',
      categories: ['enrollment']
    },
    '[Course:LocationList]': {
      description: 'Bulleted list of every place the course\'s Sessions take place at, or just "Online" (never the meeting link)',
      example: '<ul><li>Kiel – ZBW (Düsternbrooker Weg 120, 24105 Kiel)</li><li>Online</li></ul>',
      categories: ['enrollment']
    },
    '[Course:BasePrice]': {
      description: 'Price of the ticket type at purchase, without currency (e.g., "49,00")',
      example: '49,00',
      categories: ['enrollment']
    }
  },

  // Enrollment-related variables
  ENROLLMENT: {
    '[Order:BuyerName]': {
      description: 'Name of whoever bought this Ticket, when it is someone else (several Tickets in one Order)',
      example: 'Bea Buyer',
      categories: ['enrollment']
    },
    '[Enrollment:CreatedAt]': {
      description: 'Application/enrollment date (formatted)',
      example: '10. Januar 2024',
      categories: ['enrollment']
    },
    '[Enrollment:ExpirationDate]': {
      description: 'Invitation expiration date (formatted) or "TBD"',
      example: '25. Januar 2024',
      categories: ['enrollment']
    },
    '[Enrollment:CourseLink]': {
      description: 'Link to course page',
      example: 'https://edu.opencampus.sh/course/123',
      categories: ['enrollment', 'session']
    },
    '[Enrollment:CertificateLink]': {
      description: 'Link to the issued certificate (achievement or attendance) or the course page as fallback',
      example: 'https://edu.opencampus.sh/course/123',
      categories: ['enrollment']
    },
    '[Enrollment:Addons]': {
      description: 'HTML list of booked add-ons with prices (empty if no add-ons)',
      example: '<strong>Add-ons:</strong>\n– Networking Dinner: 15,00 €\n– Workshop-Materialien: 10,00 €',
      categories: ['enrollment']
    },
    '[Enrollment:TotalCost]': {
      description: 'Total cost of the Ticket and its add-ons, without currency (e.g., "74,00")',
      example: '74,00',
      categories: ['enrollment']
    }
  },

  // Session-related variables (for reminders)
  SESSION: {
    '[Session:Title]': {
      description: 'Session title',
      example: 'Introduction to Machine Learning',
      categories: ['session']
    },
    '[Session:StartDateTime]': {
      description: 'Session start date and time (localized)',
      example: '15.1.2024, 14:00:00',
      categories: ['session']
    },
    '[Session:EndDateTime]': {
      description: 'Session end date and time (localized); time only when it ends on the start day',
      example: '16:00',
      categories: ['session']
    },
    '[Session:DateTimeRange]': {
      description: 'Session date with start and end time (Berlin time); both full timestamps when it ends on another day',
      example: '27.10.2026, 17:00–19:00',
      categories: ['session', 'announcement']
    },
    '[Session:Location]': {
      description: 'Where the session takes place: venue or address, or the meeting link for online sessions',
      example: 'ZBW Kiel (Düsternbrooker Weg 120, 24105 Kiel)',
      categories: ['session']
    },
    '[Session:PreviousDateTimeRange]': {
      description: 'The session date and time before it was changed, in the same form as [Session:DateTimeRange]',
      example: '20.10.2026, 17:00–19:00',
      categories: ['session']
    },
    '[Session:LocationList]': {
      description: 'Bulleted list of where the session now takes place: the location with its venue, or just "Online" (never the meeting link)',
      example: '<ul><li>Kiel – ZBW (Düsternbrooker Weg 120, 24105 Kiel)</li><li>Online</li></ul>',
      categories: ['session']
    },
    '[Session:PreviousLocationList]': {
      description: 'Bulleted list of where the session took place before it was changed, in the same form as [Session:LocationList]',
      example: '<ul><li>Kiel – ZBW (Düsternbrooker Weg 120, 24105 Kiel)</li></ul>',
      categories: ['session']
    },
    '[Session:Duration]': {
      description: 'Session duration (calculated)',
      example: '2 hours',
      categories: ['session']
    },
    // Kept so customized templates that still use them read sensibly. They
    // are fixed phrases now, since the reminder's lead time is per course and a
    // late enrollee gets it closer to the start; no longer offered in the editor.
    '[Session:ReminderText]': {
      description: 'Deprecated: always "is starting soon"',
      example: 'is starting soon',
      categories: ['session']
    },
    '[Session:ReminderTime]': {
      description: 'Deprecated: always "soon"',
      example: 'soon',
      categories: ['session']
    }
  },

  // Project-related variables
  PROJECT: {
    '[Project:Title]': {
      description: 'Project title',
      example: 'Solar-powered water purifier',
      categories: ['project']
    },
    '[Project:Link]': {
      description: 'Link for the recipient: course management for instructors and mentors, the course page\'s projects section when the team has to act, otherwise the project page',
      example: 'https://edu.opencampus.sh/course/42#projects',
      categories: ['project']
    },
    '[Project:ReviewComment]': {
      description: 'The comment the instructor left when reviewing the project, as a labelled paragraph; empty when no comment was left',
      example: '<p><strong>Kommentar der Kursleitung / Instructor comment:</strong><br>Bitte die Quellen ergänzen.</p>',
      categories: ['project']
    },
    '[Project:SubmissionDeadline]': {
      description: 'The project\'s effective submission deadline, as a labelled paragraph; empty when no deadline is set',
      example: '<p><strong>Abgabefrist / Submission deadline:</strong> 04.09.2026</p>',
      categories: ['project']
    },
    '[Project:ApplicantName]': {
      description: 'Name of the user who requested to join the project (join-request emails only)',
      example: 'Jane Doe',
      categories: ['project']
    },
    '[Project:CourseTitle]': {
      description: 'Title of the course the project belongs to',
      example: 'Applied Machine Learning',
      categories: ['project']
    }
  },

  // System-related variables
  SYSTEM: {
    '[System:PasswordResetLink]': {
      description: 'Password reset link for user account creation',
      example: 'https://keycloak.example.com/realms/edu-hub/login-actions/reset-credentials?client_id=hasura',
      categories: ['general']
    },
    '[System:PortalUrl]': {
      description: 'Portal URL for user login',
      example: 'https://edu.opencampus.sh',
      categories: ['general', 'organizer']
    },
    '[System:PrivacyPolicyLink]': {
      description: 'Link to the privacy policy',
      example: 'https://edu.opencampus.sh/privacy',
      categories: ['general', 'organizer']
    },
    '[System:Terms]': {
      description: 'Whether the order can be withdrawn from (Widerrufsrecht), then the full current terms (AGB) in German, as on the terms page (HTML, body only)',
      example: '<p><strong>Allgemeine Geschäftsbedingungen (AGB)</strong></p><h2>§ 1 Geltungsbereich</h2>…',
      categories: ['enrollment', 'ticketorder']
    }
  },

  // StuJo job board variables.
  //
  // Documentation and discoverability only: the job board mails do NOT go
  // through createVariableReplacer below. They are substituted by their own
  // replacers, which must stay in step with this list --
  //   frontend-nx/apps/edu-hub/lib/stripeJobPosting.ts  (buildMailVars)
  //   functions/callNodeFunction/publishJobPosting/index.js  (buildJobPostingMailVars)
  // whose key sets are asserted identical by a test. Unifying the three is a
  // separate piece of work; until then, adding a variable means adding it in
  // both replacers as well as here.
  JOB_POSTING: {
    '[JobPosting:Title]': { description: 'Job posting title', example: 'Werkstudent:in Frontend', categories: ['jobposting'] },
    '[JobPosting:Type]': { description: 'Posting category, as a display label rather than the raw enum', example: 'Studentenjob', categories: ['jobposting'] },
    '[JobPosting:PublishedAt]': { description: 'Date the posting went live', example: '29. August 2026', categories: ['jobposting'] },
    '[JobPosting:ExpiresAt]': { description: 'Date the posting comes off the board', example: '24. Oktober 2026', categories: ['jobposting'] },
    '[JobPosting:Payment]': { description: 'How the posting was paid for', example: '59,50 \u20ac (bezahlt)', categories: ['jobposting'] },
    '[JobPosting:DashboardUrl]': { description: 'Employer dashboard link', example: 'https://stujo.net/mein-stujo', categories: ['jobposting'] },
    '[JobPosting:RepostUrl]': { description: 'Link that republishes an expired posting', example: 'https://stujo.net/mein-stujo?repost=1', categories: ['jobposting'] },
    '[JobPosting:AdminUrl]': { description: 'Admin moderation link', example: 'https://edu.opencampus.sh/manage/settings/jobboerse', categories: ['jobposting'] },
    '[JobPosting:TermsAcceptedAt]': { description: 'When the employer accepted the terms; empty if never recorded', example: '29. August 2026', categories: ['jobposting'] },
    // Also used by the organization-claim mails below, which DO go through
    // createVariableReplacer -- hence the second category.
    '[Organization:Name]': { description: 'Employer organisation name', example: 'Beispiel GmbH', categories: ['jobposting', 'organizationclaim'] }
  },

  // Invoice variables. Empty on free and credit-funded postings, which have no
  // Invoice row -- the [#if:Invoice] block is dropped for those.
  INVOICE: {
    '[Invoice:Number]': { description: 'Number printed on the Stripe invoice document, falling back to our record key while Stripe has not finalized it', example: 'VGD1VIPO-0001', categories: ['jobposting'] },
    '[Invoice:Date]': { description: 'Invoice date', example: '29. August 2026', categories: ['jobposting'] },
    '[Invoice:NetTotal]': { description: 'Net amount', example: '50,00 \u20ac', categories: ['jobposting'] },
    '[Invoice:VatRate]': { description: 'VAT percentage, derived from the amounts', example: '19', categories: ['jobposting'] },
    '[Invoice:VatTotal]': { description: 'VAT amount', example: '9,50 \u20ac', categories: ['jobposting'] },
    '[Invoice:GrossTotal]': { description: 'Gross amount', example: '59,50 \u20ac', categories: ['jobposting'] },
    '[Invoice:HostedUrl]': { description: 'Stripe hosted invoice page', example: 'https://invoice.stripe.com/i/example', categories: ['jobposting'] },
    '[Invoice:PaymentStatus]': { description: 'Whether the invoice is settled', example: 'bezahlt', categories: ['jobposting'] }
  },

  LEGAL: {
    '[Legal:TermsUrl]': { description: 'Terms and conditions URL used in the mail footer', example: 'https://www.stujo.net/agb', categories: ['jobposting'] }
  },

  // StuJo self-service organization claim. Unlike the job board mails above,
  // these are queued through lib/queueEmail.js and substituted by
  // createVariableReplacer, so every key here has a branch in it.
  ORGANIZATION_CLAIM: {
    '[OrganizationClaim:UserName]': { description: 'Name of the person who claimed the organization, or who is asking for access', example: 'Alex Beispiel', categories: ['organizationclaim'] },
    '[OrganizationClaim:UserEmail]': { description: 'Their email address, so the recipient can reply to them directly', example: 'alex@beispiel.de', categories: ['organizationclaim'] },
    '[OrganizationClaim:Verification]': { description: 'How the claim was verified, as a readable sentence rather than the raw enum', example: 'E-Mail-Domain stimmt mit der Website überein', categories: ['organizationclaim'] },
    '[OrganizationClaim:AdminUrl]': { description: 'Link to the admin screen where the grant can be reviewed or revoked', example: 'https://edu.opencampus.sh/manage/settings/access', categories: ['organizationclaim'] },
    '[OrganizationClaim:ContactEmail]': { description: 'The address responsible for StuJo enquiries, for the recipient to write to', example: 'stujo@opencampus.sh', categories: ['organizationclaim'] }
  },

  // Event Announcement mails to the Approvers (runEventAnnouncements). The
  // Event is [Enrollment:CourseId--Course:Name], its First Session
  // [Session:DateTimeRange].
  EVENT_ANNOUNCEMENT: {
    '[EventAnnouncement:DraftsLink]': { description: 'Link to the News drafts admin page', example: 'https://edu.opencampus.sh/manage/news-drafts', categories: ['announcement'] },
    '[EventAnnouncement:CorrectionText]': { description: 'The Announcement Correction the News bot posted (EVENT_ANNOUNCEMENT_CORRECTED only)', example: '⚠️ Neuer Ort: Wissenschaftspark, Kiel', categories: ['announcement'] }
  },

  // Cancellation request of a paid enrollment (sendCancellationRequestEmail).
  // [User:*] is the recipient - an organizer, or the participant for the
  // confirmation - so the participant has their own keys here.
  CANCELLATION_REQUEST: {
    '[Cancellation:ParticipantName]': { description: 'Name of the participant asking to cancel', example: 'Alex Beispiel', categories: ['cancellationrequest'] },
    '[Cancellation:ParticipantEmail]': { description: 'Their email address, so the organizer can reply directly', example: 'alex@beispiel.de', categories: ['cancellationrequest'] },
    '[Cancellation:RequestedAt]': { description: 'When the cancellation was requested', example: '29.09.2026', categories: ['cancellationrequest'] },
    '[Cancellation:Reason]': { description: 'Labelled block with the reason the participant gave; empty when they gave none', example: 'Begründung / Reason: ...', categories: ['cancellationrequest'] },
    '[Cancellation:ManageLink]': { description: 'Link to the course management page with the applications', example: 'https://edu.opencampus.sh/manage/course/123', categories: ['cancellationrequest'] }
  },

  // Ticket refunds and cancellations (#2338): REFUND_FAILED_ORGANIZER to the organizers and
  // TICKET_CANCELLED_BUYER_NOTICE to a buyer. [User:*] is the recipient. An applicant whose paid
  // application ended (#2374) gets the amount only, next to the enrollment variables.
  REFUND: {
    '[Refund:BuyerName]': { description: 'Who bought and paid for the Ticket', example: 'Bea Buyer', categories: ['refund'] },
    '[Refund:BuyerEmail]': { description: 'The buyer\'s email address', example: 'bea@beispiel.de', categories: ['refund'] },
    '[Refund:ParticipantName]': { description: 'Whose Ticket it is', example: 'Gabi Guest', categories: ['refund'] },
    '[Refund:Amount]': { description: 'The amount to refund, with currency', example: '49,00 €', categories: ['refund', 'applicationrefund'] },
    '[Refund:FailureReason]': { description: 'Why Stripe could not refund, as Stripe gives it', example: 'expired_or_canceled_card', categories: ['refund'] },
    '[Refund:ManageLink]': { description: 'Link to the course management page with the applications', example: 'https://edu.opencampus.sh/manage/course/123', categories: ['refund'] },
    '[CreditNote:Number]': { description: 'Number of the credit note (Gutschrift) for a refund', example: 'OC-0001-CN-01', categories: ['refund'] },
    '[CreditNote:PdfUrl]': { description: 'Link to the credit note PDF', example: 'https://pay.stripe.com/credit_notes/example/pdf', categories: ['refund'] }
  },

  // A whole Ticket order (#2358): TICKET_ORDER_CONFIRMED to the buyer, who is [User:*].
  TICKET_ORDER: {
    '[Order:CreatedAt]': { description: 'Date of the order (formatted)', example: '10. Januar 2026', categories: ['ticketorder', 'orderrevoked'] },
    '[Order:TicketList]': { description: 'Bulleted list of every ticket: person, ticket type, extras and price', example: '<ul><li>Ada Beispiel: Regulär, Abendessen – 64,50 €</li></ul>', categories: ['ticketorder'] },
    '[Order:TotalCost]': { description: 'What the whole order cost, without currency; [#if:OrderPaid] is kept only when it cost something', example: '113,50', categories: ['ticketorder'] }
  },

  // A buyer withdrew from the contract (#2358): ORDER_REVOKED to the buyer, who is [User:*].
  ORDER_REVOKED: {
    '[Revocation:OrderNumber]': { description: 'Number of the order that was withdrawn from', example: '4711', categories: ['orderrevoked'] },
    '[Revocation:Email]': { description: 'Where the receipt goes: the email address of the buyer', example: 'bea@beispiel.de', categories: ['orderrevoked'] },
    '[Revocation:ReceivedAt]': { description: 'Date and time the withdrawal arrived, which the law requires in the receipt', example: '12. Januar 2026 um 14:05 Uhr (Berlin)', categories: ['orderrevoked'] }
  },

  // Undecided paid applications (#2357): UNDECIDED_APPLICATIONS_REMINDER to the organizers.
  // [User:*] is the organizer. Blocks: [#if:BeforeStart] (a first Session is set, the rest are
  // declined on its day) and [#if:NoSessionDate].
  UNDECIDED_APPLICATIONS: {
    '[Applications:UndecidedCount]': { description: 'How many paid applications nobody has decided on yet', example: '3', categories: ['undecidedapplications'] },
    '[Applications:DeclineDate]': { description: 'Day of the first Session, when the rest are declined and refunded', example: '20.01.2027', categories: ['undecidedapplications'] },
    '[Applications:ManageLink]': { description: 'Link to the course management page with the applications', example: 'https://edu.opencampus.sh/manage/course/123', categories: ['undecidedapplications'] }
  }
};

/**
 * Get all available variables for a specific category
 * @param {string} category - Category to filter by ('enrollment', 'session', 'general')
 * @returns {Object} Object with variable keys and their metadata
 */
export function getVariablesByCategory(category) {
  const result = {};
  
  Object.values(EMAIL_VARIABLES).forEach(categoryObj => {
    Object.entries(categoryObj).forEach(([key, metadata]) => {
      if (metadata.categories.includes(category)) {
        result[key] = metadata;
      }
    });
  });
  
  return result;
}

/**
 * Get all variable keys as a flat array
 * @returns {string[]} Array of all variable keys
 */
export function getAllVariableKeys() {
  const keys = [];
  
  Object.values(EMAIL_VARIABLES).forEach(categoryObj => {
    keys.push(...Object.keys(categoryObj));
  });
  
  return keys;
}

/**
 * Validate that a template only uses known variables
 * @param {string} template - Template content to validate
 * @returns {Object} { valid: boolean, unknownVariables: string[] }
 */
export function validateTemplate(template) {
  const knownVariables = getAllVariableKeys();
  const usedVariables = template.match(/\[[\w:-]+\]/g) || [];
  const unknownVariables = usedVariables.filter(variable => 
    !knownVariables.includes(variable)
  );
  
  return {
    valid: unknownVariables.length === 0,
    unknownVariables
  };
}

/**
 * Creates a variable replacement function with standardized date formatting
 * @param {Object} data - Data object containing the values for replacement
 * @param {Function} formatDate - Date formatting function
 * @returns {Function} Function that performs variable replacement. Accepts an
 *   options object as second argument: pass `{ html: false }` for plain-text
 *   targets such as the mail subject, where HTML entities would show up
 *   literally instead of being rendered.
 */
/**
 * The session's locations joined with " / ". In HTML a meeting link becomes a
 * clickable link; everything is escaped since addresses are instructor input.
 */
function formatSessionLocation(locations, isHtml) {
  if (!Array.isArray(locations) || locations.length === 0) return '';
  return locations
    .map((location) => {
      if (!isHtml) return String(location);
      const escaped = escapeHtml(location);
      return /^https?:\/\/\S+$/i.test(String(location).trim()) ? `<a href="${escaped}">${escaped}</a>` : escaped;
    })
    .join(' / ');
}

/**
 * A bulleted list of places, one item each even for a single place, so the
 * mail reads the same whatever changed. Escaped, since venues are user input.
 */
function formatLocationList(locations, isHtml) {
  if (!Array.isArray(locations) || locations.length === 0) return '';
  if (!isHtml) return locations.join(', ');
  return `<ul>${locations.map((location) => `<li>${escapeHtml(location)}</li>`).join('')}</ul>`;
}

export function createVariableReplacer(data, formatDate) {
  return function replaceVariables(text, options = {}) {
    if (!text) return text;
    
    // Subjects are plain text: escaping there would render "&amp;" literally.
    const isHtml = options.html !== false;
    const escape = isHtml ? escapeHtml : (value) => (value == null ? '' : String(value));
    
    let result = text;

    // When and where (enrollment mails). Their [#if:...] blocks are resolved
    // first, and only these: other blocks belong to other steps.
    if (data.courseSchedule) {
      const schedule = data.courseSchedule;
      result = applyConditionalBlocks(result, {
        CourseDateTime: !!schedule.dateTime,
        CourseLocation: schedule.locationList?.length > 0,
        Online: !!schedule.online,
        Calendar: !!schedule.calendarAttached,
      }, { onlyFlags: true });
    }
    result = result
      .replaceAll('[Course:DateTime]', data.courseSchedule?.dateTime || '')
      .replaceAll('[Course:LocationList]', formatLocationList(data.courseSchedule?.locationList, isHtml));
    
    // User variables - always attempt replacement
    // Escape user-supplied personal data to prevent XSS
    const firstName = escape(data.user?.firstName || '');
    const lastName = escape(data.user?.lastName || '');
    // [User:Firstname] is a typo several seeded templates carried for years;
    // course-specific copies of them still do, so it is honoured as an alias.
    result = result
      .replaceAll('[User:FirstName]', firstName)
      .replaceAll('[User:Firstname]', firstName)
      .replaceAll('[User:LastName]', lastName);
    
    // Course variables - always attempt replacement  
    result = result
      .replaceAll('[Enrollment:CourseId--Course:Name]', escape(data.course?.title || ''))
      .replaceAll('[Course:StartTime]', data.course?.startTime ? formatDate(data.course.startTime) : 'TBD')
      .replaceAll('[Course:EndTime]', data.course?.endTime ? formatDate(data.course.endTime) : 'TBD');
    
    // What the Ticket cost (cents to euros with 2 decimal places). The variable keeps the name
    // stored templates use.
    const ticketPrice = data.ticketPrice ?? 0;
    result = result.replaceAll('[Course:BasePrice]', (ticketPrice / 100).toFixed(2).replace('.', ','));
    
    // Who bought the Ticket (#2337): a name the buyer typed into their account.
    const buyerName = [data.orderBuyer?.firstName, data.orderBuyer?.lastName].filter(Boolean).join(' ');
    result = result.replaceAll('[Order:BuyerName]', escape(buyerName));

    // Ticket refunds and cancellations (#2338). The names and Stripe's reason are not ours, so
    // they are escaped like any personal data.
    if (data.refund) {
      result = applyConditionalBlocks(result, { RefundAfterDebit: !!data.refund.afterDebit }, { onlyFlags: true })
        .replaceAll('[Refund:BuyerName]', escape(data.refund.buyerName || ''))
        .replaceAll('[Refund:BuyerEmail]', escape(data.refund.buyerEmail || ''))
        .replaceAll('[Refund:ParticipantName]', escape(data.refund.participantName || ''))
        .replaceAll('[Refund:Amount]', escape(data.refund.amount || ''))
        .replaceAll('[Refund:FailureReason]', escape(data.refund.failureReason || ''))
        .replaceAll('[Refund:ManageLink]', data.refund.manageLink || '')
        .replaceAll('[CreditNote:Number]', escape(data.refund.creditNoteNumber || ''))
        .replaceAll('[CreditNote:PdfUrl]', data.refund.creditNotePdfUrl || '');
    }

    // A whole Ticket order (#2358), to its buyer. The names are what the buyer typed.
    if (data.ticketOrder) {
      const { createdAt, tickets, total } = data.ticketOrder;
      const euros = (cents) => (cents / 100).toFixed(2).replace('.', ',');
      const lines = tickets.map(({ name, options, price }) => escape(`${name}: ${options.join(', ')} – ${euros(price)} €`));
      result = applyConditionalBlocks(result, { OrderPaid: total > 0 }, { onlyFlags: true })
        .replaceAll('[Order:CreatedAt]', formatDate(createdAt))
        .replaceAll('[Order:TotalCost]', euros(total))
        .replaceAll('[Order:TicketList]', isHtml ? `<ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul>` : lines.join('; '));
    }

    // The receipt of a withdrawal from the contract (#2358), to its buyer.
    if (data.revocation) {
      result = result
        .replaceAll('[Order:CreatedAt]', data.revocation.orderedAt)
        .replaceAll('[Revocation:OrderNumber]', String(data.revocation.orderNumber))
        .replaceAll('[Revocation:Email]', escape(data.user?.email || ''))
        .replaceAll('[Revocation:ReceivedAt]', data.revocation.receivedAt);
    }

    // Undecided paid applications (#2357), to the organizers. Without a decline date the course
    // has no Session, and nothing is declined by itself.
    if (data.applications) {
      result = applyConditionalBlocks(
        result,
        { BeforeStart: !!data.applications.declineDate, NoSessionDate: !data.applications.declineDate },
        { onlyFlags: true }
      )
        .replaceAll('[Applications:UndecidedCount]', String(data.applications.undecidedCount ?? 0))
        .replaceAll('[Applications:DeclineDate]', data.applications.declineDate || '')
        .replaceAll('[Applications:ManageLink]', data.applications.manageLink || '');
    }

    // Enrollment variables - always attempt replacement
    result = result
      .replaceAll('[Enrollment:CreatedAt]', data.enrollment?.created_at ? formatDate(data.enrollment.created_at) : '')
      .replaceAll('[Enrollment:ExpirationDate]', 
        data.enrollment?.invitationExpirationDate ? 
          formatDate(data.enrollment.invitationExpirationDate) : 'TBD'
      )
      .replaceAll('[Enrollment:CourseLink]',
        data.courseLink || `${config.frontendUrl()}/course/${data.course?.id || ''}`
      )
      .replaceAll('[Enrollment:CertificateLink]',
        data.certificateLink || data.courseLink || `${config.frontendUrl()}/course/${data.course?.id || ''}`
      );
    
    // Build addons HTML list (escape user-controlled strings to prevent XSS)
    let addonsHtml = '';
    const ticketAddons = data.ticketAddons ?? [];
    if (ticketAddons.length > 0) {
      const addonLines = ticketAddons.map((addon) => {
        const description = escape(addon.name || 'Zusatzleistung / Add-on');
        const formattedPrice = ((addon.priceAtPurchase ?? 0) / 100).toFixed(2).replace('.', ',');
        return `– ${description}: ${formattedPrice} €`;
      });
      addonsHtml = (isHtml ? '<strong>Add-ons:</strong>\n' : 'Add-ons:\n') + addonLines.join('\n');
    }
    result = result.replaceAll('[Enrollment:Addons]', addonsHtml);
    
    // Calculate and format total cost (Ticket + all its add-ons)
    const addonsTotal = ticketAddons.reduce((sum, addon) => sum + (addon.priceAtPurchase || 0), 0);
    const totalCost = data.totalCost ?? ticketPrice + addonsTotal;
    const formattedTotalCost = (totalCost / 100).toFixed(2).replace('.', ',');
    result = result.replaceAll('[Enrollment:TotalCost]', formattedTotalCost);
    
    // Review feedback: a labelled block when the instructor left a comment,
    // nothing at all otherwise, so templates never show an empty heading.
    // The label carries both languages because a template body holds both.
    const reviewComment = (data.project?.ratingComment || '').trim();
    let reviewCommentBlock = '';
    if (reviewComment) {
      reviewCommentBlock = isHtml
        ? `<p><strong>Kommentar der Kursleitung / Instructor comment:</strong><br>${escapeHtml(reviewComment).replaceAll('\n', '<br>')}</p>`
        : reviewComment.replace(/\s+/g, ' ');
    }

    // Submission deadline: a labelled block when a deadline resolves, nothing at
    // all otherwise — same reasoning as the review comment above, so a template
    // never shows a dangling "Abgabefrist:" line. Date-only, like the field.
    const deadlineDate = formatSubmissionDeadlineForEmail(data.project?.submissionDeadline);
    let submissionDeadlineBlock = '';
    if (deadlineDate) {
      submissionDeadlineBlock = isHtml
        ? `<p><strong>Abgabefrist / Submission deadline:</strong> ${deadlineDate}</p>`
        : `Abgabefrist / Submission deadline: ${deadlineDate}`;
    }

    // Project variables - always attempt replacement (escape user-controlled strings)
    // ReviewComment is substituted last: it carries instructor-authored text,
    // which must not be rescanned for the placeholders replaced above.
    result = result
      .replaceAll('[Project:Title]', escape(data.project?.title || ''))
      .replaceAll('[Project:Link]',
        data.projectLink || `${config.frontendUrl()}/project/${data.project?.id || ''}`
      )
      .replaceAll('[Project:ApplicantName]', escape(data.applicantName || ''))
      .replaceAll('[Project:CourseTitle]', escape(data.projectCourseTitle || ''))
      .replaceAll('[Project:SubmissionDeadline]', submissionDeadlineBlock)
      .replaceAll('[Project:ReviewComment]', reviewCommentBlock);

    // Organization variables. [Organization:Name] is shared with the job board
    // mails, which substitute it in their own replacers; this branch serves the
    // organization-claim mails, which go through queueEmail.
    result = result.replaceAll('[Organization:Name]', escape(data.organization?.name || ''));

    // Organization-claim variables. The claimer's name and address are
    // user-supplied, so they are escaped like any other personal data.
    result = result
      .replaceAll('[OrganizationClaim:UserName]', escape(data.organizationClaim?.userName || ''))
      .replaceAll('[OrganizationClaim:UserEmail]', escape(data.organizationClaim?.userEmail || ''))
      .replaceAll('[OrganizationClaim:Verification]', escape(data.organizationClaim?.verification || ''))
      .replaceAll('[OrganizationClaim:AdminUrl]', data.organizationClaim?.adminUrl || '')
      .replaceAll('[OrganizationClaim:ContactEmail]', escape(data.organizationClaim?.contactEmail || ''));

    // System links - always attempt replacement
    const portalUrl = data.portalUrl || config.frontendUrl();
    result = result
      .replaceAll('[System:PortalUrl]', portalUrl)
      .replaceAll('[System:PrivacyPolicyLink]', `${portalUrl}/privacy`)
      // In full: buyers get the terms in text form, which a link to a page that changes is not. Before
      // them, what § 6 leaves to the order: whether it can be withdrawn from.
      .replaceAll('[System:Terms]', isHtml ? withdrawalNoteHtml(data.order, portalUrl) + termsHtml('de', `${portalUrl}/privacy`) : '');

    // Session variables (for reminders) - always attempt replacement
    result = result
      .replaceAll('[Session:Title]', escape(data.session?.title || ''))
      .replaceAll('[Session:StartDateTime]', data.session?.startDateTime || '')
      .replaceAll('[Session:EndDateTime]', data.session?.endDateTime || '')
      .replaceAll('[Session:PreviousDateTimeRange]', data.session?.previousDateTimeRange || '')
      .replaceAll('[Session:DateTimeRange]', data.session?.dateTimeRange || '')
      .replaceAll('[Session:PreviousLocationList]', formatLocationList(data.session?.previousLocationList, isHtml))
      .replaceAll('[Session:LocationList]', formatLocationList(data.session?.locationList, isHtml))
      .replaceAll('[Session:Location]', formatSessionLocation(data.session?.location, isHtml))
      .replaceAll('[Session:Duration]', data.session?.duration || '')
      .replaceAll('[Session:ReminderText]', data.session?.reminderText || 'is starting soon')
      .replaceAll('[Session:ReminderTime]', data.session?.reminderTime || 'soon');

    // Event Announcement variables
    result = result.replaceAll('[EventAnnouncement:DraftsLink]', data.eventAnnouncement?.draftsLink || '');
    // Built from Event data (places), so escaped; one line per change.
    const correctionText = data.eventAnnouncement?.correctionText || '';
    result = result.replaceAll(
      '[EventAnnouncement:CorrectionText]',
      isHtml ? escapeHtml(correctionText).replaceAll('\n', '<br>') : correctionText.replace(/\s*\n\s*/g, ' ')
    );

    // Cancellation request variables. The reason is participant-authored text,
    // so it is substituted last - never rescanned for the placeholders above -
    // and as a labelled block that disappears when no reason was given.
    const cancellationReason = (data.cancellation?.reason || '').trim();
    let cancellationReasonBlock = '';
    if (cancellationReason) {
      cancellationReasonBlock = isHtml
        ? `<p><strong>Begründung / Reason:</strong><br>${escapeHtml(cancellationReason).replaceAll('\n', '<br>')}</p>`
        : cancellationReason.replace(/\s+/g, ' ');
    }
    result = result
      .replaceAll('[Cancellation:ParticipantName]', escape(data.cancellation?.participantName || ''))
      .replaceAll('[Cancellation:ParticipantEmail]', escape(data.cancellation?.participantEmail || ''))
      .replaceAll('[Cancellation:RequestedAt]', data.cancellation?.requestedAt ? formatDate(data.cancellation.requestedAt) : '')
      .replaceAll('[Cancellation:ManageLink]', data.cancellation?.manageLink || '')
      .replaceAll('[Cancellation:Reason]', cancellationReasonBlock);
    
    return result;
  };
}

/**
 * Convenience function for enrollment emails
 * @param {Object} enrollmentDetails - Enrollment data from GraphQL (a Ticket's prices come from withTicketPrices)
 * @param {Function} formatDate - Date formatting function  
 * @param {Object} [options]
 * @param {boolean} [options.calendarAttached] - Whether the mail carries the
 *   course's .ics file; sets the [#if:Calendar] block
 * @param {{ amount: string, afterDebit: boolean }} [options.refund] - What goes back when a paid
 *   application ends; `afterDebit` sets the [#if:RefundAfterDebit] block
 * @param {number | null} [options.totalCost] - Cents for [Enrollment:TotalCost] when what was paid
 *   is known, instead of the sum of the Ticket and its add-ons
 * @returns {Function} Variable replacement function
 */
export function createEnrollmentVariableReplacer(enrollmentDetails, formatDate, { calendarAttached = false, refund = null, totalCost = null } = {}) {
  const courseLink = `${config.frontendUrl()}/course/${enrollmentDetails.Course.id}`;
  // An invitation can only be accepted when logged in; logged out, the course page offers to apply
  // instead. force_login sends a logged-out recipient through the login first (withAuthRedirect).
  // Guests have no account to log in with.
  const forceLogin = enrollmentDetails.status === 'INVITED' && enrollmentDetails.User?.status !== 'GUEST';
  return createVariableReplacer({
    user: enrollmentDetails.User,
    course: enrollmentDetails.Course,
    enrollment: enrollmentDetails,
    ticketPrice: enrollmentDetails.ticketPrice,
    ticketAddons: enrollmentDetails.ticketAddons,
    orderBuyer: enrollmentDetails.Order?.User ?? null,
    order: enrollmentDetails.Order ?? null,
    refund,
    totalCost,
    courseLink: forceLogin ? `${courseLink}?force_login=true` : courseLink,
    certificateLink: enrollmentDetails.certificateLink || null,
    courseSchedule: { ...describeCourseSchedule(enrollmentDetails.Course), calendarAttached }
  }, formatDate);
}

/**
 * Convenience function for the StuJo organization-claim emails
 * @param {Object} organization - Organization data ({ name })
 * @param {Object} claim - Claim data ({ userName, userEmail, verification, adminUrl, contactEmail })
 * @returns {Function} Variable replacement function
 */
export function createOrganizationClaimVariableReplacer(organization, claim) {
  return createVariableReplacer({
    organization,
    organizationClaim: claim,
  });
}

/**
 * Convenience function for the cancellation request emails
 * @param {Object} recipientUser - Recipient ({ firstName, lastName }): an organizer, or the participant
 * @param {Object} course - Course data ({ id, title })
 * @param {Object} cancellation - ({ participantName, participantEmail, requestedAt, reason, manageLink })
 * @param {Function} formatDate - Date formatting function
 * @returns {Function} Variable replacement function
 */
export function createCancellationRequestVariableReplacer(recipientUser, course, cancellation, formatDate) {
  return createVariableReplacer({
    user: recipientUser,
    course,
    cancellation,
  }, formatDate);
}

/**
 * Convenience function for the Ticket refund mails
 * @param {Object} recipientUser - Recipient ({ firstName, lastName }): an organizer, or the buyer
 * @param {Object} course - Course data ({ id, title })
 * @param {Object} refund - ({ buyerName, buyerEmail, participantName, amount, failureReason, manageLink,
 *   creditNoteNumber, creditNotePdfUrl }), amount formatted
 * @returns {Function} Variable replacement function
 */
export function createRefundVariableReplacer(recipientUser, course, refund) {
  return createVariableReplacer({ user: recipientUser, course, refund }, (value) => value);
}

/**
 * Convenience function for the mail about a whole Ticket order
 * @param {Object} buyer - Recipient ({ firstName, lastName })
 * @param {Object} course - Course data with its Sessions
 * @param {{ createdAt: string, tickets: Array<{ name: string, options: string[], price: number }>, total: number }} ticketOrder - prices in cents
 * @param {{ rightOfWithdrawal?: boolean | null, earlyStartAcceptedAt?: string | null }} order - what [System:Terms] says about withdrawing
 * @param {Function} formatDate - Date formatting function
 * @returns {Function} Variable replacement function
 */
export function createTicketOrderVariableReplacer(buyer, course, ticketOrder, order, formatDate) {
  return createVariableReplacer({ user: buyer, course, ticketOrder, order, courseSchedule: describeCourseSchedule(course) }, formatDate);
}

/**
 * Convenience function for the receipt of a withdrawal from the contract (Widerruf)
 * @param {Object} buyer - Recipient ({ firstName, lastName, email })
 * @param {Object} course - Course data ({ id, title })
 * @param {{ orderNumber: number, orderedAt: string, receivedAt: string }} revocation - dates formatted
 * @returns {Function} Variable replacement function
 */
export function createOrderRevokedVariableReplacer(buyer, course, revocation) {
  return createVariableReplacer({ user: buyer, course, revocation }, (value) => value);
}

/**
 * Convenience function for session reminder emails
 * @param {Object} session - Session data
 * @param {Object} enrollment - Enrollment data with User info
 * @param {Object} sessionData - Additional session data (duration, reminderText, etc.)
 * @returns {Function} Variable replacement function
 */
export function createSessionVariableReplacer(session, enrollment, sessionData = {}) {
  return createVariableReplacer({
    user: enrollment.User,
    course: session.Course,
    session: {
      title: session.title,
      startDateTime: sessionData.startDateTime,
      duration: sessionData.duration,
      reminderText: sessionData.reminderText,
      reminderTime: sessionData.reminderTime
    },
    courseLink: `${config.frontendUrl()}/course/${session.Course.id}`
  });
}

/**
 * Convenience function for project lifecycle emails
 * @param {Object} project - Project data ({ id, title })
 * @param {Object} recipientUser - Recipient user ({ firstName, lastName, email })
 * @param {Object} [extra] - Optional extra values ({ applicantName, courseId,
 *   courseTitle, linkTarget })
 * @param {'manage'|'course'|'project'} [extra.linkTarget] - Where [Project:Link]
 *   points: 'manage' is the course management projects section (instructors
 *   and mentors act there), 'course' the participants' projects section on
 *   the course page (the team acts there while the course runs), 'project'
 *   (default) the project page, which stays reachable after the course.
 * @returns {Function} Variable replacement function
 */
export function createProjectVariableReplacer(project, recipientUser, extra = {}) {
  const baseUrl = config.frontendUrl();
  let projectLink = `${baseUrl}/project/${project?.id || ''}`;
  if (extra.courseId && extra.linkTarget === 'manage') {
    projectLink = `${baseUrl}/manage/course/${extra.courseId}#projects`;
  } else if (extra.courseId && extra.linkTarget === 'course') {
    projectLink = `${baseUrl}/course/${extra.courseId}#projects`;
  }
  return createVariableReplacer({
    user: recipientUser,
    project,
    projectLink,
    applicantName: extra.applicantName || '',
    projectCourseTitle: extra.courseTitle || ''
  });
}

/**
 * Generate documentation for available variables
 * @param {string} category - Optional category filter
 * @returns {string} Markdown documentation
 */
export function generateVariableDocumentation(category = null) {
  const variables = category ? getVariablesByCategory(category) : getAllVariableKeys();
  const variableList = category ? variables : EMAIL_VARIABLES;
  
  let doc = '# Email Template Variables\n\n';
  
  if (category) {
    doc += `Variables available for **${category}** emails:\n\n`;
    Object.entries(variables).forEach(([key, metadata]) => {
      doc += `- **${key}**: ${metadata.description}\n  - Example: \`${metadata.example}\`\n\n`;
    });
  } else {
    Object.entries(variableList).forEach(([categoryName, categoryVars]) => {
      doc += `## ${categoryName} Variables\n\n`;
      Object.entries(categoryVars).forEach(([key, metadata]) => {
        doc += `- **${key}**: ${metadata.description}\n  - Example: \`${metadata.example}\`\n  - Used in: ${metadata.categories.join(', ')}\n\n`;
      });
    });
  }
  
  return doc;
} 