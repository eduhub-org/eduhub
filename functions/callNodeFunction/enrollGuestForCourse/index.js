import { gql } from 'graphql-request';
import {
  findUsersByEmail,
  isValidEmail,
  isValidName,
  isValidOrganizationName,
  normalizeEmail,
  normalizeName,
  normalizeOrganizationName,
} from '../lib/guestRegistration.js';
import { ORG_ADMIN_ROLES, isOrgAdminOfCourse } from '../lib/orgAdminScope.js';
import { createHasuraClient } from '../lib/hasura.js';

/**
 * An Organizer enrolls a Guest - someone without an account - directly
 * (ADR 0012).
 *
 * Unlike the public guest form (registerGuestForCourse) there is no double
 * opt-in: the enrollment is CONFIRMED at once. Inserting it fires the existing
 * send_enrollment_status_email trigger, which sends a guest the
 * GUEST_ENROLLED_BY_ORGANIZER information mail (course, date, place, privacy
 * policy, manage link) and an account the ordinary confirmation. Confirming a
 * cancelled enrollment again is an update, which sends the ordinary
 * confirmation, as the guest may have entered their data themself back then.
 * This handler therefore queues no mail and records no newsletter consent.
 *
 * Also unlike the public form, the answer may say that an address already has
 * an account: only the course's Organizers can call this, so it is no
 * membership oracle. And the course's guestRegistrationEnabled switch is not
 * checked - it governs only the public form.
 *
 * Overbooking is allowed, as everywhere organizers add people; the form warns
 * before it submits.
 *
 * The action queries with the admin secret, so authorization lives here.
 */

// Request roles from session_variables (see notifySessionParticipants).
const ALLOWED_ROLES = new Set(['admin', 'instructor', 'instructor_access', ...ORG_ADMIN_ROLES]);

/** Statuses that already hold a place: enrolling again changes nothing. */
const PLACE_HOLDING_STATUSES = new Set(['CONFIRMED', 'REGISTERED', 'COMPLETED']);

const GET_COURSE = gql`
  query GetGuestEnrollmentCourse($courseId: Int!, $userId: uuid!) {
    Course_by_pk(id: $courseId) {
      id
      title
      CourseInstructors(where: { userId: { _eq: $userId } }) {
        courseId
      }
    }
  }
`;

const INSERT_GUEST_USER = gql`
  mutation InsertOrganizerGuestUser(
    $firstName: String!
    $lastName: String!
    $organizationName: String
    $email: String!
  ) {
    insert_User_one(
      object: {
        firstName: $firstName
        lastName: $lastName
        organizationName: $organizationName
        email: $email
        status: GUEST
      }
    ) {
      id
    }
  }
`;

const FIND_ENROLLMENT = gql`
  query FindOrganizerGuestEnrollment($userId: uuid!, $courseId: Int!) {
    CourseEnrollment(where: { userId: { _eq: $userId }, courseId: { _eq: $courseId } }, limit: 1) {
      id
      status
      isTest
    }
  }
`;

