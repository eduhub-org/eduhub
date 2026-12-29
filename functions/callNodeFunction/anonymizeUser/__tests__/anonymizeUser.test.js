import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

const request = jest.fn();
const deleteFile = jest.fn();
const listFiles = jest.fn();
const deleteIdentity = jest.fn();
const getKeycloakToken = jest.fn();
const unsubscribe = jest.fn();
const deactivateMatrixUser = jest.fn();
const getMatrixDeactivationConfig = jest.fn();
jest.unstable_mockModule('graphql-request', () => ({ request, gql: (parts) => parts[0] }));
jest.unstable_mockModule('@google-cloud/storage', () => ({ Storage: jest.fn() }));
jest.unstable_mockModule('../../lib/cloud-storage.js', () => ({
  buildCloudStorage: () => ({ deleteFile, listFiles }),
}));
jest.unstable_mockModule('../../lib/keycloak.js', () => ({ getKeycloakToken }));
jest.unstable_mockModule('../../lib/http.js', () => ({ http: { delete: deleteIdentity } }));
jest.unstable_mockModule('../../syncGhostNewsletterSubscription/index.js', () => ({
  unsubscribeForAccountDeletion: unsubscribe,
}));
jest.unstable_mockModule('../../lib/matrixInvite.js', () => ({
  deactivateMatrixUser,
  getMatrixDeactivationConfig,
  toMatrixUserId: (handle, server) => `@${handle}:${server}`,
}));
const paidTicketsHeld = jest.fn(async () => []);
const notifyOrganizersOfErasedTickets = jest.fn();
jest.unstable_mockModule('../../lib/erasedTicketNotice.js', () => ({ paidTicketsHeld, notifyOrganizersOfErasedTickets }));
const { default: anonymizeUser, deleteMyAccount } = await import('../index.js');
const { eraseRawAttendance } = await import('../personalData.js');
const USER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae8';
const logger = { error: jest.fn(), warn: jest.fn() };
const req = (role = 'user', input = { userId: OTHER }) => ({
  headers: { bucket: 'test' },
  body: { input, session_variables: { 'x-hasura-role': role, 'x-hasura-user-id': USER } },
});
const user = () => ({
  id: USER, firstName: 'Test', lastName: 'Person', email: 'test_%@example.com',
  picture: 'users/test/public/photo.png', matrixUserHandle: 'test.person',
  CourseEnrollments: [{ id: 8, achievementCertificateURL: 'achievement.pdf', attendanceCertificateURL: 'attendance.pdf' }],
  OrganizationNewsletterSubscriptions: [{ status: 'SUBSCRIBED' }],
});
// deleteMyAccount treats a set MATRIX_HOMESERVER_URL as "Matrix is configured".
// Run without it, as in CI, so a local .env with the Matrix stack does not
// change the results; tests that need it set it themselves.
const savedHomeserverUrl = process.env.MATRIX_HOMESERVER_URL;
afterEach(() => {
  if (savedHomeserverUrl === undefined) delete process.env.MATRIX_HOMESERVER_URL;
  else process.env.MATRIX_HOMESERVER_URL = savedHomeserverUrl;
});

beforeEach(() => {
  delete process.env.MATRIX_HOMESERVER_URL;
  jest.clearAllMocks();
  request.mockImplementation(async (_endpoint, document) => {
    if (document.includes('query AccountDeletionData')) return {
      User_by_pk: user(), CourseInstructor: [{ id: 9, certificateURL: 'instructor.pdf' }],
      SessionSpeaker: [], Attendance: [], Session: [],
    };
    return { update_User_by_pk: { id: USER }, cancelEnrollments: { returning: [{ id: 8 }] } };
  });
  deleteFile.mockReset().mockResolvedValue(undefined);
  listFiles.mockReset().mockResolvedValue([{ name: 'users/test/public/photo-64.webp' }]);
  deleteIdentity.mockReset().mockResolvedValue({});
  getKeycloakToken.mockResolvedValue('token');
  unsubscribe.mockReset().mockResolvedValue(undefined);
  getMatrixDeactivationConfig.mockReturnValue({ homeserverUrl: 'https://matrix.test', token: 'mx', serverName: 'test' });
  deactivateMatrixUser.mockReset().mockResolvedValue({ deactivated: true });
});

it('always deletes the verified caller, ignoring an arbitrary input user ID', async () => {
  const result = await deleteMyAccount(req(), logger);
  expect(result).toMatchObject({ anonymizedUserId: USER, error: null, messageKey: 'ANONYMIZATION_SUCCESS' });
  expect(request.mock.calls[0][2]).toEqual({ userId: USER });
  expect(request.mock.calls[1][2].userId).toBe(USER);
  expect(deleteIdentity.mock.calls[0][0]).toContain(`/users/${USER}`);
});

