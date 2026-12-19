import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockLogger = { info: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() };

jest.unstable_mockModule('graphql-request', () => {
  const actual = jest.requireActual('graphql-request');
  return {
    ...actual,
    GraphQLClient: jest.fn().mockImplementation(() => ({ request: mockGraphqlRequest })),
  };
});

const { default: decideEventAnnouncement } = await import('../index.js');

const NOW = new Date('2027-01-08T10:30:00Z');
const APPROVER_A = '11111111-1111-1111-1111-111111111111';
const APPROVER_B = '22222222-2222-2222-2222-222222222222';

let rows;

/**
 * A tiny stand-in for the EventAnnouncement table: answers the handler's
 * queries by operation name and applies a conditional update the way Hasura
 * would (only rows matching id and status are changed).
 */
const respondWith = (initialRows) => {
  rows = initialRows.map((row) => ({ ...row }));
  mockGraphqlRequest.mockImplementation((query, variables) => {
    if (query.includes('DecideEventAnnouncement')) {
      const matching = rows.filter((row) => row.id === variables.id && row.status === 'DRAFTED');
      matching.forEach((row) => Object.assign(row, variables.set));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('EventAnnouncementDecisionState')) {
      const row = rows.find((r) => r.id === variables.id);
      return Promise.resolve({ EventAnnouncement_by_pk: row ? { id: row.id, status: row.status } : null });
    }
    return Promise.reject(new Error(`unexpected query ${query.slice(0, 80)}`));
  });
};

const draft = (overrides = {}) => ({
  id: 7,
  status: 'DRAFTED',
  generatedIntro: 'Komm vorbei!',
  editedIntro: null,
  decidedByUserId: null,
  decidedAt: null,
  ...overrides,
});

const decide = (input, userId = APPROVER_A) =>
  decideEventAnnouncement(
    { body: { input, session_variables: { 'x-hasura-role': 'admin', 'x-hasura-user-id': userId } } },
    mockLogger
  );

describe('decideEventAnnouncement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(NOW);
    process.env.HASURA_ENDPOINT = 'http://localhost:8080/v1/graphql';
    process.env.HASURA_ADMIN_SECRET = 'test-admin-secret';
  });

  afterEach(() => jest.useRealTimers());

  it('saves the edited intro and approves the draft, recording the Approver and the time', async () => {
    respondWith([draft()]);

    const result = await decide({ eventAnnouncementId: 7, decision: 'APPROVED', intro: '  Ein besseres Intro.  ' });

    expect(result).toEqual({ success: true, status: 'APPROVED' });
    expect(rows[0]).toMatchObject({
      status: 'APPROVED',
      generatedIntro: 'Komm vorbei!',
      editedIntro: 'Ein besseres Intro.',
      decidedByUserId: APPROVER_A,
      decidedAt: NOW.toISOString(),
    });
  });

  it('approves the generated intro unchanged when no intro is given', async () => {
    respondWith([draft()]);

    expect(await decide({ eventAnnouncementId: 7, decision: 'APPROVED' })).toEqual({ success: true, status: 'APPROVED' });
    expect(rows[0]).toMatchObject({ status: 'APPROVED', editedIntro: null });
  });

  it('rejects the draft, recording the Approver and the time', async () => {
    respondWith([draft()]);

    const result = await decide({ eventAnnouncementId: 7, decision: 'REJECTED' });

    expect(result).toEqual({ success: true, status: 'REJECTED' });
    expect(rows[0]).toMatchObject({ status: 'REJECTED', decidedByUserId: APPROVER_A, decidedAt: NOW.toISOString() });
  });

  it('keeps the first decision and refuses a second one', async () => {
    respondWith([draft()]);

    await decide({ eventAnnouncementId: 7, decision: 'REJECTED' }, APPROVER_A);
    const second = await decide({ eventAnnouncementId: 7, decision: 'APPROVED', intro: 'Doch!' }, APPROVER_B);

    expect(second).toMatchObject({
      success: false,
      messageKey: 'EVENT_ANNOUNCEMENT_ALREADY_DECIDED',
      status: 'REJECTED',
    });
    expect(rows[0]).toMatchObject({ status: 'REJECTED', editedIntro: null, decidedByUserId: APPROVER_A });
  });

  it.each([
    ['an unknown decision', { decision: 'POSTED' }, 'EVENT_ANNOUNCEMENT_INVALID_DECISION'],
    ['an empty intro', { decision: 'APPROVED', intro: '   ' }, 'EVENT_ANNOUNCEMENT_INTRO_EMPTY'],
    ['an unknown draft', { decision: 'APPROVED', eventAnnouncementId: 99 }, 'EVENT_ANNOUNCEMENT_NOT_FOUND'],
  ])('refuses %s and changes nothing', async (_label, input, messageKey) => {
    respondWith([draft()]);

    const result = await decide({ eventAnnouncementId: 7, ...input });

    expect(result).toMatchObject({ success: false, messageKey });
    expect(rows[0]).toEqual(draft());
  });
});
