import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockQueueEmail = jest.fn();
const mockComplete = jest.fn();
const mockLlmConfig = jest.fn();
const mockNewsBotConfig = jest.fn();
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

jest.unstable_mockModule('../../lib/queueEmail.js', () => ({ queueEmail: mockQueueEmail }));

jest.unstable_mockModule('../../lib/summaryLlm.js', () => ({
  summaryLlmConfig: mockLlmConfig,
  complete: mockComplete,
}));

jest.unstable_mockModule('../../lib/matrixNewsBot.js', () => ({
  newsBotConfig: mockNewsBotConfig,
  sendNewsMessage: mockSendNewsMessage,
  sendNewsThreadReply: mockSendNewsThreadReply,
}));

const { default: runEventAnnouncements } = await import('../index.js');

// 08:00 UTC on a winter day is 09:00 in Berlin: the run that acts.
const NOW = new Date('2027-01-07T08:00:00Z');
const OFF_HOUR = new Date('2027-01-07T07:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => new Date(NOW.getTime() + days * DAY).toISOString();
const ROOM = '!news:opencampus.sh';
const BOT = { homeserverUrl: 'https://matrix.opencampus.sh', accessToken: 'news-bot-token' };

const buildEvent = ({
  id = 1,
  firstSessionInDays = 7,
  coursePublished = true,
  programPublished = true,
  programType = 'EVENTS',
  announceEvents = true,
  language = 'DE',
  addresses = [],
  endInHours = null,
} = {}) => ({
  id,
  title: `Event ${id}`,
  tagline: 'Ein Abend über KI',
  language,
  learningGoals: null,
  headingDescriptionField1: null,
  contentDescriptionField1: 'Worum es geht',
  headingDescriptionField2: null,
  contentDescriptionField2: null,
  published: coursePublished,
  Program: { published: programPublished, type: programType, Organization: { announceEvents } },
  Sessions: [
    {
      id: id * 10,
      startDateTime: inDays(firstSessionInDays),
      endDateTime:
        endInHours == null ? null : new Date(Date.parse(inDays(firstSessionInDays)) + endInHours * 3600000).toISOString(),
      SessionAddresses: addresses.map((address) => ({ address, locationOption: 'INPERSON' })),
      SessionSpeakers: [],
    },
  ],
});

let inserted;

/** Answers the handler's queries by operation name, like Hasura would. */
const respondWith = ({
  room = ROOM,
  approvers = ['a@example.com', 'b@example.com'],
  events = [],
  existing = [],
  courses = [],
} = {}) => {
  inserted = [];
  mockGraphqlRequest.mockImplementation((query, variables) => {
    if (query.includes('EventAnnouncementSettings')) {
      return Promise.resolve({
        AppSettings: [{ newsChannelRoomId: room, announcementApproverEmails: approvers }],
      });
    }
    if (query.includes('EventAnnouncementCandidates')) {
      const inWindow = ({ startDateTime }) => startDateTime > variables.now && startDateTime <= variables.horizon;
      return Promise.resolve({ Course: events.filter((course) => course.Sessions.some(inWindow)) });
    }
    // Posted announcements of Events that still have a Session ahead or have
    // lost all their Sessions, with their current Event, published or not.
    if (query.includes('PostedEventAnnouncements')) {
      const courseOf = (row) => [...courses, ...events].find((course) => course.id === row.courseId);
      return Promise.resolve({
        EventAnnouncement: existing
          .filter((row) => row.status === 'POSTED' && row.cancellationNoticeMatrixEventId == null)
          .filter((row) => courseOf(row)?.Sessions.length === 0 || courseOf(row)?.Sessions.some((s) => s.startDateTime > variables.now))
          .map((row) => ({ ...row, Course: courseOf(row) })),
      });
    }
    if (query.includes('RecordEventAnnouncementCorrection')) {
      const matching = existing.filter((row) => row.id === variables.id && row.status === 'POSTED');
      matching.forEach((row) => Object.assign(row, { postedFacts: variables.postedFacts }));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('ClearEventAnnouncementUnpublishedNotified')) {
      const matching = existing.filter((row) => row.id === variables.id);
      matching.forEach((row) => Object.assign(row, { unpublishedNotifiedAt: null }));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('MarkEventAnnouncementUnpublishedNotified')) {
      const matching = existing.filter(
        (row) => row.id === variables.id && row.status === 'POSTED' && row.unpublishedNotifiedAt == null
      );
      matching.forEach((row) => Object.assign(row, { unpublishedNotifiedAt: variables.now }));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('ExistingEventAnnouncements')) {
      return Promise.resolve({
        EventAnnouncement: existing
          .filter((row) => row.roomId === variables.roomId && variables.courseIds.includes(row.courseId))
          .map((row) => ({ ...row })),
      });
    }
    // Conditional updates, applied the way Hasura would: only to rows that
    // still match the where clause.
    if (query.includes('RenewEventAnnouncementDraft')) {
      const matching = existing.filter(
        (row) => row.id === variables.id && row.status === 'REJECTED' && row.firstSessionStart === variables.draftedFor
      );
      matching.forEach((row) => Object.assign(row, variables.set));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('MarkEventAnnouncementReminded')) {
      const matching = existing.filter(
        (row) => row.id === variables.id && row.status === 'DRAFTED' && row.reminderSentAt == null
      );
      matching.forEach((row) => Object.assign(row, { reminderSentAt: variables.now }));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('RecordEventAnnouncementPostResult')) {
      const matching = existing.filter((row) => row.id === variables.id && ['APPROVED', 'FAILED'].includes(row.status));
      matching.forEach((row) => Object.assign(row, variables.set));
      return Promise.resolve({ update_EventAnnouncement: { affected_rows: matching.length } });
    }
    if (query.includes('InsertEventAnnouncementDraft')) {
      const object = variables.object;
      if (inserted.some((row) => row.courseId === object.courseId && row.roomId === object.roomId)) {
        return Promise.resolve({ insert_EventAnnouncement_one: null });
      }
      const row = { id: 100 + inserted.length, ...object };
      inserted.push(row);
      return Promise.resolve({ insert_EventAnnouncement_one: { id: row.id } });
    }
    return Promise.reject(new Error(`unexpected query ${query.slice(0, 80)}`));
  });
};

const run = () => runEventAnnouncements({ body: { scheduled_time: NOW.toISOString() } }, mockLogger);

describe('runEventAnnouncements', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(NOW);
    process.env.HASURA_ENDPOINT = 'http://localhost:8080/v1/graphql';
    process.env.HASURA_ADMIN_SECRET = 'test-admin-secret';
    process.env.FRONTEND_URL = 'https://edu.opencampus.sh';
    mockQueueEmail.mockResolvedValue({ success: true, mailId: 1 });
    mockComplete.mockResolvedValue({ text: 'Komm vorbei!', usage: { inputTokens: 10, outputTokens: 5 } });
    mockLlmConfig.mockReturnValue({ provider: 'fake', model: 'test-model' });
    mockNewsBotConfig.mockReturnValue(BOT);
    mockSendNewsMessage.mockResolvedValue('$announcement');
    mockSendNewsThreadReply.mockResolvedValue('$correction');
  });

  afterEach(() => jest.useRealTimers());

  it('creates a draft seven days before the First Session and records its start', async () => {
    const event = buildEvent({ firstSessionInDays: 7 });
    respondWith({ events: [event] });

    const result = await run();

    expect(result).toMatchObject({ success: true, draftsCreated: 1 });
    expect(inserted).toEqual([
      expect.objectContaining({
        courseId: 1,
        roomId: ROOM,
        status: 'DRAFTED',
        generatedIntro: 'Komm vorbei!',
        firstSessionStart: event.Sessions[0].startDateTime,
      }),
    ]);
  });

  it('creates the draft seven calendar days ahead for an evening Event too', async () => {
    // 19:00 in Berlin, so more than 7 × 24 hours after the 09:00 run.
    respondWith({ events: [buildEvent({ firstSessionInDays: 7.42 })] });

    expect((await run()).draftsCreated).toBe(1);
  });

  it('posts, corrects and reminds before it writes drafts, so slow intros hold nothing up', async () => {
    const fresh = buildEvent({ id: 1, firstSessionInDays: 6 });
    const due = buildEvent({ id: 2, firstSessionInDays: 4 });
    const undecided = buildEvent({ id: 3, firstSessionInDays: 6 });
    const announced = buildEvent({ id: 4, firstSessionInDays: 3 });
    const row = (event, status, overrides = {}) => ({
      id: 70 + event.id, courseId: event.id, roomId: ROOM, status, generatedIntro: 'Text', editedIntro: null,
      firstSessionStart: event.Sessions[0].startDateTime, reminderSentAt: null, ...overrides,
    });
    respondWith({
      events: [fresh, due, undecided, announced],
      existing: [
        row(due, 'APPROVED'),
        row(undecided, 'DRAFTED'),
        row(announced, 'POSTED', {
          matrixEventId: '$posted',
          postedFacts: { firstSessionStart: inDays(2), firstSessionEnd: null, places: [] },
        }),
      ],
    });
    mockComplete.mockImplementation(() => {
      expect(mockSendNewsMessage).toHaveBeenCalledTimes(1);
      expect(mockSendNewsThreadReply).toHaveBeenCalledTimes(1);
      expect(mockQueueEmail.mock.calls.map(([mail]) => mail.templateType)).toContain('EVENT_ANNOUNCEMENT_REMINDER');
      return Promise.resolve({ text: 'Komm vorbei!' });
    });

    expect(await run()).toMatchObject({ draftsCreated: 1, posted: 1, corrections: 1, remindersSent: 1, failed: 0 });
  });

  it('waits while the First Session is more than seven days away', async () => {
    respondWith({ events: [buildEvent({ firstSessionInDays: 8 })] });

    const result = await run();

    expect(result.draftsCreated).toBe(0);
    expect(mockComplete).not.toHaveBeenCalled();
    expect(inserted).toEqual([]);
  });

  it('catches up an Event created inside the window or missed by an earlier run', async () => {
    respondWith({ events: [buildEvent({ firstSessionInDays: 2 })] });

    const result = await run();

    expect(result.draftsCreated).toBe(1);
  });

  it('does nothing in the run where it is not 09:00 in Berlin', async () => {
    jest.setSystemTime(OFF_HOUR);
    respondWith({ events: [buildEvent()] });

    const result = await runEventAnnouncements({ body: {} }, mockLogger);

    expect(result).toMatchObject({ success: true, skipped: expect.any(String) });
    expect(mockGraphqlRequest).not.toHaveBeenCalled();
  });

  it('skips Events of organizations that do not announce their Events', async () => {
    respondWith({ events: [buildEvent({ announceEvents: false })] });

    expect((await run()).draftsCreated).toBe(0);
    expect(inserted).toEqual([]);
  });

  it.each([
    ['an empty room', ''],
    ['no room', null],
  ])('is off with %s', async (_label, room) => {
    respondWith({ room, events: [buildEvent()] });

    const result = await run();

    expect(result).toMatchObject({ success: true, skipped: expect.any(String) });
    expect(mockComplete).not.toHaveBeenCalled();
    expect(inserted).toEqual([]);
  });

  it('creates at most one record per Event and room', async () => {
    respondWith({
      events: [buildEvent({ id: 1 }), buildEvent({ id: 2 })],
      existing: [
        { courseId: 1, roomId: ROOM },
        { courseId: 2, roomId: '!other:opencampus.sh' },
      ],
    });

    const result = await run();

    expect(result.draftsCreated).toBe(1);
    expect(inserted.map((row) => row.courseId)).toEqual([2]);
    expect(mockComplete).toHaveBeenCalledTimes(1);
  });

  describe('a rejected draft', () => {
    const rejected = (event, overrides = {}) => ({
      id: 50,
      courseId: event.id,
      roomId: ROOM,
      status: 'REJECTED',
      generatedIntro: 'Alter Text',
      editedIntro: 'Bearbeitet',
      decidedByUserId: 'approver-1',
      decidedAt: inDays(-1),
      reminderSentAt: inDays(-1),
      firstSessionStart: event.Sessions[0].startDateTime,
      ...overrides,
    });

    it('stays rejected while the First Session stays where it was', async () => {
      const event = buildEvent({ firstSessionInDays: 5 });
      const row = rejected(event);
      respondWith({ events: [event], existing: [row] });

      const result = await run();

      expect(result.draftsCreated).toBe(0);
      expect(mockComplete).not.toHaveBeenCalled();
      expect(mockQueueEmail).not.toHaveBeenCalled();
      expect(row).toMatchObject({ status: 'REJECTED', generatedIntro: 'Alter Text' });
    });

    it('becomes a fresh draft once the First Session has moved, and the Approvers are told', async () => {
      const event = buildEvent({ firstSessionInDays: 6 });
      const row = rejected(event, { firstSessionStart: inDays(3) });
      respondWith({ events: [event], existing: [row] });

      const result = await run();

      expect(result.draftsCreated).toBe(1);
      expect(row).toEqual({
        ...rejected(event),
        status: 'DRAFTED',
        generatedIntro: 'Komm vorbei!',
        editedIntro: null,
        decidedByUserId: null,
        decidedAt: null,
        reminderSentAt: null,
      });
      expect(mockQueueEmail.mock.calls.map(([args]) => [args.templateType, args.recipientEmail])).toEqual([
        ['EVENT_ANNOUNCEMENT_DRAFTED', 'a@example.com'],
        ['EVENT_ANNOUNCEMENT_DRAFTED', 'b@example.com'],
      ]);
    });

    it('is left alone when another run renewed it first', async () => {
      const event = buildEvent({ firstSessionInDays: 6 });
      const row = rejected(event, { firstSessionStart: inDays(3) });
      respondWith({ events: [event], existing: [row] });
      const answer = mockGraphqlRequest.getMockImplementation();
      mockGraphqlRequest.mockImplementation((query, variables) =>
        query.includes('RenewEventAnnouncementDraft')
          ? Promise.resolve({ update_EventAnnouncement: { affected_rows: 0 } })
          : answer(query, variables)
      );

      expect((await run()).draftsCreated).toBe(0);
      expect(mockQueueEmail).not.toHaveBeenCalled();
    });
  });

  describe('the Approver reminder', () => {
    const undecided = (event, overrides = {}) => ({
      id: 60 + event.id,
      courseId: event.id,
      roomId: ROOM,
      status: 'DRAFTED',
      generatedIntro: 'Komm vorbei!',
      editedIntro: null,
      reminderSentAt: null,
      firstSessionStart: event.Sessions[0].startDateTime,
      ...overrides,
    });
    const reminders = () =>
      mockQueueEmail.mock.calls.filter(([args]) => args.templateType === 'EVENT_ANNOUNCEMENT_REMINDER');

    it('reminds every Approver once, six days before the First Session, of an undecided draft', async () => {
      // 19:30 in Berlin six days ahead: due today, though more than 6 × 24 hours away.
      const event = buildEvent({ firstSessionInDays: 6.44 });
      const row = undecided(event);
      respondWith({ events: [event], existing: [row] });

      const first = await run();

      expect(first.remindersSent).toBe(1);
      expect(reminders().map(([args]) => args.recipientEmail)).toEqual(['a@example.com', 'b@example.com']);
      const [args] = reminders()[0];
      expect(args).toMatchObject({
        includeTemplateCopies: true,
        metadata: { type: 'EVENT_ANNOUNCEMENT_REMINDER', eventAnnouncementId: row.id, recipient: 'a@example.com' },
      });
      expect(args.variableReplacer('[EventAnnouncement:DraftsLink]')).toBe('https://edu.opencampus.sh/manage/news-drafts');
      expect(row.reminderSentAt).toBe(NOW.toISOString());

      mockQueueEmail.mockClear();
      const second = await run();

      expect(second.remindersSent).toBe(0);
      expect(reminders()).toEqual([]);
    });

    it('catches up a reminder a missed run did not send', async () => {
      const event = buildEvent({ firstSessionInDays: 4 });
      respondWith({ events: [event], existing: [undecided(event)] });

      expect((await run()).remindersSent).toBe(1);
    });

    it('waits while the First Session is more than six days away', async () => {
      const event = buildEvent({ firstSessionInDays: 7 });
      respondWith({ events: [event], existing: [undecided(event)] });

      expect((await run()).remindersSent).toBe(0);
      expect(reminders()).toEqual([]);
    });

    it.each(['APPROVED', 'REJECTED', 'POSTED', 'FAILED'])('does not remind of a %s draft', async (status) => {
      const event = buildEvent({ firstSessionInDays: 6 });
      respondWith({ events: [event], existing: [undecided(event, { status, decidedAt: inDays(-1) })] });

      expect((await run()).remindersSent).toBe(0);
      expect(reminders()).toEqual([]);
    });

    it('does not remind once the draft could no longer be posted (less than 24 hours left)', async () => {
      const event = buildEvent({ firstSessionInDays: 0.5 });
      respondWith({ events: [event], existing: [undecided(event)] });

      expect((await run()).remindersSent).toBe(0);
    });

    it('does not remind of a draft written in the same run', async () => {
      respondWith({ events: [buildEvent({ firstSessionInDays: 3 })] });

      const result = await run();

      expect(result).toMatchObject({ draftsCreated: 1, remindersSent: 0 });
      expect(reminders()).toEqual([]);
    });
  });

  describe('posting an approved announcement', () => {
    const approved = (event, overrides = {}) => ({
      id: 70 + event.id,
      courseId: event.id,
      roomId: ROOM,
      status: 'APPROVED',
      generatedIntro: 'Generiert.',
      editedIntro: 'Vom Approver bearbeitet.',
      decidedByUserId: 'approver-1',
      decidedAt: inDays(-1),
      reminderSentAt: null,
      firstSessionStart: event.Sessions[0].startDateTime,
      matrixEventId: null,
      postedAt: null,
      postedFacts: null,
      postError: null,
      ...overrides,
    });

    it('posts it as the News bot at 09:00 five days before the First Session, and stores the event ID and facts', async () => {
      // 19:00 in Berlin five days ahead: due today, though more than 5 × 24 hours away.
      const event = buildEvent({ firstSessionInDays: 5.42 });
      event.Sessions[0].SessionAddresses = [{ address: 'Wissenschaftspark, Kiel', locationOption: 'INPERSON' }];
      const row = approved(event);
      respondWith({ events: [event], existing: [row] });

      const result = await run();

      expect(result).toMatchObject({ success: true, posted: 1, postFailed: 0 });
      expect(mockSendNewsMessage).toHaveBeenCalledTimes(1);
      const [bot, message] = mockSendNewsMessage.mock.calls[0];
      expect(bot).toBe(BOT);
      expect(message).toMatchObject({ roomId: ROOM, txnId: `eduhub-event-announcement-${row.id}` });
      // One slow Matrix request must not use up the whole run.
      expect(message.signal).toBeInstanceOf(AbortSignal);
      expect(message.body).toContain('Vom Approver bearbeitet.');
      expect(message.body).not.toContain('Generiert.');
      expect(message.body).toContain('📍 Wissenschaftspark, Kiel');
      expect(message.body).toContain('https://edu.opencampus.sh/event/1?ref=matrix-news');
      expect(message.formattedBody).toContain('<strong>Event 1</strong>');
      expect(row).toMatchObject({
        status: 'POSTED',
        matrixEventId: '$announcement',
        postedAt: NOW.toISOString(),
        postedFacts: {
          firstSessionStart: event.Sessions[0].startDateTime,
          firstSessionEnd: null,
          places: ['Wissenschaftspark, Kiel'],
        },
        postError: null,
        decidedAt: inDays(-1),
      });
    });

    it('waits while the First Session is more than five days away', async () => {
      const event = buildEvent({ firstSessionInDays: 6 });
      const row = approved(event);
      respondWith({ events: [event], existing: [row] });

      expect((await run()).posted).toBe(0);
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
      expect(row.status).toBe('APPROVED');
    });

    it('catches up an announcement a missed run did not post', async () => {
      const event = buildEvent({ firstSessionInDays: 3 });
      const row = approved(event);
      respondWith({ events: [event], existing: [row] });

      expect((await run()).posted).toBe(1);
      expect(row.status).toBe('POSTED');
    });

    it('does not post less than 24 hours before the First Session', async () => {
      const event = buildEvent({ firstSessionInDays: 0.9 });
      const row = approved(event);
      respondWith({ events: [event], existing: [row] });

      expect((await run()).posted).toBe(0);
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
      expect(row.status).toBe('APPROVED');
    });

    it.each(['DRAFTED', 'REJECTED', 'POSTED'])('does not post a %s announcement', async (status) => {
      const event = buildEvent({ firstSessionInDays: 3 });
      respondWith({ events: [event], existing: [approved(event, { status })] });

      expect((await run()).posted).toBe(0);
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
    });

    it('marks a failed send as FAILED with the error, and carries on with the next Event', async () => {
      const first = buildEvent({ id: 1, firstSessionInDays: 3 });
      const second = buildEvent({ id: 2, firstSessionInDays: 4 });
      const failing = approved(first);
      const working = approved(second);
      mockSendNewsMessage.mockRejectedValueOnce(new Error('M_FORBIDDEN: User @news:opencampus.sh not in room'));
      respondWith({ events: [first, second], existing: [failing, working] });

      const result = await run();

      expect(result).toMatchObject({ success: true, posted: 1, postFailed: 1 });
      expect(failing).toMatchObject({
        status: 'FAILED',
        matrixEventId: null,
        postError: 'M_FORBIDDEN: User @news:opencampus.sh not in room',
        decidedAt: inDays(-1),
      });
      expect(working.status).toBe('POSTED');
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining(`announcement ${failing.id}`),
        expect.objectContaining({ error: 'M_FORBIDDEN: User @news:opencampus.sh not in room' })
      );
    });

    it('tries a FAILED announcement again and clears its error once it is posted', async () => {
      const event = buildEvent({ firstSessionInDays: 3 });
      const row = approved(event, { status: 'FAILED', postError: 'M_FORBIDDEN: not in room' });
      respondWith({ events: [event], existing: [row] });

      expect((await run()).posted).toBe(1);
      expect(row).toMatchObject({ status: 'POSTED', matrixEventId: '$announcement', postError: null });
    });

    it('posts nothing without the bot token, logs why and shows it on the announcement', async () => {
      mockNewsBotConfig.mockImplementation(() => {
        throw new Error('MATRIX_NEWS_BOT_ACCESS_TOKEN is not set');
      });
      const event = buildEvent({ firstSessionInDays: 3 });
      const row = approved(event);
      respondWith({ events: [event], existing: [row] });

      const result = await run();

      expect(result).toMatchObject({ posted: 0, postFailed: 1 });
      expect(mockSendNewsMessage).not.toHaveBeenCalled();
      expect(row).toMatchObject({ status: 'FAILED', postError: 'MATRIX_NEWS_BOT_ACCESS_TOKEN is not set' });
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('not posted'),
        expect.objectContaining({ error: 'MATRIX_NEWS_BOT_ACCESS_TOKEN is not set' })
      );
    });

    it('still posts when the intro model is not configured', async () => {
      mockLlmConfig.mockReturnValue(null);
      const event = buildEvent({ firstSessionInDays: 3 });
      const row = approved(event);
      respondWith({ events: [event, buildEvent({ id: 2, firstSessionInDays: 7 })], existing: [row] });

      const result = await run();

      expect(result).toMatchObject({ posted: 1, draftsCreated: 0 });
      expect(row.status).toBe('POSTED');
      expect(mockComplete).not.toHaveBeenCalled();
    });
  });

  describe('a posted announcement', () => {
    /** A POSTED row of `event`, with the facts as they were when it was posted. */
    const posted = (event, overrides = {}) => ({
      id: 80 + event.id,
      courseId: event.id,
      roomId: ROOM,
      status: 'POSTED',
      generatedIntro: 'Generiert.',
      editedIntro: null,
      decidedAt: inDays(-3),
      firstSessionStart: event.Sessions[0].startDateTime,
      matrixEventId: '$announcement',
      postedAt: inDays(-1),
      postedFacts: {
        firstSessionStart: event.Sessions[0].startDateTime,
        firstSessionEnd: event.Sessions[0].endDateTime,
        places: event.Sessions[0].SessionAddresses.map((sa) => sa.address),
      },
      postError: null,
      unpublishedNotifiedAt: null,
      cancellationNoticeMatrixEventId: null,
      ...overrides,
    });

    describe('Announcement Corrections', () => {
      it('replies in the thread with the new time when the First Session moved', async () => {
        const before = buildEvent({ firstSessionInDays: 3, endInHours: 2, addresses: ['Kiel'] });
        const row = posted(before);
        // Now 3.25 days ahead (an hour later on the same day), still two hours long.
        const after = buildEvent({ firstSessionInDays: 3 + 1 / 24, endInHours: 2, addresses: ['Kiel'] });
        respondWith({ events: [after], existing: [row] });

        const result = await run();

        expect(result).toMatchObject({ success: true, corrections: 1 });
        expect(mockSendNewsMessage).not.toHaveBeenCalled();
        expect(mockSendNewsThreadReply).toHaveBeenCalledTimes(1);
        const [bot, reply] = mockSendNewsThreadReply.mock.calls[0];
        expect(bot).toEqual(BOT);
        expect(reply).toMatchObject({ roomId: ROOM, threadRootId: '$announcement' });
        // 2027-01-10 at 09:00 + 1 h UTC is Sunday 10:00–12:00 in Berlin.
        expect(reply.body).toBe('⚠️ Neue Uhrzeit: So., 10.01.2027, 10:00–12:00');
        expect(reply.formattedBody).toContain('⚠️ Neue Uhrzeit: So., 10.01.2027, 10:00–12:00');
        expect(reply.body).not.toContain('Ort');
        expect(reply.txnId).toMatch(/^eduhub-event-announcement-81-correction-/);
        expect(reply.signal).toBeInstanceOf(AbortSignal);
      });

      it('replies with the new place when the First Session moved elsewhere, in the Event\'s language', async () => {
        const before = buildEvent({ firstSessionInDays: 3, language: 'EN', addresses: ['Kiel'] });
        const row = posted(before);
        const after = buildEvent({ firstSessionInDays: 3, language: 'EN', addresses: ['Heide', 'Kiel'] });
        respondWith({ events: [after], existing: [row] });

        expect((await run()).corrections).toBe(1);
        const [, reply] = mockSendNewsThreadReply.mock.calls[0];
        expect(reply.body).toBe('⚠️ New place: Heide · Kiel');
      });

      it('names both in one reply when time and place changed', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3, addresses: ['Kiel'] }));
        respondWith({ events: [buildEvent({ firstSessionInDays: 4, addresses: ['Heide'] })], existing: [row] });

        await run();

        const [, reply] = mockSendNewsThreadReply.mock.calls[0];
        expect(reply.body.split('\n')).toEqual([
          expect.stringMatching(/^⚠️ Neue Uhrzeit: /),
          '⚠️ Neuer Ort: Heide',
        ]);
      });

      it('posts nothing while the facts are unchanged', async () => {
        const event = buildEvent({ firstSessionInDays: 3, endInHours: 2, addresses: ['Kiel', 'Online'] });
        // Places in another order, timestamps in another notation: the same facts.
        const row = posted(event, {
          postedFacts: {
            firstSessionStart: event.Sessions[0].startDateTime.replace('Z', '+00:00'),
            firstSessionEnd: event.Sessions[0].endDateTime,
            places: ['Online', 'Kiel'],
          },
        });
        respondWith({ events: [event], existing: [row] });

        const result = await run();

        expect(result.corrections).toBe(0);
        expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
        expect(mockQueueEmail).not.toHaveBeenCalled();
      });

      it('updates the snapshot, so the same change is corrected only once', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3, addresses: ['Kiel'] }));
        const after = buildEvent({ firstSessionInDays: 3, addresses: ['Heide'] });
        respondWith({ events: [after], existing: [row] });

        await run();
        expect(row.postedFacts).toEqual({
          firstSessionStart: after.Sessions[0].startDateTime,
          firstSessionEnd: null,
          places: ['Heide'],
        });
        expect(row).toMatchObject({ status: 'POSTED', matrixEventId: '$announcement' });

        await run();
        expect(mockSendNewsThreadReply).toHaveBeenCalledTimes(1);
      });

      it('emails every Approver what was posted', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3, addresses: ['Kiel'] }));
        respondWith({ events: [buildEvent({ firstSessionInDays: 3, addresses: ['Heide & Co'] })], existing: [row] });

        const result = await run();

        expect(result.emailsQueued).toBe(2);
        expect(mockQueueEmail.mock.calls.map(([args]) => args.recipientEmail)).toEqual([
          'a@example.com',
          'b@example.com',
        ]);
        const [first] = mockQueueEmail.mock.calls[0];
        expect(first).toMatchObject({
          templateType: 'EVENT_ANNOUNCEMENT_CORRECTED',
          metadata: { type: 'EVENT_ANNOUNCEMENT_CORRECTED', eventAnnouncementId: 81, recipient: 'a@example.com' },
        });
        expect(first.variableReplacer('[EventAnnouncement:CorrectionText]')).toBe(
          '⚠️ Neuer Ort: Heide &amp; Co'
        );
        expect(first.variableReplacer('[EventAnnouncement:CorrectionText]', { html: false })).toBe(
          '⚠️ Neuer Ort: Heide & Co'
        );
        expect(first.variableReplacer('[EventAnnouncement:DraftsLink]')).toBe(
          'https://edu.opencampus.sh/manage/news-drafts'
        );
      });

      it('keeps the snapshot and emails nobody when the reply fails, so the next run tries again', async () => {
        mockSendNewsThreadReply.mockRejectedValueOnce(new Error('M_FORBIDDEN: not in room'));
        const row = posted(buildEvent({ firstSessionInDays: 3, addresses: ['Kiel'] }));
        respondWith({ events: [buildEvent({ firstSessionInDays: 3, addresses: ['Heide'] })], existing: [row] });

        const result = await run();

        expect(result).toMatchObject({ success: true, corrections: 0, failed: 1 });
        expect(row.postedFacts.places).toEqual(['Kiel']);
        expect(row.status).toBe('POSTED');
        expect(mockQueueEmail).not.toHaveBeenCalled();
        expect(mockLogger.error).toHaveBeenCalledWith(
          expect.stringContaining('correction'),
          expect.objectContaining({ error: 'M_FORBIDDEN: not in room' })
        );
      });

      it('watches Events whose First Session moved beyond the drafting window', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }));
        respondWith({ courses: [buildEvent({ firstSessionInDays: 14 })], existing: [row] });

        expect((await run()).corrections).toBe(1);
      });

      it('leaves Events alone whose First Session has started', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }));
        respondWith({ courses: [buildEvent({ firstSessionInDays: -0.1 })], existing: [row] });

        expect((await run()).corrections).toBe(0);
        expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
      });

      it('corrects nothing once a cancellation notice was posted', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }), { cancellationNoticeMatrixEventId: '$cancelled' });
        respondWith({ events: [buildEvent({ firstSessionInDays: 4 })], existing: [row] });

        expect((await run()).corrections).toBe(0);
        expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
      });
    });

    describe('an Event unpublished after posting', () => {
      it.each([
        ['the Course', { coursePublished: false }],
        ['its Program', { programPublished: false }],
      ])('emails the Approvers once when %s is unpublished, and posts nothing', async (_label, options) => {
        const event = buildEvent({ firstSessionInDays: 3, ...options });
        const row = posted(buildEvent({ firstSessionInDays: 3 }));
        respondWith({ courses: [event], existing: [row] });

        const first = await run();

        expect(first).toMatchObject({ success: true, unpublishedNotices: 1, emailsQueued: 2 });
        expect(mockQueueEmail.mock.calls.map(([args]) => args.templateType)).toEqual([
          'EVENT_ANNOUNCEMENT_UNPUBLISHED',
          'EVENT_ANNOUNCEMENT_UNPUBLISHED',
        ]);
        expect(mockQueueEmail.mock.calls[0][0].variableReplacer('[Enrollment:CourseId--Course:Name]')).toBe('Event 1');
        expect(row.unpublishedNotifiedAt).toBe(NOW.toISOString());
        expect(row.status).toBe('POSTED');

        const second = await run();

        expect(second.unpublishedNotices).toBe(0);
        expect(mockQueueEmail).toHaveBeenCalledTimes(2);
        expect(mockSendNewsMessage).not.toHaveBeenCalled();
        expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
      });

      it('tells the Approvers again when the Event is unpublished again after being published again', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }), { unpublishedNotifiedAt: inDays(-2) });
        respondWith({ courses: [buildEvent({ firstSessionInDays: 3 })], existing: [row] });

        await run();
        expect(row.unpublishedNotifiedAt).toBeNull();

        respondWith({ courses: [buildEvent({ firstSessionInDays: 3, coursePublished: false })], existing: [row] });
        expect((await run()).unpublishedNotices).toBe(1);
      });

      it('tells the Approvers when the First Session has started but later ones are ahead', async () => {
        const event = buildEvent({ firstSessionInDays: -1, coursePublished: false });
        event.Sessions.push({ ...event.Sessions[0], id: 11, startDateTime: inDays(6) });
        respondWith({ courses: [event], existing: [posted(event)] });

        expect((await run()).unpublishedNotices).toBe(1);
        expect(mockQueueEmail).toHaveBeenCalledTimes(2);
      });

      it('tells the Approvers when the Sessions were deleted too, naming the announced date', async () => {
        const announced = buildEvent({ firstSessionInDays: 3 });
        const event = { ...buildEvent({ coursePublished: false }), Sessions: [] };
        respondWith({ courses: [event], existing: [posted(announced)] });

        expect((await run()).unpublishedNotices).toBe(1);
        const { variableReplacer } = mockQueueEmail.mock.calls[0][0];
        expect(variableReplacer('[Session:DateTimeRange]')).toContain('10');
      });

      it('stays silent about deleted Sessions when the announced date has passed', async () => {
        const announced = buildEvent({ firstSessionInDays: -3 });
        const event = { ...buildEvent({ coursePublished: false }), Sessions: [] };
        respondWith({ courses: [event], existing: [posted(announced)] });

        expect((await run()).unpublishedNotices).toBe(0);
        expect(mockQueueEmail).not.toHaveBeenCalled();
      });

      it('posts no correction for an unpublished Event, even when its facts changed', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }), { unpublishedNotifiedAt: inDays(-1) });
        respondWith({ courses: [buildEvent({ firstSessionInDays: 4, coursePublished: false })], existing: [row] });

        const result = await run();

        expect(result).toMatchObject({ corrections: 0, unpublishedNotices: 0 });
        expect(mockSendNewsThreadReply).not.toHaveBeenCalled();
        expect(mockQueueEmail).not.toHaveBeenCalled();
      });

      it('does not tell the Approvers about an Event whose organization merely stopped announcing', async () => {
        const row = posted(buildEvent({ firstSessionInDays: 3 }));
        respondWith({ courses: [buildEvent({ firstSessionInDays: 3, announceEvents: false })], existing: [row] });

        expect((await run()).unpublishedNotices).toBe(0);
        expect(mockQueueEmail).not.toHaveBeenCalled();
      });
    });
  });

  it('sends no email when the record already existed (insert conflict)', async () => {
    respondWith({ events: [buildEvent({ id: 1 })] });
    inserted.push({ courseId: 1, roomId: ROOM });

    const result = await run();

    expect(result.draftsCreated).toBe(0);
    expect(mockQueueEmail).not.toHaveBeenCalled();
  });

  it.each([
    ['an unpublished Course', { coursePublished: false }],
    ['an unpublished Program', { programPublished: false }],
    ['a Course that is not an Event', { programType: 'COURSES' }],
    ['an Event whose First Session has started', { firstSessionInDays: -0.1 }],
  ])('skips %s', async (_label, options) => {
    respondWith({ events: [buildEvent(options)] });

    expect((await run()).draftsCreated).toBe(0);
    expect(inserted).toEqual([]);
  });

  it('emails every Approver once per new draft, with a link to the News drafts page', async () => {
    respondWith({ events: [buildEvent()] });

    const result = await run();

    expect(result.emailsQueued).toBe(2);
    expect(mockQueueEmail.mock.calls.map(([args]) => args.recipientEmail)).toEqual(['a@example.com', 'b@example.com']);
    const [first] = mockQueueEmail.mock.calls[0];
    expect(first).toMatchObject({
      templateType: 'EVENT_ANNOUNCEMENT_DRAFTED',
      includeTemplateCopies: true,
      metadata: { type: 'EVENT_ANNOUNCEMENT_DRAFTED', eventAnnouncementId: 100, recipient: 'a@example.com' },
    });
    expect(mockQueueEmail.mock.calls[1][0].includeTemplateCopies).toBe(false);
    expect(first.variableReplacer('[EventAnnouncement:DraftsLink]')).toBe(
      'https://edu.opencampus.sh/manage/news-drafts'
    );
    expect(first.variableReplacer('[Enrollment:CourseId--Course:Name]')).toBe('Event 1');
  });

  it('still creates the draft when no Approver is set', async () => {
    respondWith({ approvers: [], events: [buildEvent()] });

    const result = await run();

    expect(result).toMatchObject({ draftsCreated: 1, emailsQueued: 0 });
  });

  it('leaves an Event for the next run when the intro cannot be written', async () => {
    mockComplete.mockRejectedValueOnce(new Error('The summary model answered 500'));
    respondWith({ events: [buildEvent({ id: 1 }), buildEvent({ id: 2 })] });

    const result = await run();

    expect(result).toMatchObject({ success: true, draftsCreated: 1, failed: 1 });
    expect(inserted.map((row) => row.courseId)).toEqual([2]);
  });

  it('carries on with the next Event when saving one draft fails', async () => {
    respondWith({ events: [buildEvent({ id: 1 }), buildEvent({ id: 2 })] });
    const answer = mockGraphqlRequest.getMockImplementation();
    mockGraphqlRequest.mockImplementation((query, variables) =>
      query.includes('InsertEventAnnouncementDraft') && variables.object.courseId === 1
        ? Promise.reject(new Error('constraint violation'))
        : answer(query, variables)
    );

    const result = await run();

    expect(result).toMatchObject({ success: true, draftsCreated: 1, failed: 1 });
    expect(inserted.map((row) => row.courseId)).toEqual([2]);
  });
});
