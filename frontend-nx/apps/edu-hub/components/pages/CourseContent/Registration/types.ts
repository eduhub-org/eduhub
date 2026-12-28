import { formatInTimeZone } from 'date-fns-tz';

import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';

export interface RegistrationTypeConfig {
  requiresInput: boolean;
  requiresApproval: boolean;
  requiresPayment: boolean;
  isExternal: boolean;
  isDirect: boolean;
}

export const REGISTRATION_TYPE_CONFIG: Record<CourseRegistrationType_enum, RegistrationTypeConfig> = {
  [CourseRegistrationType_enum.APPROVAL_WITH_INPUT]: {
    requiresInput: true,
    requiresApproval: true,
    requiresPayment: false,
    isExternal: false,
    isDirect: false,
  },
  [CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT]: {
    requiresInput: true,
    requiresApproval: true,
    requiresPayment: true,
    isExternal: false,
    isDirect: false,
  },
  [CourseRegistrationType_enum.EXTERNAL_REGISTRATION]: {
    requiresInput: false,
    requiresApproval: false,
    requiresPayment: false,
    isExternal: true,
    isDirect: false,
  },
  [CourseRegistrationType_enum.DIRECT_WITH_INPUT]: {
    requiresInput: true,
    requiresApproval: false,
    requiresPayment: false,
    isExternal: false,
    isDirect: true,
  },
  [CourseRegistrationType_enum.DIRECT_CONFIRMATION]: {
    requiresInput: false,
    requiresApproval: false,
    requiresPayment: false,
    isExternal: false,
    isDirect: true,
  },
  [CourseRegistrationType_enum.DIRECT_WITH_INPUT_AND_PAYMENT]: {
    requiresInput: true,
    requiresApproval: false,
    requiresPayment: true,
    isExternal: false,
    isDirect: true,
  },
  [CourseRegistrationType_enum.DIRECT_CONFIRMATION_AND_PAYMENT]: {
    requiresInput: false,
    requiresApproval: false,
    requiresPayment: true,
    isExternal: false,
    isDirect: true,
  },
};

export const getRegistrationTypeConfig = (
  registrationType: CourseRegistrationType_enum
): RegistrationTypeConfig => {
  return REGISTRATION_TYPE_CONFIG[registrationType];
};

/** Keep in sync with REGISTRATION_TIME_ZONE in functions/callNodeFunction/guestRegistration.js. */
const REGISTRATION_TIME_ZONE = 'Europe/Berlin';

/**
 * Whether a course has stopped accepting registrations.
 *
 * `applicationEnd` is a date without a time - "last day before applications are
 * closed" - so the deadline day itself is still open and the cut-off is the
 * start of the following day. Which day that is has to be one fixed boundary
 * rather than the visitor's own midnight: comparing against local midnight
 * closed the deadline day a day early for everyone at or west of UTC, and it
 * would disagree with the server-side guard in registerGuestForCourse.
 *
 * The value arrives as a Date pinned to UTC midnight - see the
 * Course.applicationEnd merge in config/apollo.ts - so the calendar day it
 * stands for is read back in UTC.
 *
 * Shared by the registration button and the guest-registration link: they sit on
 * top of each other, so a page that closes one and leaves the other standing
 * contradicts itself.
 */
export const isRegistrationClosed = (applicationEnd: Date, now: Date = new Date()): boolean => {
  // Cannot happen - the column is NOT NULL - but a guard that cannot read its
  // condition should refuse rather than wave the registration through.
  if (!applicationEnd || Number.isNaN(applicationEnd.getTime())) return true;

  const deadlineDay = formatInTimeZone(applicationEnd, 'UTC', 'yyyy-MM-dd');
  const today = formatInTimeZone(now, REGISTRATION_TIME_ZONE, 'yyyy-MM-dd');
  return deadlineDay < today;
};

/**
 * Whether an invitation's last day ("invitationExpirationDate", a date pinned to UTC midnight like
 * applicationEnd) is over, on the same Europe/Berlin day boundary as expire_invitations.
 */
export const isInvitationExpired = (invitationExpirationDate: Date | string | null, now: Date = new Date()): boolean => {
  if (invitationExpirationDate == null) return false;
  return isRegistrationClosed(new Date(invitationExpirationDate), now);
};

/**
 * Places still open to new registrations, or null when the course has no limit.
 *
 * A place that frees up on a full course belongs to the waitlist: the organizer
 * moves someone up from there, so it is not offered to the next visitor. The
 * course reopens only once it has more free places than people waiting. Same
 * rule as the server-side guards (course_enrollment_guard_participant_changes,
 * registerGuestForCourse, confirmGuestRegistration).
 */
export const placesOpenForRegistration = (course: {
  maxParticipants?: number | null;
  activeParticipantCount?: unknown;
  waitlistCount?: unknown;
}): number | null => {
  if (course.maxParticipants == null) return null;
  const taken = Number(course.activeParticipantCount ?? 0) + Number(course.waitlistCount ?? 0);
  return Math.max(0, course.maxParticipants - taken);
};

/**
 * The Formbricks questionnaire an application is made with: the course's own, or its program's.
 * Only applications to free courses have one. Direct registration asks for a text, and everything
 * paid asks its questions on the Ticket (ADR 0015).
 */
export const applicationSurveyUrl = (
  registrationType: CourseRegistrationType_enum,
  course: {
    formbricksEnrollmentSurveyUrl: string | null;
    Program: { defaultFormbricksEnrollmentSurveyUrl: string | null } | null;
  }
): string | null =>
  registrationType === CourseRegistrationType_enum.APPROVAL_WITH_INPUT
    ? course.formbricksEnrollmentSurveyUrl || course.Program?.defaultFormbricksEnrollmentSurveyUrl || null
    : null;

export interface RegistrationFormData {
  motivationLetter?: string;
  paymentMethod?: string;
  acceptTerms?: boolean;
  enrollmentId?: number;  // The enrollment being paid for, created before the checkout
}

export interface RegistrationResult {
  success: boolean;
  enrollmentId?: number;
  paymentUrl?: string;
  error?: string;
} 