import { gql } from 'graphql-request';
import {
  GUEST_ALLOWED_REGISTRATION_TYPES,
  buildConfirmLink,
  buildCourseLink,
  buildPrivacyPolicyLink,
  GUEST_THROTTLE,
  NO_SUCH_USER_ID,
  classifyGuestThrottle,
  findUsersByEmail,
  isCourseRegistrationClosed,
  isHoneypotTripped,
  isValidEmail,
  isValidName,
  isValidOrganizationName,
  issueConfirmToken,
  normalizeEmail,
  normalizeName,
  normalizeOrganizationName,
} from '../lib/guestRegistration.js';
import { queueGuestMail } from '../lib/queueEmail.js';
import { createHasuraClient } from '../lib/hasura.js';

/**
 * Starts an account-less registration for an event.
 *
 * This is the only unauthenticated write path in EduHub, so nearly all of this
 * file is guard clauses. Two properties matter most:
 *
 *   1. Nothing is registered here. We create at most a GUEST `User` row and a
 *      confirmation token, then email a link. The `CourseEnrollment` appears
 *      only in `confirmGuestRegistration`, so an address someone else typed
 *      never becomes a registration and never receives follow-up mail.
 *
 *   2. The response never varies. Unknown address, existing account, pending
 *      confirmation, already enrolled - all return the same success payload.
 *      A form that answered differently would be a membership oracle for
 *      anybody who can guess an email address.
 */

const GET_COURSE = gql`
  query GetGuestRegistrationCourse($courseId: Int!, $now: timestamptz!) {
    Course_by_pk(id: $courseId) {
      id
      title
      published
      guestRegistrationEnabled
      registrationType
      sellsTickets
      applicationEnd
      maxParticipants
      activeParticipantCount
      waitlistCount
      # Caps the confirmation link (see confirmTokenExpiresAt).
      NextSession: Sessions(
        where: { startDateTime: { _gt: $now } }
        order_by: { startDateTime: asc }
        limit: 1
      ) {
        startDateTime
      }
      Program {
        id
        published
        type
        organizationId
      }
    }
  }
`;

const INSERT_GUEST_USER = gql`
  mutation InsertGuestUser(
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

const UPDATE_GUEST_USER_NAME = gql`
  mutation UpdateGuestUserName($id: uuid!, $firstName: String!, $lastName: String!) {
    update_User_by_pk(
      pk_columns: { id: $id }
      _set: { firstName: $firstName, lastName: $lastName }
    ) {
      id
    }
  }
