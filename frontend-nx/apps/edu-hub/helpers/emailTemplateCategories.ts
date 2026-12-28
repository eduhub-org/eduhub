/**
 * Categorization of email template types for the grouped template list on
 * the settings emails page. New trigger types (e.g. project notifications)
 * get a category here; anything unmapped falls back to 'other' so it never
 * disappears from the UI.
 */
export type EmailTemplateCategory =
  | 'application'
  | 'projects'
  | 'sessions'
  | 'jobboard'
  | 'system'
  | 'other';

/** Categories shown as tabs, in display order ('other' is appended only when present). */
export const EMAIL_TEMPLATE_CATEGORIES: EmailTemplateCategory[] = [
  'application',
  'projects',
  'sessions',
  'jobboard',
  'system',
];

/** Categories that exist in the taxonomy but have no live trigger types yet. */
export const UPCOMING_EMAIL_TEMPLATE_CATEGORIES: EmailTemplateCategory[] = [];

const CATEGORY_BY_TYPE: Record<string, EmailTemplateCategory> = {
  // Application process (enrollment lifecycle)
  APPLICATION_RECEIVED: 'application',
  APPLICATION_RECEIVED_PAID: 'application',
  APPLICATION_CONFIRMED: 'application',
  APPLICATION_DECLINED_PAID: 'application',
  APPLICATION_WITHDRAWN_PAID: 'application',
  INVITE: 'application',
  DECLINE: 'application',
  REGISTRATION_CONFIRMED: 'application',
  REGISTRATION_CONFIRMED_PAID: 'application',
  WAITLIST_NOTICE: 'application',
  WAITLIST_PROMOTED: 'application',
  WAITLIST_CONFIRMED: 'application',
  WAITLIST_PROMOTED_PAYMENT: 'application',
  INVITATION_EXPIRING_SOON_PAYMENT: 'application',
  INVITATION_DECLINED_ORGANIZER: 'application',
  INVITATION_EXPIRING_SOON: 'application',
  INVITATION_EXPIRED: 'application',
  ENROLLMENT_CANCELLED: 'application',
  ENROLLMENT_ABORTED: 'application',
  PAYMENT_RECEIPT: 'application',
  CANCELLATION_REQUEST_ORGANIZER: 'application',
  CANCELLATION_REQUEST_CONFIRMATION: 'application',
  GUEST_ENROLLED_BY_ORGANIZER: 'application',
  TICKET_BOUGHT_FOR_YOU: 'application',
  TICKET_ORDER_CONFIRMED: 'application',
  ORDER_REVOKED: 'application',
  TICKET_CANCELLED_BUYER_NOTICE: 'application',
  TICKET_PAYMENT_FAILED: 'application',
  REFUND_FAILED_ORGANIZER: 'application',
  CREDIT_NOTE_ISSUED: 'application',
  CREDIT_NOTE_FAILED_ORGANIZER: 'application',
  TICKET_HOLDER_DELETED_ORGANIZER: 'application',
  UNDECIDED_APPLICATIONS_REMINDER: 'application',
  // End of the enrollment lifecycle: certificates signal course completion
  CERTIFICATE_ACHIEVEMENT_READY: 'application',
  CERTIFICATE_ATTENDANCE_READY: 'application',
  // Project notifications
  PROJECT_JOIN_REQUESTED: 'projects',
  PROJECT_REVIEW_REQUESTED: 'projects',
  PROJECT_JOIN_ACCEPTED: 'projects',
  PROJECT_JOIN_DECLINED: 'projects',
  PROJECT_AUTHOR_EXCLUDED: 'projects',
  PROJECT_TEAM_CONFIRMED: 'projects',
  PROJECT_SUBMITTED: 'projects',
  PROJECT_SENT_BACK: 'projects',
  PROJECT_APPROVED: 'projects',
  PROJECT_REJECTED: 'projects',
  PROJECT_DEADLINE_REMINDER: 'projects',
  // Session reminders and changes
  SESSION_REMINDER: 'sessions',
  SESSION_RESCHEDULED: 'sessions',
  SESSION_LOCATION_CHANGED: 'sessions',
  COURSE_CONTINUATION_INQUIRY: 'sessions',
  // System / account
  USER_CREATED: 'system',
  ORGANIZER_ADDED: 'system',
  SESSION_SPEAKER_ADDED: 'system',
  INSTRUCTOR_CERTIFICATE_READY: 'system',
  // StuJo job board (the postings are sold through the same platform, but the
  // mails go to employers rather than participants)
  JOB_POSTING_PUBLISHED: 'jobboard',
  JOB_POSTING_EXPIRED: 'jobboard',
  JOB_POSTING_ADMIN_NOTICE: 'jobboard',
  JOB_POSTING_PAYMENT_FAILED: 'jobboard',
  JOB_POSTING_INVOICE: 'jobboard',
  JOB_ALERT: 'jobboard',
  JOB_ORGANIZATION_CLAIMED: 'jobboard',
  JOB_ORGANIZATION_ACCESS_REQUEST: 'jobboard',
};

export const getEmailTemplateCategory = (type: string): EmailTemplateCategory =>
  CATEGORY_BY_TYPE[type] ?? 'other';
