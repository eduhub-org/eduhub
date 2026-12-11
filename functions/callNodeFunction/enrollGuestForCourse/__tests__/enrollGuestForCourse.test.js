import { jest } from '@jest/globals';

const { default: enrollGuestForCourse } = await import('../index.js');

const ORGANIZER_ID = '11111111-1111-4111-8111-111111111111';
const NEW_GUEST_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const EXISTING_GUEST_ID = '44444444-4444-4444-8444-444444444444';
const COURSE_ID = 42;

const logger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

function operationName(document) {
  const source = typeof document === 'string' ? document : document?.loc?.source?.body ?? '';
  return source.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];
}

/**
 * A Hasura stand-in that answers by operation name. By default the caller
 * instructs nothing, holds no org-admin grant, the address is unknown and the
 * course has public guest registration switched off - so every test states the
 * one thing that makes it pass.
 */
function createClient({
  instructs = false,
  orgAdminGrants = [],
  programType = 'EVENTS',
  usersWithEmail = [],
  enrollments = [],
  courseExists = true,
  upsertedRows = 1,
  enrollmentsAfterUpsert = enrollments,
} = {}) {
  let upserted = false;
  const request = jest.fn(async (document) => {
    switch (operationName(document)) {
      case 'GetGuestEnrollmentCourse':
        return {
          Course_by_pk: courseExists
            ? {
                id: COURSE_ID,
                title: 'Walk-in event',
                guestRegistrationEnabled: false,
                CourseInstructors: instructs ? [{ courseId: COURSE_ID }] : [],
              }
            : null,
        };
      case 'GetCourseOrgAdminGrants':
        return {
          Course_by_pk: {
            Program: { type: programType, Organization: { OrganizationAdmins: orgAdminGrants } },
          },
        };
      case 'FindGuestUsersByEmail':
        return { User: usersWithEmail };
      case 'InsertOrganizerGuestUser':
        return { insert_User_one: { id: NEW_GUEST_ID } };
      case 'FindOrganizerGuestEnrollment':
        return { CourseEnrollment: upserted ? enrollmentsAfterUpsert : enrollments };
      case 'UpsertOrganizerGuestEnrollment':
        upserted = true;
        return {
          insert_CourseEnrollment: {
            affected_rows: upsertedRows,
            returning: upsertedRows ? [{ id: 99 }] : [],
          },
        };
      default:
        throw new Error('Unexpected operation: ' + operationName(document));
    }
  });
  return { request };
}

const operations = (client) => client.request.mock.calls.map(([document]) => operationName(document));
const variablesOf = (client, name) =>
  client.request.mock.calls.find(([document]) => operationName(document) === name)?.[1];

function buildRequest({ role = 'instructor', userId = ORGANIZER_ID, input = {} } = {}) {
  return {
    body: {
      session_variables: {
        ...(role ? { 'x-hasura-role': role } : {}),
        ...(userId ? { 'x-hasura-user-id': userId } : {}),
      },
      input: {
        courseId: COURSE_ID,
        firstName: '  Erika ',
        lastName: 'Mustermann',
        email: ' Erika@Example.org ',
        organizationName: 'Muster GmbH',
        ...input,
      },
    },
  };
}

const enroll = (request, client) => enrollGuestForCourse(request, logger, { client });

