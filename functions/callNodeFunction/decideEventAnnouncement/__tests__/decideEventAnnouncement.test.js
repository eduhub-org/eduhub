import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockSendNewsMessage = jest.fn();
const mockLogger = { info: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() };

jest.unstable_mockModule('graphql-request', () => {
  const actual = jest.requireActual('graphql-request');
  return {
    ...actual,
    GraphQLClient: jest.fn().mockImplementation(() => ({ request: mockGraphqlRequest })),
  };
});

jest.unstable_mockModule('../../lib/matrixNewsBot.js', () => ({
  newsBotConfig: () => BOT,
  sendNewsMessage: mockSendNewsMessage,
  sendNewsThreadReply: jest.fn(),
}));

const { default: decideEventAnnouncement } = await import('../index.js');

// 11:30 in Berlin.
const NOW = new Date('2027-01-08T10:30:00Z');
const DAY = 24 * 60 * 60 * 1000;
const BOT = { homeserverUrl: 'https://matrix.opencampus.sh', accessToken: 'news-bot-token' };
const ROOM = '!news:opencampus.sh';
const APPROVER_A = '11111111-1111-1111-1111-111111111111';
const APPROVER_B = '22222222-2222-2222-2222-222222222222';

let rows;
let room;
let event;

/** The Event of draft 7, its First Session `firstSessionInDays` from NOW. */
const buildEvent = ({ firstSessionInDays = 10, published = true } = {}) => ({
  id: 3,
  title: 'KI im Alltag',
  tagline: null,
  language: 'DE',
  learningGoals: null,
  published,
  Program: { published: true, type: 'EVENTS', Organization: { announceEvents: true } },
  Sessions: [
    {
      id: 30,
      startDateTime: new Date(NOW.getTime() + firstSessionInDays * DAY).toISOString(),
      endDateTime: null,
      SessionAddresses: [],
      SessionSpeakers: [],
    },
  ],
});

/**
 * A tiny stand-in for the EventAnnouncement table: answers the handler's
 * queries by operation name and applies a conditional update the way Hasura
 * would (only rows matching id and status are changed).
 */
const respondWith = (initialRows, course = buildEvent()) => {
  rows = initialRows.map((row) => ({ ...row }));
  event = course;
  room = ROOM;
  mockGraphqlRequest.mockImplementation((query, variables) => {
    if (query.includes('DecideEventAnnouncement')) {
      const matching = rows.filter((row) => row.id === variables.id && row.status === 'DRAFTED');
      matching.forEach((row) => Object.assign(row, variables.set));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('EventAnnouncementDecisionContext')) {
      const row = rows.find((r) => r.id === variables.id);
      return Promise.resolve({
        AppSettings: [{ newsChannelRoomId: room }],
        EventAnnouncement_by_pk: row ? { status: row.status, roomId: row.roomId, Course: { Sessions: event.Sessions } } : null,
      });
    }
    if (query.includes('EventAnnouncementForPosting')) {
      const row = rows.find((r) => r.id === variables.id);
      return Promise.resolve({ EventAnnouncement_by_pk: row ? { ...row, Course: event } : null });
    }
    if (query.includes('RecordEventAnnouncementPostResult')) {
      const matching = rows.filter((row) => row.id === variables.id && ['APPROVED', 'FAILED'].includes(row.status));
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
  courseId: 3,
  roomId: ROOM,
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
    process.env.FRONTEND_URL = 'https://edu.opencampus.sh';
    mockSendNewsMessage.mockResolvedValue('$announcement');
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

  it('rejects for the First Session as it is now, so an earlier move does not bring the draft back', async () => {
    respondWith([draft({ firstSessionStart: '2027-01-15T18:00:00Z' })], buildEvent({ firstSessionInDays: 6 }));

    await decide({ eventAnnouncementId: 7, decision: 'REJECTED' });

    expect(rows[0].firstSessionStart).toBe(event.Sessions[0].startDateTime);
  });

  it.each([
    ['was cleared', null],
    ['changed', '!other:opencampus.sh'],
  ])('refuses an approval when the News Channel room %s, and posts nothing', async (_label, newRoom) => {
    respondWith([draft()], buildEvent({ firstSessionInDays: 3 }));
    room = newRoom;

    expect(await decide({ eventAnnouncementId: 7, decision: 'APPROVED' })).toMatchObject({
      success: false,
      messageKey: 'EVENT_ANNOUNCEMENT_ROOM_CHANGED',
    });
    expect(rows[0].status).toBe('DRAFTED');
    expect(mockSendNewsMessage).not.toHaveBeenCalled();
    expect((await decide({ eventAnnouncementId: 7, decision: 'REJECTED' })).success).toBe(true);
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

  describe('posting on approval', () => {
    it('posts right away when the posting time has already passed', async () => {
      respondWith([draft()], buildEvent({ firstSessionInDays: 3 }));

      const result = await decide({ eventAnnouncementId: 7, decision: 'APPROVED', intro: 'Spät, aber gut.' });

      expect(result).toEqual({ success: true, status: 'POSTED' });
      expect(mockSendNewsMessage).toHaveBeenCalledTimes(1);
      const [bot, message] = mockSendNewsMessage.mock.calls[0];
      expect(bot).toBe(BOT);
      expect(message).toMatchObject({ roomId: ROOM, txnId: 'eduhub-event-announcement-7' });
      expect(message.body).toContain('Spät, aber gut.');
      expect(rows[0]).toMatchObject({
        status: 'POSTED',
        matrixEventId: '$announcement',
        postedAt: NOW.toISOString(),
        decidedByUserId: APPROVER_A,
        decidedAt: NOW.toISOString(),
      });
    });

    it('does not post within 24 hours of the First Session', async () => {
      respondWith([draft()], buildEvent({ firstSessionInDays: 0.9 }));

      expect(await decide({ eventAnnouncementId: 7, decision: 'APPROVED' })).toEqual({
        success: true,
        status: 'APPROVED',
      });
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
      expect(rows[0].status).toBe('APPROVED');
    });

    it('leaves it to the daily run before the posting time', async () => {
      respondWith([draft()], buildEvent({ firstSessionInDays: 6 }));

      expect((await decide({ eventAnnouncementId: 7, decision: 'APPROVED' })).status).toBe('APPROVED');
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
    });

    it('does not post an Event that is no longer published', async () => {
      respondWith([draft()], buildEvent({ firstSessionInDays: 3, published: false }));

      expect((await decide({ eventAnnouncementId: 7, decision: 'APPROVED' })).status).toBe('APPROVED');
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
    });

    it('does not post a rejected draft', async () => {
      respondWith([draft()], buildEvent({ firstSessionInDays: 3 }));

      expect((await decide({ eventAnnouncementId: 7, decision: 'REJECTED' })).status).toBe('REJECTED');
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
    });

    it('keeps the approval and reports a failed send', async () => {
      mockSendNewsMessage.mockRejectedValueOnce(new Error('M_FORBIDDEN: not in room'));
      respondWith([draft()], buildEvent({ firstSessionInDays: 3 }));

      const result = await decide({ eventAnnouncementId: 7, decision: 'APPROVED' });

      expect(result).toEqual({
        success: true,
        status: 'FAILED',
        error: 'M_FORBIDDEN: not in room',
      });
      expect(rows[0]).toMatchObject({ status: 'FAILED', postError: 'M_FORBIDDEN: not in room', decidedAt: NOW.toISOString() });
    });
  });
});
