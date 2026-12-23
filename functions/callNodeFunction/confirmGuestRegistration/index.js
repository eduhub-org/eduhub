import { gql } from 'graphql-request';
import {
  GUEST_ALLOWED_REGISTRATION_TYPES,
  buildManageToken,
  findUsersByEmail,
  markConfirmTokenUsed,
  resolveConfirmToken,
} from '../lib/guestRegistration.js';
import { createHasuraClient } from '../lib/hasura.js';

/**
 * Redeems a guest double opt-in link.
 *
 * This is where the registration actually comes into existence. Inserting the
 * `CourseEnrollment` fires the existing `send_enrollment_status_email` trigger,
 * so the guest gets the ordinary REGISTRATION_CONFIRMED mail - and from then on
 * every session reminder, reschedule notice and cancellation reaches them
 * through the same pipeline every other participant uses. No guest-specific
 * mail plumbing exists, by design.
 */

const GET_COURSE = gql`
  query GetConfirmCourse($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      id
      title
      published
      guestRegistrationEnabled
      registrationType
      sellsTickets
      maxParticipants
      activeParticipantCount
      waitlistCount
      Program {
        published
        type
        organizationId
      }
    }
  }
`;

const FIND_EXISTING_ENROLLMENT = gql`
  query FindConfirmEnrollment($userId: uuid!, $courseId: Int!) {
    CourseEnrollment(
      where: {
        userId: { _eq: $userId }
        courseId: { _eq: $courseId }
        status: { _nin: [CANCELLED, REJECTED, ABORTED] }
      }
      limit: 1
    ) {
      id
    }
  }
`;

const INSERT_ENROLLMENT = gql`
  mutation InsertGuestEnrollment($userId: uuid!, $courseId: Int!, $termsAcceptedAt: timestamptz!) {
    insert_CourseEnrollment_one(
      object: {
        userId: $userId
        courseId: $courseId
        status: REGISTERED
        termsAcceptedAt: $termsAcceptedAt
        motivationLetter: ""
      }
    ) {
      id
    }
  }
`;

const UPDATE_GUEST_ORGANIZATION = gql`
  mutation UpdateGuestOrganization($userId: uuid!, $organizationName: String!) {
    update_User_by_pk(pk_columns: { id: $userId }, _set: { organizationName: $organizationName }) {
      id
    }
  }
`;

/**
 * Marketing consent is only recorded now, once the address has proven to belong
 * to the person using it. Status PENDING hands it to the existing Ghost sync
 * trigger, which runs its own double opt-in and owns the unsubscribe link.
 */
const UPSERT_NEWSLETTER_SUBSCRIPTION = gql`
  mutation UpsertGuestNewsletterSubscription($userId: uuid!, $organizationId: Int!) {
    insert_OrganizationNewsletterSubscription_one(
      object: {
        userId: $userId
        organizationId: $organizationId
        status: "PENDING"
        source: "CHECKBOX"
      }
      on_conflict: {
        constraint: OrganizationNewsletterSubscription_pkey
        update_columns: [status, source]
      }
    ) {
      userId
    }
  }
`;