describe('enrollGuestForCourse', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('who may enroll', () => {
    it('lets an admin enroll', async () => {
      const client = createClient();
      const result = await enroll(buildRequest({ role: 'admin' }), client);
      expect(result).toMatchObject({ success: true, messageKey: 'GUEST_ENROLLED' });
    });

    it('lets an instructor of the course enroll', async () => {
      const client = createClient({ instructs: true });
      const result = await enroll(buildRequest({ role: 'instructor' }), client);
      expect(result).toMatchObject({ success: true, messageKey: 'GUEST_ENROLLED' });
    });

    it('lets an org admin whose grant covers the program type enroll', async () => {
      const client = createClient({ orgAdminGrants: [{ canManageEvents: true }] });
      const result = await enroll(buildRequest({ role: 'org_admin' }), client);
      expect(result).toMatchObject({ success: true, messageKey: 'GUEST_ENROLLED' });
    });

    it('refuses an instructor of another course', async () => {
      const client = createClient({ instructs: false });
      const result = await enroll(buildRequest({ role: 'instructor' }), client);
      expect(result).toMatchObject({ success: false, messageKey: 'ENROLL_GUEST_UNAUTHORIZED' });
      expect(operations(client)).not.toContain('InsertOrganizerGuestUser');
      expect(operations(client)).not.toContain('UpsertOrganizerGuestEnrollment');
    });

    it('refuses a plain user without touching the database', async () => {
      const client = createClient({ instructs: true });
      const result = await enroll(buildRequest({ role: 'user' }), client);
      expect(result).toMatchObject({ success: false, messageKey: 'ENROLL_GUEST_UNAUTHORIZED' });
      expect(client.request).not.toHaveBeenCalled();
    });

    it('refuses an org admin whose grant does not cover the program type', async () => {
      const client = createClient({ orgAdminGrants: [{ canManageCourses: true }], programType: 'EVENTS' });
      const result = await enroll(buildRequest({ role: 'org_admin' }), client);
      expect(result).toMatchObject({ success: false, messageKey: 'ENROLL_GUEST_UNAUTHORIZED' });
      expect(operations(client)).not.toContain('UpsertOrganizerGuestEnrollment');
    });

    it('refuses a request without a user id', async () => {
      const client = createClient();
      const result = await enroll(buildRequest({ role: 'admin', userId: null }), client);
      expect(result).toMatchObject({ success: false, messageKey: 'ENROLL_GUEST_UNAUTHORIZED' });
    });
  });

  describe('a new address', () => {
    it('creates a GUEST user and a CONFIRMED enrollment, with public guest registration off', async () => {
      const client = createClient({ instructs: true });

      const result = await enroll(buildRequest(), client);

      expect(result).toEqual({
        success: true,
        messageKey: 'GUEST_ENROLLED',
        userId: NEW_GUEST_ID,
        existingAccount: false,
        existingGuest: false,
        alreadyEnrolled: false,
      });
      // Normalized exactly like the public guest form.
      expect(variablesOf(client, 'InsertOrganizerGuestUser')).toEqual({
        firstName: 'Erika',
        lastName: 'Mustermann',
        organizationName: 'Muster GmbH',
        email: 'erika@example.org',
      });
      expect(variablesOf(client, 'UpsertOrganizerGuestEnrollment')).toMatchObject({
        userId: NEW_GUEST_ID,
        courseId: COURSE_ID,
      });
    });

    it('confirms at once and signs nobody up for a newsletter', async () => {
      const client = createClient({ instructs: true });

      await enroll(buildRequest(), client);

      // No double opt-in token, no newsletter consent, and no mail of its own:
      // the CONFIRMED insert fires send_enrollment_status_email, which sends
      // the guest the GUEST_ENROLLED_BY_ORGANIZER information mail.
      expect(operations(client)).not.toContain('InsertGuestRegistrationToken');
      expect(operations(client)).not.toContain('UpsertGuestNewsletterSubscription');
      expect(operations(client)).not.toContain('InsertMailLog');
      const upsert = client.request.mock.calls.find(
        ([document]) => operationName(document) === 'UpsertOrganizerGuestEnrollment'
      );
      expect(upsert[0]).toMatch(/status:\s*CONFIRMED/);
    });

    it('stores a blank organization as null', async () => {
      const client = createClient({ instructs: true });
      await enroll(buildRequest({ input: { organizationName: '   ' } }), client);
      expect(variablesOf(client, 'InsertOrganizerGuestUser').organizationName).toBeNull();
    });
  });

  describe('an address that is already known', () => {
    it('enrolls the existing account instead of creating a guest, and says so', async () => {
      const client = createClient({
        instructs: true,
        usersWithEmail: [
          { id: EXISTING_GUEST_ID, status: 'GUEST', firstName: 'E', lastName: 'M' },
          { id: ACCOUNT_ID, status: 'ACTIVE', firstName: 'Erika', lastName: 'Mustermann' },
        ],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toEqual({
        success: true,
        messageKey: 'EXISTING_ACCOUNT_ENROLLED',
        userId: ACCOUNT_ID,
        existingAccount: true,
        existingGuest: false,
        alreadyEnrolled: false,
      });
      expect(operations(client)).not.toContain('InsertOrganizerGuestUser');
      expect(variablesOf(client, 'UpsertOrganizerGuestEnrollment').userId).toBe(ACCOUNT_ID);
    });

    it('enrolls an existing guest record instead of creating a second one', async () => {
      const client = createClient({
        instructs: true,
        usersWithEmail: [{ id: EXISTING_GUEST_ID, status: 'GUEST', firstName: 'E', lastName: 'M' }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({
        success: true,
        messageKey: 'EXISTING_GUEST_ENROLLED',
        userId: EXISTING_GUEST_ID,
        existingGuest: true,
      });
      expect(operations(client)).not.toContain('InsertOrganizerGuestUser');
    });

    it('changes nothing for someone who already holds a place', async () => {
      const client = createClient({
        instructs: true,
        usersWithEmail: [{ id: ACCOUNT_ID, status: 'ACTIVE' }],
        enrollments: [{ id: 5, status: 'CONFIRMED', isTest: false }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({
        success: true,
        messageKey: 'ALREADY_ENROLLED',
        userId: ACCOUNT_ID,
        existingAccount: true,
        alreadyEnrolled: true,
      });
      expect(operations(client)).not.toContain('UpsertOrganizerGuestEnrollment');
    });

    it('re-confirms someone whose earlier registration was cancelled', async () => {
      const client = createClient({
        instructs: true,
        usersWithEmail: [{ id: EXISTING_GUEST_ID, status: 'GUEST' }],
        enrollments: [{ id: 5, status: 'CANCELLED', isTest: false }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({ success: true, alreadyEnrolled: false });
      expect(operations(client)).toContain('UpsertOrganizerGuestEnrollment');
    });

    it('does not turn a preview enrollment into a participation', async () => {
      const client = createClient({
        instructs: true,
        usersWithEmail: [{ id: ACCOUNT_ID, status: 'ACTIVE' }],
        enrollments: [{ id: 5, status: 'CONFIRMED', isTest: true }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({ success: false, messageKey: 'PREVIEW_ENROLLMENT_CONFLICT' });
      expect(operations(client)).not.toContain('UpsertOrganizerGuestEnrollment');
    });

    it('reports a preview enrollment that appeared after the check instead of success', async () => {
      // The upsert skips a preview row (on_conflict where isTest = false) and writes nothing.
      const client = createClient({
        instructs: true,
        upsertedRows: 0,
        enrollmentsAfterUpsert: [{ id: 5, status: 'CONFIRMED', isTest: true }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({ success: false, messageKey: 'PREVIEW_ENROLLMENT_CONFLICT' });
    });

    it('leaves a place taken since the check as it is and reports it', async () => {
      // The guest confirmed their own registration meanwhile: the upsert must not overwrite it.
      const client = createClient({
        instructs: true,
        upsertedRows: 0,
        enrollmentsAfterUpsert: [{ id: 5, status: 'REGISTERED', isTest: false }],
      });

      const result = await enroll(buildRequest(), client);

      expect(result).toMatchObject({ success: true, messageKey: 'ALREADY_ENROLLED', alreadyEnrolled: true });
      expect(variablesOf(client, 'UpsertOrganizerGuestEnrollment')).toMatchObject({
        keepStatuses: ['CONFIRMED', 'REGISTERED', 'COMPLETED'],
      });
    });
  });

  describe('invalid input', () => {
    it.each([
      [{ firstName: '   ' }, 'INVALID_NAME'],
      [{ lastName: '' }, 'INVALID_NAME'],
      [{ lastName: 'x'.repeat(101) }, 'INVALID_NAME'],
      [{ email: 'not-an-address' }, 'INVALID_EMAIL'],
      [{ email: '' }, 'INVALID_EMAIL'],
      [{ organizationName: 'x'.repeat(201) }, 'INVALID_ORGANIZATION'],
      [{ courseId: 0 }, 'INVALID_COURSE'],
    ])('rejects %j with %s and writes nothing', async (input, messageKey) => {
      const client = createClient({ instructs: true });
      const result = await enroll(buildRequest({ input }), client);
      expect(result).toMatchObject({ success: false, messageKey });
      expect(operations(client)).not.toContain('InsertOrganizerGuestUser');
      expect(operations(client)).not.toContain('UpsertOrganizerGuestEnrollment');
    });

    it('reports an unknown course', async () => {
      const client = createClient({ courseExists: false });
      const result = await enroll(buildRequest({ role: 'admin' }), client);
      expect(result).toMatchObject({ success: false, messageKey: 'COURSE_NOT_FOUND' });
    });
  });

  it('answers with a failure instead of throwing when Hasura fails', async () => {
    const client = { request: jest.fn().mockRejectedValue(new Error('boom')) };
    const result = await enroll(buildRequest({ role: 'admin' }), client);
    expect(result).toMatchObject({ success: false, messageKey: 'ENROLL_GUEST_FAILED' });
  });
});
