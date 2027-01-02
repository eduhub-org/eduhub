import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockSendNewsMessage = jest.fn();
const mockSendNewsThreadReply = jest.fn();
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
  sendNewsThreadReply: mockSendNewsThreadReply,
}));

const { default: postEventAnnouncementCancellation } = await import('../index.js');

const NOW = new Date('2027-01-08T10:30:00Z');
const DAY = 24 * 60 * 60 * 1000;
const BOT = { homeserverUrl: 'https://matrix.opencampus.sh', accessToken: 'news-bot-token' };
const ROOM = '!news:opencampus.sh';

const buildEvent = ({ published = false, programPublished = true, language = 'DE' } = {}) => ({
  id: 3,
  title: 'KI im Alltag',
  language,
  published,
  Program: { published: programPublished, type: 'EVENTS', Organization: { announceEvents: true } },
  Sessions: [
    {
      id: 30,
      startDateTime: new Date(NOW.getTime() + 3 * DAY).toISOString(),
      endDateTime: null,
      SessionAddresses: [],
      SessionSpeakers: [],
    },
  ],
});

const postedRow = (overrides = {}) => ({
  id: 7,
  courseId: 3,
  roomId: ROOM,
  status: 'POSTED',
  matrixEventId: '$announcement',
  cancellationNoticeMatrixEventId: null,
  cancellationNoticePostedAt: null,
  ...overrides,
});

let rows;
let event;

/** A stand-in for the EventAnnouncement table that applies conditional updates like Hasura. */
const respondWith = (initialRows, course = buildEvent()) => {
  rows = initialRows.map((row) => ({ ...row }));
  event = course;
  mockGraphqlRequest.mockImplementation((query, variables) => {
    if (query.includes('EventAnnouncementForCancellation')) {
      const row = rows.find((r) => r.id === variables.id);
      return Promise.resolve({ EventAnnouncement_by_pk: row ? { ...row, Course: event } : null });
    }
    if (query.includes('RecordEventAnnouncementCancellation')) {
      const matching = rows.filter(
        (row) => row.id === variables.id && row.status === 'POSTED' && row.cancellationNoticeMatrixEventId == null
      );
      matching.forEach((row) => Object.assign(row, variables.set));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    return Promise.reject(new Error(`unexpected query ${query.slice(0, 80)}`));
  });
};

const call = (eventAnnouncementId = 7) =>
  postEventAnnouncementCancellation({ body: { input: { eventAnnouncementId } } }, mockLogger);

describe('postEventAnnouncementCancellation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(NOW);
    process.env.HASURA_ENDPOINT = 'http://localhost:8080/v1/graphql';
    process.env.HASURA_ADMIN_SECRET = 'test-admin-secret';
    mockSendNewsThreadReply.mockResolvedValue('$cancellation');
  });

  afterEach(() => jest.useRealTimers());

  it('posts the cancellation notice as a reply in the announcement thread and records it', async () => {
    respondWith([postedRow()]);

    const result = await call();

    expect(result).toEqual({ success: true });
    expect(mockSendNewsMessage).not.toHaveBeenCalled();
    expect(mockSendNewsThreadReply).toHaveBeenCalledTimes(1);
    const [bot, reply] = mockSendNewsThreadReply.mock.calls[0];
    expect(bot).toEqual(BOT);
    expect(reply).toMatchObject({
      roomId: ROOM,
      threadRootId: '$announcement',
      txnId: 'eduhub-event-announcement-7-cancellation',
      body: '⚠️ Abgesagt: Dieses Event findet nicht wie angekündigt statt.',
    });
    expect(reply.formattedBody).toContain('Abgesagt');
    expect(reply.signal).toBeInstanceOf(AbortSignal);
    expect(rows[0]).toMatchObject({
      status: 'POSTED',
      cancellationNoticeMatrixEventId: '$cancellation',
      cancellationNoticePostedAt: NOW.toISOString(),
    });
  });

  it('writes the notice in English for an English Event', async () => {
    respondWith([postedRow()], buildEvent({ language: 'EN' }));

    await call();

    expect(mockSendNewsThreadReply.mock.calls[0][1].body).toBe(
      '⚠️ Cancelled: this event will not take place as announced.'
    );
  });

  it('posts the notice only once', async () => {
    respondWith([postedRow()]);

    await call();
    const second = await call();

    expect(second).toMatchObject({ success: false, messageKey: 'EVENT_ANNOUNCEMENT_NOTICE_ALREADY_POSTED' });
    expect(mockSendNewsThreadReply).toHaveBeenCalledTimes(1);
  });

  it('answers success when a parallel call recorded the same notice first', async () => {
    respondWith([postedRow()]);
    // The other call records while this one waits for Matrix; the shared
    // transaction ID gave both the same event.
    mockSendNewsThreadReply.mockImplementationOnce(async () => {
      Object.assign(rows[0], { cancellationNoticeMatrixEventId: '$cancellation' });
      return '$cancellation';
    });

    expect(await call()).toEqual({ success: true });
  });

  it('refuses while the Event is still published', async () => {
    respondWith([postedRow()], buildEvent({ published: true }));

    expect(await call()).toMatchObject({ success: false, messageKey: 'EVENT_ANNOUNCEMENT_EVENT_PUBLISHED' });
    expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
  });

  it('accepts an Event whose Program was unpublished', async () => {
    respondWith([postedRow()], buildEvent({ published: true, programPublished: false }));

    expect(await call()).toEqual({ success: true });
  });

  it.each(['DRAFTED', 'APPROVED', 'REJECTED', 'FAILED'])('refuses an announcement that is %s', async (status) => {
    respondWith([postedRow({ status, matrixEventId: null })]);

    expect(await call()).toMatchObject({ success: false, messageKey: 'EVENT_ANNOUNCEMENT_NOT_POSTED' });
    expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
  });

  it('refuses an unknown announcement', async () => {
    respondWith([]);

    expect(await call(99)).toMatchObject({ success: false, messageKey: 'EVENT_ANNOUNCEMENT_NOT_FOUND' });
  });

  it('records nothing and answers the error when the reply fails, so it can be tried again', async () => {
    mockSendNewsThreadReply.mockRejectedValueOnce(new Error('M_FORBIDDEN: not in room'));
    respondWith([postedRow()]);

    const result = await call();

    expect(result).toMatchObject({
      success: false,
      messageKey: 'EVENT_ANNOUNCEMENT_NOTICE_FAILED',
    });
    // The Matrix error goes to the log, not to the browser.
    expect(result.error).not.toContain('M_FORBIDDEN');
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.stringContaining('not posted'),
      expect.objectContaining({ error: 'M_FORBIDDEN: not in room' })
    );
    expect(rows[0].cancellationNoticeMatrixEventId).toBeNull();
    expect(await call()).toEqual({ success: true });
  });
});
