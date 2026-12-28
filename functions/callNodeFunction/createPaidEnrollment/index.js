import { isCourseRegistrationClosed } from '../lib/guestRegistration.js';
import { createHasuraClient } from '../lib/hasura.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';

const normalizeUserId = (value) => String(value ?? '').trim().toLowerCase();

const GET_COURSE_REGISTRATION_TYPE = `
  query GetCourseRegistrationType($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      registrationType
      sellsTickets
    }
  }
`;

// IMPORTANT — on_conflict.update_columns intentionally only contains
// motivationLetter:
//
// - status is a state-machine field. If the user already has a CONFIRMED,
//   paid enrollment and somehow re-triggers this action (stale UI, retried
//   network call, direct API call), upserting it back to APPLIED would
//   silently regress a paid enrollment. Excluding it from update_columns
//   makes this mutation a no-op for the state of an existing row - an
//   invitation (INVITED) keeps its held place while the invited person goes
//   through checkout - and lets the dedicated status workflows remain the
//   single source of truth. Payment state lives on the Invoice rows.
// - termsAcceptedAt is excluded because terms are accepted later in the
//   UI (summary step before Stripe checkout) and recorded by a dedicated
//   mutation; excluding it here guarantees that a retry of
//   createPaidEnrollment cannot clear a previously recorded
//   acceptance timestamp.
// - motivationLetter is the only field that may legitimately change on a
//   retry of this same flow.
//
// The `where` keeps a preview enrollment (isTest) out of reach: upserting onto
// it would hand back a hidden row that no mail, count or certificate sees and
// that ending the preview deletes. No row is returned, so this reports
// ENROLLMENT_CREATION_FAILED instead.
const CREATE_ENROLLMENT = `
  mutation CreateEnrollment(
    $courseId: Int!
    $userId: uuid!
    $motivationLetter: String!
    $status: CourseEnrollmentStatus_enum!
  ) {
    insert_CourseEnrollment(
      objects: {
        courseId: $courseId
        userId: $userId
        motivationLetter: $motivationLetter
        status: $status
      }
      on_conflict: {
        constraint: uniqueUserCourse
        update_columns: [motivationLetter]
        where: { isTest: { _eq: false } }
      }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

// A re-registration after the participant cancelled: the upsert above leaves
// the status alone (see there), so a CANCELLED row is moved back to the start
// of the payment flow explicitly. Guarded on CANCELLED so it can never touch a
// row in any other state - above all not a paid one. A cancellation request
// from the earlier participation does not carry over (the guard trigger does
// the same for free courses, but this runs with the admin secret).
const GET_ENROLLMENT_STATE = `
  query GetEnrollmentState($enrollmentId: Int!) {
    CourseEnrollment_by_pk(id: $enrollmentId) {
      status
      Course {
        applicationEnd
      }
    }
  }
`;

const REACTIVATE_CANCELLED_ENROLLMENT = `
  mutation ReactivateCancelledEnrollment($enrollmentId: Int!) {
    update_CourseEnrollment(
      where: { id: { _eq: $enrollmentId }, status: { _eq: CANCELLED } }
      _set: {
        status: APPLIED
        cancellationRequestedAt: null
        cancellationRequestReason: null
      }
    ) {
      affected_rows
    }
  }
`;

/**
 * Creates the enrollment that the base price of a paid course without a Ticket is then paid for
 * (createStripeCheckout). Courses with a Ticket are joined through buyTicket.
 *
 * @param {Object} req - Request object containing body with courseId, userId, motivationLetter
 * @param {Object} logger - Winston logger instance
 * @param {{ client?: { request: Function } }} [deps]
 * @returns {Object} Result with success, enrollmentId, or error
 */
export default async function createPaidEnrollment(req, logger, { client: providedClient } = {}) {
  logger.info("########## Create Paid Enrollment ##########");
  logger.debug(`Request body: ${JSON.stringify(req.body)}`);

  try {
    const sessionUserId = req.body?.session_variables?.['x-hasura-user-id'];
    const {
      courseId,
      userId,
      motivationLetter,
    } = req.body.input || req.body;

    // Validate required inputs
    if (!courseId || !userId) {
      return {
        success: false,
        error: 'Missing required parameters: courseId and userId are required',
        messageKey: 'MISSING_PARAMETERS',
        enrollmentId: null
      };
    }

    if (!sessionUserId) {
      return {
        success: false,
        error: 'Missing authenticated session user',
        messageKey: 'UNAUTHORIZED',
        enrollmentId: null
      };
    }

    const normalizedInputUserId = normalizeUserId(userId);
    const normalizedSessionUserId = normalizeUserId(sessionUserId);

    if (!normalizedInputUserId || !normalizedSessionUserId || normalizedInputUserId !== normalizedSessionUserId) {
      return {
        success: false,
        error: 'User ID mismatch',
        messageKey: 'UNAUTHORIZED',
        enrollmentId: null
      };
    }
    const effectiveUserId = normalizedSessionUserId;

    // Create Hasura GraphQL client
    const client = providedClient ?? createHasuraClient();

    // This action writes with the admin secret, so the guard trigger does not see it.
    const { Course_by_pk: course } = await client.request(GET_COURSE_REGISTRATION_TYPE, { courseId });
    if (course?.sellsTickets || course?.registrationType === APPLICATION_WITH_PAYMENT) {
      return {
        success: false,
        error: 'This course is joined by buying a Ticket',
        messageKey: 'TICKET_REQUIRED',
        enrollmentId: null
      };
    }

    // Create CourseEnrollment with status APPLIED (an existing row keeps its status).
    // termsAcceptedAt is set later, by a separate mutation, when the user
    // explicitly accepts terms in the summary step before Stripe checkout.
    logger.info('Creating enrollment', { courseId, userId: effectiveUserId });

    const enrollmentResult = await client.request(CREATE_ENROLLMENT, {
      courseId,
      userId: effectiveUserId,
      motivationLetter: motivationLetter || '',
      status: 'APPLIED',
    });

    const enrollmentId = enrollmentResult.insert_CourseEnrollment?.returning?.[0]?.id;

    if (!enrollmentId) {
      logger.error('Failed to create enrollment', { courseId, userId: effectiveUserId });
      return {
        success: false,
        error: 'Failed to create enrollment',
        messageKey: 'ENROLLMENT_CREATION_FAILED',
        enrollmentId: null
      };
    }

    logger.info('Enrollment created successfully', { enrollmentId });

    const enrollmentState = await client.request(GET_ENROLLMENT_STATE, { enrollmentId });
    const existing = enrollmentState.CourseEnrollment_by_pk;
    if (existing?.status === 'CANCELLED') {
      // Same deadline as for a free course (course_enrollment_guard_participant_changes);
      // this action runs with the admin secret, so the trigger does not see it.
      if (isCourseRegistrationClosed(existing.Course?.applicationEnd)) {
        return {
          success: false,
          error: 'Registration for this course is closed',
          messageKey: 'REGISTRATION_CLOSED',
          enrollmentId: null
        };
      }
      await client.request(REACTIVATE_CANCELLED_ENROLLMENT, { enrollmentId });
      logger.info('Reactivated cancelled enrollment for re-registration', { enrollmentId });
    }

    return { success: true, enrollmentId, messageKey: 'SUCCESS' };
  } catch (error) {
    logger.error('Error creating paid enrollment', {
      error: error.message,
      stack: error.stack
    });

    return {
      success: false,
      error: error.message || 'Internal server error',
      messageKey: 'INTERNAL_ERROR',
      enrollmentId: null
    };
  }
}