`;

const FIND_EXISTING_ENROLLMENT = gql`
  query FindGuestEnrollment($userId: uuid!, $courseId: Int!) {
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

/**
 * Volume counters, all over the last hour.
 *
 * Every `MailLog` insert becomes a real Mailgun send, and this endpoint needs no
 * credential, so without these a script could mint unbounded guest rows and aim
 * unbounded mail at addresses of its choosing. The cost is money and, worse,
 * sender-domain reputation: bounces from unverified addresses are what get a
 * domain throttled.
 *
 * Four scopes, narrowest first:
 *   perAddressCourse  keeps one inbox from being bombed over one event
 *   perAddress        backstop across every event for one inbox
 *   perCourse         keeps one event from being used as a mail cannon
 *   global            backstop across every event
 *
 * The narrow counter is per address *and* course on purpose. Repeating a single
 * event is the abuse; signing up for several different events in one sitting is
 * what a person does at an open day, and a flat per-address cap cannot tell them
 * apart -- it silently dropped the fourth event.
 *
 * Hasura CE cannot enforce per-role rate limits (`api_limits` is a Cloud/EE
 * feature and the file is empty), so this is the only layer that can hold.
 */
const COUNT_RECENT = gql`
  query CountRecentGuestRegistrations(
    $userId: uuid!
    $courseId: Int!
    $since: timestamptz!
    $email: String!
  ) {
    # Counted from MailLog rather than from tokens, because the branch this
    # protects issues no token: an address that already has an account has no
    # guest row, so every token-based counter reads zero for it. Without this,
    # GUEST_ALREADY_HAS_ACCOUNT was an unthrottled mail cannon aimed at any
    # address an attacker knows to be registered.
    perAddressMail: MailLog_aggregate(
      where: { to: { _eq: $email }, created_at: { _gt: $since } }
    ) {
      aggregate {
        count
      }
    }
    perAddressCourse: GuestRegistrationToken_aggregate(
      where: {
        userId: { _eq: $userId }
        courseId: { _eq: $courseId }
        created_at: { _gt: $since }
      }
    ) {
      aggregate {
        count
      }
    }
    perAddress: GuestRegistrationToken_aggregate(
      where: { userId: { _eq: $userId }, created_at: { _gt: $since } }
    ) {
      aggregate {
        count
      }
    }
    perCourse: GuestRegistrationToken_aggregate(
      where: { courseId: { _eq: $courseId }, created_at: { _gt: $since } }
    ) {
      aggregate {
        count
      }
    }
    global: User_aggregate(
      where: { status: { _eq: GUEST }, created_at: { _gt: $since } }
    ) {
      aggregate {
        count
      }
    }
  }
`;


/** The single response every caller gets, whatever actually happened. */
const GENERIC_SUCCESS = {
  success: true,
  messageKey: 'GUEST_REGISTRATION_CONFIRMATION_SENT',
};

export default async function registerGuestForCourse(req, logger, { client: providedClient } = {}) {
  logger.info('########## Register Guest For Course ##########');

  try {
    const input = req.body?.input ?? {};
    const courseId = Number(input.courseId);
    const firstName = normalizeName(input.firstName);
    const lastName = normalizeName(input.lastName);
    const organizationName = normalizeOrganizationName(input.organizationName);
    const email = normalizeEmail(input.email);
    const acceptTerms = input.acceptTerms === true;
    const newsletterOptIn = input.newsletterOptIn === true;

    // Honeypot. The form has a matching hidden field, but that check is client
    // side and a script calling this action directly never sees it - so the
    // decisive check has to be here. Answer exactly as we would a person, so an
    // automated submitter learns nothing from the response.
    if (isHoneypotTripped(input.website)) {
      logger.warn(`Guest registration honeypot triggered for course ${courseId}`);
      return GENERIC_SUCCESS;
    }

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
    // Consent to the terms and privacy policy is a precondition, not a
    // preference: without it we have no basis on which to store anything.
    if (!acceptTerms) {
      return { success: false, messageKey: 'TERMS_NOT_ACCEPTED' };
    }

    const client = providedClient ?? createHasuraClient();

    const courseData = await client.request(GET_COURSE, { courseId, now: new Date().toISOString() });
    const course = courseData?.Course_by_pk;

    // Every one of these is a hard no. They are reported plainly because they
    // describe the event, not the person - nothing here leaks about the address.
    if (!course || !course.published || !course.Program?.published) {
      return { success: false, messageKey: 'COURSE_NOT_AVAILABLE' };
    }
    if (!course.guestRegistrationEnabled) {
      return { success: false, messageKey: 'GUEST_REGISTRATION_NOT_ENABLED' };
    }
    if (course.Program.type !== 'EVENTS') {
      return { success: false, messageKey: 'GUEST_REGISTRATION_NOT_ENABLED' };
    }
    if (!GUEST_ALLOWED_REGISTRATION_TYPES.has(course.registrationType)) {
      return { success: false, messageKey: 'GUEST_REGISTRATION_NOT_ENABLED' };
    }
    // A course with a Ticket is joined by buying it, whatever the registration type says about
    // payment: a guest registration would be a free place past its prices and questions.
    if (course.sellsTickets) {
      return { success: false, messageKey: 'GUEST_REGISTRATION_NOT_ENABLED' };
    }
    // The page hides the guest link once the deadline passes, but that check
    // runs in a browser; without this one a script - or a stale tab - could
    // still register after registration closed.
    if (isCourseRegistrationClosed(course.applicationEnd)) {
      return { success: false, messageKey: 'REGISTRATION_PERIOD_ENDED' };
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

    const courseLink = buildCourseLink(course.id);

    // Resolved as two named rows rather than "the first row that came back":
    // an address may legitimately hold both a guest record and the account that
    // later claimed it, and picking between them by row order is how the guard
    // below gets skipped. See findUsersByEmail.
    const { account, guest: existingUser } = await findUsersByEmail(client, email);

    // Volume caps come before every branch that can queue mail, including the
    // existing-account one below. Checked for new addresses as well as known
    // ones: an attacker cycling through fresh addresses is the case that
    // actually costs us mail volume.
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await client.request(COUNT_RECENT, {
      userId: existingUser?.id ?? NO_SUCH_USER_ID,
      courseId: course.id,
      since,
      email,
    });
    const counts = {
      perAddressMail: recent?.perAddressMail?.aggregate?.count ?? 0,
      perAddressCourse: recent?.perAddressCourse?.aggregate?.count ?? 0,
      perAddress: recent?.perAddress?.aggregate?.count ?? 0,
      perCourse: recent?.perCourse?.aggregate?.count ?? 0,
      global: recent?.global?.aggregate?.count ?? 0,
    };

    const throttled = classifyGuestThrottle(counts);
    if (throttled) {
      logger.warn(
        `Guest registration throttled (${throttled}) for course ${course.id} ` +
          `(mail=${counts.perAddressMail}/${GUEST_THROTTLE.perAddressMail}, ` +
          `address+course=${counts.perAddressCourse}/${GUEST_THROTTLE.perAddressCourse}, ` +
          `address=${counts.perAddress}/${GUEST_THROTTLE.perAddress}, ` +
          `course=${counts.perCourse}/${GUEST_THROTTLE.perCourse}, ` +
          `global=${counts.global}/${GUEST_THROTTLE.global})`
      );
      // An ADDRESS cap is keyed on the submitted address, so saying so would
      // reveal how often that address has signed up recently - the same oracle
      // the uniform response exists to close. A PUBLIC cap describes the event
      // or the platform and leaks nothing, so the person is told plainly rather
      // than left watching an inbox that will stay empty.
      return throttled === 'ADDRESS'
        ? GENERIC_SUCCESS
        : { success: false, messageKey: 'GUEST_REGISTRATION_THROTTLED' };
    }

    // The address already belongs to a real account. Create nothing, and tell
    // only the address owner - by mail, not in the response - to log in instead.
    // This keeps a guest row from shadowing a real account, and keeps the
    // account's existence out of the API answer.
    if (account) {
      await queueGuestMail(client, logger, {
        templateType: 'GUEST_ALREADY_HAS_ACCOUNT',
        to: email,
        values: {
          '[Guest:CourseName]': course.title,
          '[Guest:LoginLink]': `${courseLink}?force_login=true`,
        },
        metadata: { type: 'GUEST_ALREADY_HAS_ACCOUNT', courseId: course.id },
      });
      logger.info(`Guest registration attempted for existing account, course ${course.id}`);
      return GENERIC_SUCCESS;
    }

    if (existingUser) {
      const enrollmentData = await client.request(FIND_EXISTING_ENROLLMENT, {
        userId: existingUser.id,
        courseId: course.id,
      });
      // Already registered. Sending a second confirmation would let anyone
      // re-trigger mail to this address at will, so we stop here - the guest
      // already holds a manage link from the first confirmation.
      if (enrollmentData?.CourseEnrollment?.length) {
        logger.info(`Guest already enrolled in course ${course.id}, no mail queued`);
        return GENERIC_SUCCESS;
      }
    }

    let userId;
    if (existingUser) {
      userId = existingUser.id;
      // Someone re-submitting with a corrected spelling should see the
      // correction; the address is the identity, the name is just a label.
      // The organization, unlike the name, is not written here: it travels
      // with the confirmation token and only lands once the address owner uses
      // the link (confirmGuestRegistration).
      if (existingUser.firstName !== firstName || existingUser.lastName !== lastName) {
        await client.request(UPDATE_GUEST_USER_NAME, { id: userId, firstName, lastName });
      }
    } else {
      try {
        const inserted = await client.request(INSERT_GUEST_USER, {
          firstName,
          lastName,
          organizationName,
          email,
        });
        userId = inserted.insert_User_one.id;
        logger.info(`Created GUEST user for course ${course.id}`);
      } catch (insertError) {
        // A concurrent submission for the same unseen address got there first.
        // User_email_guest_key turns that race into a violation instead of a
        // second guest identity; re-read and continue on the row that won, which
        // is what the lookup above would have returned a moment later.
        const { guest: raced } = await findUsersByEmail(client, email);
        if (!raced) throw insertError;
        userId = raced.id;
        logger.info(`Guest user for course ${course.id} was created concurrently; reusing it`);
      }
    }

    const rawToken = await issueConfirmToken(
      client,
      userId,
      course.id,
      newsletterOptIn,
      organizationName,
      course.NextSession?.[0]?.startDateTime ?? null
    );

    await queueGuestMail(client, logger, {
      templateType: 'GUEST_REGISTRATION_CONFIRM',
      to: email,
      values: {
        '[User:FirstName]': firstName,
        '[User:LastName]': lastName,
        '[Guest:CourseName]': course.title,
        '[Guest:ConfirmLink]': buildConfirmLink(rawToken),
        '[Guest:PrivacyPolicyLink]': buildPrivacyPolicyLink(),
      },
      metadata: { type: 'GUEST_REGISTRATION_CONFIRM', courseId: course.id },
    });

    return GENERIC_SUCCESS;
  } catch (error) {
    logger.error(`Error in registerGuestForCourse: ${error.message}`, { error });
    return {
      success: false,
      error: 'Guest registration could not be processed.',
      messageKey: 'GUEST_REGISTRATION_FAILED',
    };
  }
}