it('tells the organizers of paid Tickets, read before the erasure cancels them', async () => {
  paidTicketsHeld.mockResolvedValueOnce([{ id: 8 }]);
  await deleteMyAccount(req(), logger);
  expect(paidTicketsHeld.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[1]);
  expect(notifyOrganizersOfErasedTickets.mock.invocationCallOrder[0]).toBeGreaterThan(request.mock.invocationCallOrder[1]);
  expect(notifyOrganizersOfErasedTickets).toHaveBeenCalledWith(expect.anything(), logger, USER, [{ id: 8 }]);
});

it.each(['anonymous', undefined, 'user_access'])('rejects self-deletion for untrusted role %s before any side effect', async (role) => {
  const call = req();
  call.body.session_variables['x-hasura-role'] = role;
  expect(await deleteMyAccount(call, logger)).toMatchObject({ error: 'UNAUTHORIZED' });
  expect(request).not.toHaveBeenCalled();
  expect(deleteFile).not.toHaveBeenCalled();
});

it('rejects a missing session identity', async () => {
  const call = req();
  delete call.body.session_variables;
  expect(await deleteMyAccount(call, logger)).toMatchObject({ error: 'UNAUTHORIZED' });
  expect(request).not.toHaveBeenCalled();
});

it.each(['user', 'instructor', 'org_admin'])('keeps arbitrary-target deletion admin-only for %s', async (role) => {
  expect(await anonymizeUser(req(role), logger)).toMatchObject({ error: 'UNAUTHORIZED' });
  expect(request).not.toHaveBeenCalled();
});

it('allows admins to delete an explicitly selected account', async () => {
  await anonymizeUser(req('admin'), logger);
  expect(request.mock.calls[0][2]).toEqual({ userId: OTHER });
});