// Like the add-participants form's upsert (UPDATE_ENROLLMENT): a cancelled or
// waitlisted row is moved to CONFIRMED, a preview enrollment is never taken
// over, and a place someone already holds is never overwritten.
const UPSERT_ENROLLMENT = gql`
  mutation UpsertOrganizerGuestEnrollment(
    $userId: uuid!
    $courseId: Int!
    $keepStatuses: [CourseEnrollmentStatus_enum!]!
  ) {
    insert_CourseEnrollment(
      objects: {
        userId: $userId
        courseId: $courseId
        status: CONFIRMED
        motivationLetter: "Manually added user."
      }
      on_conflict: {
        constraint: uniqueUserCourse
        update_columns: [status]
        where: { isTest: { _eq: false }, status: { _nin: $keepStatuses } }
      }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

const UNAUTHORIZED = {
  success: false,
  messageKey: 'ENROLL_GUEST_UNAUTHORIZED',
  error: 'Only organizers of this course may enroll guests',
};

async function insertGuestUser(client, logger, values) {
  try {
    const inserted = await client.request(INSERT_GUEST_USER, values);
    return inserted.insert_User_one.id;
  } catch (insertError) {
    // A concurrent request for the same unseen address got there first;
    // User_email_guest_key turns that race into a violation instead of a
    // second guest identity. Continue on the row that won.
    const { guest: raced } = await findUsersByEmail(client, values.email);
    if (!raced) throw insertError;
    logger.info('Guest user was created concurrently; reusing it');
    return raced.id;
  }
}

export default async function enrollGuestForCourse(req, logger, { client: providedClient } = {}) {
  logger.info('########## Enroll Guest For Course ##########');

  const role = req.body?.session_variables?.['x-hasura-role'];
  const callerId = req.body?.session_variables?.['x-hasura-user-id'];
  if (!ALLOWED_ROLES.has(role) || !callerId) return UNAUTHORIZED;

  const input = req.body?.input ?? {};
  const courseId = Number(input.courseId);
  const firstName = normalizeName(input.firstName);
  const lastName = normalizeName(input.lastName);
  const organizationName = normalizeOrganizationName(input.organizationName);
  const email = normalizeEmail(input.email);

  if (!Number.isInteger(courseId) || courseId <= 0) {
    return { success: false, messageKey: 'INVALID_COURSE' };
  }
  if (!isValidName(firstName) || !isValidName(lastName)) {
    return { success: false, messageKey: 'INVALID_NAME' };
  }
  if (!isValidOrganizationName(organizationName)) {
    return { success: false, messageKey: 'INVALID_ORGANIZATION' };
  }
  if (!isValidEmail(email)) {
    return { success: false, messageKey: 'INVALID_EMAIL' };
  }

  try {
    const client = providedClient ?? createHasuraClient();

    const courseData = await client.request(GET_COURSE, { courseId, userId: callerId });
    const course = courseData?.Course_by_pk;
    if (!course) return { success: false, messageKey: 'COURSE_NOT_FOUND' };

    const mayEnroll =
      role === 'admin' ||
      (course.CourseInstructors ?? []).length > 0 ||
      (ORG_ADMIN_ROLES.has(role) && (await isOrgAdminOfCourse(client, callerId, courseId)));
    if (!mayEnroll) {
      logger.warn(`User ${callerId} may not enroll guests in course ${courseId}`);
      return UNAUTHORIZED;
    }

    // Never a second user per address: an account wins over a guest record,
    // and an existing guest record is reused. Existing records are left as
    // they are - the Organizer is not the address owner and may not rename them.
    const { account, guest } = await findUsersByEmail(client, email);
    const existing = account ?? guest;
    const userId =
      existing?.id ?? (await insertGuestUser(client, logger, { firstName, lastName, organizationName, email }));
    const outcome = {
      userId,
      existingAccount: !!account,
      existingGuest: !account && !!guest,
    };

    const enrollmentData = await client.request(FIND_ENROLLMENT, { userId, courseId });
    const enrollment = enrollmentData?.CourseEnrollment?.[0];
    if (enrollment?.isTest) {
      return { success: false, messageKey: 'PREVIEW_ENROLLMENT_CONFLICT', ...outcome };
    }
    if (enrollment && PLACE_HOLDING_STATUSES.has(enrollment.status)) {
      return { success: true, messageKey: 'ALREADY_ENROLLED', ...outcome, alreadyEnrolled: true };
    }

    const upserted = await client.request(UPSERT_ENROLLMENT, {
      userId,
      courseId,
      keepStatuses: [...PLACE_HOLDING_STATUSES],
    });
    if (!upserted?.insert_CourseEnrollment?.affected_rows) {
      // Since the check above, the person took a place themself (e.g. confirmed
      // their own guest registration) or a preview enrollment appeared; the
      // upsert leaves both alone. Say which.
      const now = (await client.request(FIND_ENROLLMENT, { userId, courseId }))?.CourseEnrollment?.[0];
      if (now && !now.isTest && PLACE_HOLDING_STATUSES.has(now.status)) {
        return { success: true, messageKey: 'ALREADY_ENROLLED', ...outcome, alreadyEnrolled: true };
      }
      return { success: false, messageKey: 'PREVIEW_ENROLLMENT_CONFLICT', ...outcome };
    }
    logger.info(`Organizer ${callerId} enrolled user ${userId} in course ${courseId}`);

    let messageKey = 'GUEST_ENROLLED';
    if (outcome.existingAccount) messageKey = 'EXISTING_ACCOUNT_ENROLLED';
    else if (outcome.existingGuest) messageKey = 'EXISTING_GUEST_ENROLLED';
    return { success: true, messageKey, ...outcome, alreadyEnrolled: false };
  } catch (error) {
    logger.error(`Error in enrollGuestForCourse: ${error.message}`, { error });
    return {
      success: false,
      error: 'The guest could not be enrolled.',
      messageKey: 'ENROLL_GUEST_FAILED',
    };
  }
}
