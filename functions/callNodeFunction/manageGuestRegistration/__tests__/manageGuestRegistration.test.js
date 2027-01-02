import { jest } from '@jest/globals';

process.env.GUEST_TOKEN_SECRET = 'test-guest-token-secret';

const { default: manageGuestRegistration } = await import('../index.js');
const { buildManageToken } = await import('../../lib/guestRegistration.js');

const GUEST_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const NOW = new Date('2026-12-22T10:00:00Z');
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

function createClient({ isPaid, cancellationRequestedAt = null, requestedRows = 1 }) {
  const request = jest.fn(async (document) => {
    switch (operationName(document)) {
      case 'GetGuestStatus':
        return { User_by_pk: { id: GUEST_ID, status: 'GUEST' } };
      case 'GetGuestEnrollmentToCancel':
        return { CourseEnrollment: [{ id: 9, isPaid }] };
      case 'RequestGuestCancellation':
        return { update_CourseEnrollment: { affected_rows: requestedRows } };
      case 'CancelGuestEnrollment':
        return { update_CourseEnrollment: { affected_rows: 1 } };
      case 'GetGuestOverview':
        return {
          User_by_pk: {
            id: GUEST_ID, firstName: 'Gus', lastName: 'Guest', organizationName: null, email: 'gus@example.com',
            CourseEnrollments: [
              { status: 'CONFIRMED', isPaid, cancellationRequestedAt, Course: { id: 42, title: 'Design Thinking', Sessions_aggregate: { aggregate: { min: {}, max: {} } } } },
            ],
          },
        };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { request };
}

const cancel = (client) =>
  manageGuestRegistration(
    { body: { input: { token: buildManageToken(GUEST_ID), operation: 'CANCEL_ENROLLMENT', courseId: 42 } } },
    logger,
    { client, now: () => NOW }
  );
const calls = (client, name) => client.request.mock.calls.filter(([d]) => operationName(d) === name).map(([, v]) => v);

describe('manageGuestRegistration: cancelling', () => {
  it('asks the organizers instead of cancelling a paid Ticket someone else bought', async () => {
    const client = createClient({ isPaid: true });

    const result = await cancel(client);

    expect(calls(client, 'CancelGuestEnrollment')).toEqual([]);
    expect(calls(client, 'RequestGuestCancellation')).toEqual([{ id: 9, requestedAt: NOW.toISOString() }]);
    expect(result).toMatchObject({ success: true, messageKey: 'GUEST_CANCELLATION_REQUESTED' });
  });

  it('does not report a request that changed nothing (asked already, or no longer held)', async () => {
    const client = createClient({ isPaid: true, requestedRows: 0 });

    const result = await cancel(client);

    expect(result.messageKey).toBe('GUEST_DATA_LISTED');
    expect(calls(client, 'CancelGuestEnrollment')).toEqual([]);
  });

  it('cancels an unpaid registration as before', async () => {
    const client = createClient({ isPaid: false });

    const result = await cancel(client);

    expect(calls(client, 'CancelGuestEnrollment')).toEqual([{ userId: GUEST_ID, courseId: 42 }]);
    expect(calls(client, 'RequestGuestCancellation')).toEqual([]);
    expect(result.messageKey).toBe('GUEST_ENROLLMENT_CANCELLED');
  });

  it('lists whether a registration is paid and already asked to be cancelled', async () => {
    const client = createClient({ isPaid: true, cancellationRequestedAt: NOW.toISOString() });

    const result = await manageGuestRegistration(
      { body: { input: { token: buildManageToken(GUEST_ID), operation: 'LIST' } } },
      logger,
      { client }
    );

    expect(result.registrations).toEqual([expect.objectContaining({ courseId: 42, paid: true, cancellationRequested: true })]);
  });
});