it('deletes every certificate type, the profile image and resized versions', async () => {
  await deleteMyAccount(req(), logger);
  for (const file of ['achievement.pdf', 'attendance.pdf', 'instructor.pdf', 'users/test/public/photo.png', 'users/test/public/photo-64.webp']) {
    expect(deleteFile).toHaveBeenCalledWith(file, 'test');
  }
  const variables = request.mock.calls[1][2];
  expect(variables.mailFilter._or[0].to._ilike).toBe('%test\\_\\%@example.com%');
  // Anchored so the cancelEnrollments alias cannot stand in for the erasure block.
  const erasure = request.mock.calls[1][1];
  expect(erasure).toMatch(/^\s*update_CourseEnrollment\(/m);
  expect(erasure).toMatch(/^\s*update_Attendance\(/m);
  expect(unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[1]);
  expect(request.mock.invocationCallOrder[1]).toBeLessThan(deleteIdentity.mock.invocationCallOrder[0]);
});

// The erase mutation's `_set` block for one root field, e.g. update_User_by_pk.
const setBlock = (mutation, field) => mutation.match(new RegExp(`^\\s*${field}\\([^]*?_set: \\{([^}]*)\\}`, 'm'))[1];

it('keeps the location and occupation that funder reports need (ADR 0011)', async () => {
  await deleteMyAccount(req(), logger);
  const erasure = request.mock.calls[1][1];
  expect(setBlock(erasure, 'update_User_by_pk')).not.toMatch(/\boccupation\b/);
  expect(setBlock(erasure, 'update_CourseEnrollment')).not.toMatch(/\blocation\b/);
});

it('still erases certificate links and all other personal fields', async () => {
  await deleteMyAccount(req(), logger);
  const erasure = request.mock.calls[1][1];
  const userSet = setBlock(erasure, 'update_User_by_pk');
  for (const field of [
    'firstName', 'lastName', 'email', 'picture', 'externalProfile', 'matriculationNumber',
    'organizationId', 'organizationName', 'zipCode', 'country', 'city', 'addressLine1',
    'addressLine2', 'matrixUserHandle', 'anonymousId', 'newsletterRegistration', 'status',
  ]) expect(userSet).toMatch(new RegExp(`\\b${field}:`));
  const enrollmentSet = setBlock(erasure, 'update_CourseEnrollment');
  for (const field of [
    'motivationLetter', 'motivationRating', 'questionnaireResponse', 'ticketAnswers', 'cancellationRequestReason',
    'billingOrganizationId', 'achievementCertificateURL', 'attendanceCertificateURL',
  ]) expect(enrollmentSet).toMatch(new RegExp(`\\b${field}:`));
  expect(enrollmentSet).toMatch(/achievementCertificateURL: null/);
  expect(enrollmentSet).toMatch(/attendanceCertificateURL: null/);
  expect(setBlock(erasure, 'update_CourseInstructor')).toMatch(/certificateURL: null/);
});

it('preserves database data, identity and paths for retry when storage cleanup fails', async () => {
  deleteFile.mockRejectedValue(new Error('storage unavailable'));
  expect(await deleteMyAccount(req(), logger)).toMatchObject({ error: 'ERROR_SOME_STEPS_FAILED' });
  expect(request).toHaveBeenCalledTimes(1);
  expect(deleteIdentity).not.toHaveBeenCalled();
});

it('does not erase the email needed for retry when newsletter removal fails', async () => {
  unsubscribe.mockRejectedValue(new Error('newsletter unavailable'));
  expect(await deleteMyAccount(req(), logger)).toMatchObject({ error: 'ERROR_SOME_STEPS_FAILED' });
  expect(request).toHaveBeenCalledTimes(1);
  expect(deleteIdentity).not.toHaveBeenCalled();
});

it('can retry files and identities already removed', async () => {
  deleteFile.mockRejectedValue({ code: 'ENOENT' });
  deleteIdentity.mockRejectedValue({ response: { status: 404 } });
  expect(await deleteMyAccount(req(), logger)).toMatchObject({ error: null, messageKey: 'ANONYMIZATION_SUCCESS' });
});

it('reports incomplete deletion when Keycloak fails after database cleanup', async () => {
  deleteIdentity.mockRejectedValue(new Error('Keycloak unavailable'));
  expect(await deleteMyAccount(req(), logger)).toMatchObject({
    error: 'ERROR_SOME_STEPS_FAILED', steps: { user_data_anonymization: true, keycloak_deletion: false },
  });
});

it('removes matching raw attendance rows without changing other participants or nulling the session', () => {
  const raw = { email: { 0: 'test@example.com', 1: 'other@example.com' }, name: { 0: 'Test Person', 1: 'Other Person' }, time: { 0: 100, 1: 200 } };
  const result = JSON.parse(eraseRawAttendance(JSON.stringify(raw), new Set(['test@example.com'])));
  expect(result).toEqual({ email: { 1: 'other@example.com' }, name: { 1: 'Other Person' }, time: { 1: 200 } });
});

it('keeps the identity active when the database transaction fails', async () => {
  const successfulRequest = request.getMockImplementation();
  request.mockImplementation(async (...args) => {
    if (args[1].includes('mutation EraseAccountPersonalData')) throw new Error('database unavailable');
    return successfulRequest(...args);
  });
  expect(await deleteMyAccount(req(), logger)).toMatchObject({
    error: 'ERROR_SOME_STEPS_FAILED', steps: { user_data_anonymization: false, keycloak_deletion: false },
  });
  expect(deleteIdentity).not.toHaveBeenCalled();
});

it('deactivates the Matrix account before the database erase clears the handle', async () => {
  expect(await deleteMyAccount(req(), logger)).toMatchObject({ steps: { matrix_deactivation: true } });
  expect(deactivateMatrixUser).toHaveBeenCalledWith({
    homeserverUrl: 'https://matrix.test', token: 'mx', matrixUserId: '@test.person:test',
    signal: expect.any(AbortSignal),
  });
  expect(deactivateMatrixUser.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[1]);
});

it('keeps the handle for retry when Matrix deactivation fails', async () => {
  deactivateMatrixUser.mockRejectedValue(new Error('M_FORBIDDEN'));
  expect(await deleteMyAccount(req(), logger)).toMatchObject({
    error: 'ERROR_SOME_STEPS_FAILED', steps: { matrix_deactivation: false, user_data_anonymization: false },
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(deleteIdentity).not.toHaveBeenCalled();
});

it('skips Matrix deactivation when Matrix is not configured', async () => {
  getMatrixDeactivationConfig.mockReturnValue(null);
  expect(await deleteMyAccount(req(), logger)).toMatchObject({ error: null, steps: { matrix_deactivation: true } });
  expect(deactivateMatrixUser).not.toHaveBeenCalled();
});

it('fails before the database erase when the Matrix configuration is incomplete', async () => {
  getMatrixDeactivationConfig.mockReturnValue(null);
  process.env.MATRIX_HOMESERVER_URL = 'https://matrix.test';
  try {
    expect(await deleteMyAccount(req(), logger)).toMatchObject({
      error: 'ERROR_SOME_STEPS_FAILED', steps: { matrix_deactivation: false, user_data_anonymization: false },
    });
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    delete process.env.MATRIX_HOMESERVER_URL;
  }
});

it('stops at the time budget with a retryable result instead of hitting the platform timeout', async () => {
  const now = jest.spyOn(Date, 'now');
  let clock = 0;
  now.mockImplementation(() => clock);
  unsubscribe.mockImplementation(async () => { clock += 151_000; });
  try {
    expect(await deleteMyAccount(req(), logger)).toMatchObject({
      error: 'ERROR_SOME_STEPS_FAILED', steps: { matrix_deactivation: false, user_data_anonymization: false },
    });
    expect(deactivateMatrixUser).not.toHaveBeenCalled();
    expect(deleteIdentity).not.toHaveBeenCalled();
  } finally {
    now.mockRestore();
  }
});

it('fails before the database erase when Matrix is configured without the Synapse admin token', async () => {
  getMatrixDeactivationConfig.mockReturnValue({ homeserverUrl: 'https://matrix.test', token: null, serverName: 'test' });
  expect(await deleteMyAccount(req(), logger)).toMatchObject({
    error: 'ERROR_SOME_STEPS_FAILED', steps: { matrix_deactivation: false, user_data_anonymization: false },
  });
  expect(deactivateMatrixUser).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
});