export default async function confirmGuestRegistration(
  req,
  logger,
  { client: providedClient } = {}
) {
  logger.info('########## Confirm Guest Registration ##########');

  try {
    const rawToken = req.body?.input?.token;
    const client = providedClient ?? createHasuraClient();

    const resolved = await resolveConfirmToken(client, rawToken);
    if (!resolved.ok) {
      return { success: false, messageKey: resolved.messageKey };
    }

    const { token } = resolved;

    // This is configuration validation as well as the credential returned to the
    // guest. Do it before any write: a missing production secret must not create
    // an enrollment and then tell the guest that confirmation failed.
    const manageToken = buildManageToken(token.userId);

    // registerGuestForCourse refuses to start a guest signup for an address that
    // already has an account, but a token stays valid for a week and the account
    // may have been created inside that window. Redeeming it anyway would split
    // this person's registrations across two User rows, so the same guard has to
    // be repeated here, against the address the token was issued to.
    const { account } = await findUsersByEmail(client, token.User?.email ?? '');
    if (account) {
      logger.info(
        `Guest confirmation refused for course ${token.courseId}: the address now has an account`
      );
      return { success: false, messageKey: 'GUEST_ACCOUNT_EXISTS' };
    }

    const courseData = await client.request(GET_COURSE, { courseId: token.courseId });
    const course = courseData?.Course_by_pk;

    // Re-checked rather than trusted from registration time: the token is valid
    // for a week, and the event may have been unpublished, filled, moved to a
    // non-event programme, switched to an approval or paid registration type or
    // given a Ticket since. Every condition registerGuestForCourse enforces has to hold again
    // here, or a week-old token becomes a way to create an enrollment the
    // current settings would refuse.
    //
    // The one deliberate exception is applicationEnd. It governs when a
    // registration may be *started*, and this token proves it was started in
    // time; refusing here would strand anyone who signs up on the last day and
    // opens the mail the next morning.
    if (
      !course ||
      !course.published ||
      !course.Program?.published ||
      !course.guestRegistrationEnabled ||
      course.Program.type !== 'EVENTS' ||
      !GUEST_ALLOWED_REGISTRATION_TYPES.has(course.registrationType) ||
      course.sellsTickets
    ) {
      return { success: false, messageKey: 'COURSE_NOT_AVAILABLE' };
    }

    const existing = await client.request(FIND_EXISTING_ENROLLMENT, {
      userId: token.userId,
      courseId: course.id,
    });

    // An enrollment can already exist while this token is still unused, for
    // example after a duplicate registration attempt. Treat that as success
    // without inserting another row.
    if (existing?.CourseEnrollment?.length) {
      await markConfirmTokenUsed(client, token.id);
      return {
        success: true,
        courseId: course.id,
        courseTitle: course.title,
        manageToken,
        messageKey: 'GUEST_REGISTRATION_ALREADY_CONFIRMED',
      };
    }

    // Free places are reserved for the waitlist: the organizer moves those
    // people up first (course_waitlist_count).
    if (
      course.maxParticipants != null &&
      course.activeParticipantCount != null &&
      course.activeParticipantCount + (course.waitlistCount ?? 0) >= course.maxParticipants
    ) {
      return { success: false, messageKey: 'COURSE_FULL' };
    }

    // Deferred from submission for the same reason as the newsletter consent:
    // only the address owner may change what their participant records show.
    // A blank field on the form never erases an earlier value. Written before
    // the enrollment and the token use, so a failure here leaves the link
    // retryable instead of spending it with the organization unapplied.
    if (token.organizationName && token.organizationName !== token.User?.organizationName) {
      await client.request(UPDATE_GUEST_ORGANIZATION, {
        userId: token.userId,
        organizationName: token.organizationName,
      });
    }

    // Recorded at confirmation rather than at submission: the registration only
    // legally exists once the address is confirmed, so that is when consent to
    // the terms takes effect.
    await client.request(INSERT_ENROLLMENT, {
      userId: token.userId,
      courseId: course.id,
      termsAcceptedAt: new Date().toISOString(),
    });

    await markConfirmTokenUsed(client, token.id);

    if (token.newsletterOptIn && course.Program.organizationId) {
      await client.request(UPSERT_NEWSLETTER_SUBSCRIPTION, {
        userId: token.userId,
        organizationId: course.Program.organizationId,
      });
      logger.info(`Recorded guest newsletter consent for organization ${course.Program.organizationId}`);
    }

    logger.info(`Guest registration confirmed for course ${course.id}`);

    return {
      success: true,
      courseId: course.id,
      courseTitle: course.title,
      manageToken,
      messageKey: 'GUEST_REGISTRATION_CONFIRMED',
    };
  } catch (error) {
    logger.error(`Error in confirmGuestRegistration: ${error.message}`, { error });
    return {
      success: false,
      error: 'Guest registration could not be confirmed.',
      messageKey: 'GUEST_CONFIRMATION_FAILED',
    };
  }
}
