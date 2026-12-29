import { CourseRegistrationType_enum } from '../__generated__/globalTypes';

interface EditableEmailTemplateCourse {
  registrationType: CourseRegistrationType_enum | null;
  attendanceCertificatePossible?: boolean | null;
  achievementCertificatePossible?: boolean | null;
}

/**
 * Mail template types an offering may customize, reduced to the participant-facing
 * mails that actually go out for its registration type. Everything else (expiry,
 * cancellation, organizer and payment notices) stays a system default that is
 * edited in the settings only. Sending falls back to the default per type
 * (functions/callNodeFunction/lib/queueEmail.js), so a course only needs a row
 * for the types it really changes.
 */
export function getEditableEmailTemplateTypes(course: EditableEmailTemplateCourse): string[] {
  const { registrationType } = course;
  if (registrationType === CourseRegistrationType_enum.EXTERNAL_REGISTRATION) {
    return [];
  }

  let registrationTemplates: string[];
  let hasWaitlist = true;
  switch (registrationType) {
    case CourseRegistrationType_enum.DIRECT_CONFIRMATION:
    case CourseRegistrationType_enum.DIRECT_WITH_INPUT:
      // WAITLIST_CONFIRMED: an organizer moved them up from the waitlist.
      registrationTemplates = ['REGISTRATION_CONFIRMED', 'WAITLIST_CONFIRMED'];
      break;
    case CourseRegistrationType_enum.DIRECT_CONFIRMATION_AND_PAYMENT:
    case CourseRegistrationType_enum.DIRECT_WITH_INPUT_AND_PAYMENT:
      // WAITLIST_PROMOTED_PAYMENT: an organizer invited them from the waitlist to pay for a place.
      registrationTemplates = ['REGISTRATION_CONFIRMED_PAID', 'WAITLIST_PROMOTED_PAYMENT'];
      break;
    case CourseRegistrationType_enum.APPROVAL_WITH_INPUT_AND_PAYMENT:
      // Paid when applying: nobody is invited, and there is no waitlist.
      hasWaitlist = false;
      registrationTemplates = [
        'APPLICATION_RECEIVED',
        'APPLICATION_RECEIVED_PAID',
        // DECLINE is for a free ticket type; the other two announce the refund.
        'DECLINE',
        'APPLICATION_DECLINED_PAID',
        'APPLICATION_WITHDRAWN_PAID',
        'APPLICATION_CONFIRMED',
      ];
      break;
    default:
      // APPROVAL_WITH_INPUT, also the column default when the type is missing
      registrationTemplates = [
        'APPLICATION_RECEIVED',
        'INVITE',
        'WAITLIST_PROMOTED',
        'DECLINE',
        'APPLICATION_CONFIRMED',
      ];
  }

  return [
    ...registrationTemplates,
    ...(hasWaitlist ? ['WAITLIST_NOTICE'] : []),
    'SESSION_REMINDER',
    ...(course.attendanceCertificatePossible ? ['CERTIFICATE_ATTENDANCE_READY'] : []),
    ...(course.achievementCertificatePossible ? ['CERTIFICATE_ACHIEVEMENT_READY'] : []),
  ];
}
