import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockQueueEmail = jest.fn();
const mockComplete = jest.fn();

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
  summaryLlmConfig: () => ({ provider: 'fake', model: 'test-model' }),
  complete: mockComplete,
}));

const { default: runEventAnnouncements } = await import('../index.js');

// 08:00 UTC on a winter day is 09:00 in Berlin: the run that acts.
const NOW = new Date('2027-01-07T08:00:00Z');
const OFF_HOUR = new Date('2027-01-07T07:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => new Date(NOW.getTime() + days * DAY).toISOString();
const ROOM = '!news:opencampus.sh';

const buildEvent = ({
  id = 1,
  firstSessionInDays = 7,
  coursePublished = true,
  programPublished = true,
  programType = 'EVENTS',
  announceEvents = true,
} = {}) => ({
  id,
  title: `Event ${id}`,
  tagline: 'Ein Abend über KI',
  language: 'DE',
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
      endDateTime: null,
      SessionAddresses: [],
      SessionSpeakers: [],
    },
  ],
});

let inserted;

/** Answers the handler's queries by operation name, like Hasura would. */
const respondWith = ({ room = ROOM, approvers = ['a@example.com', 'b@example.com'], events = [], existing = [] } = {}) => {
  inserted = [];
  mockGraphqlRequest.mockImplementation((query, variables) => {
    if (query.includes('EventAnnouncementSettings')) {
      return Promise.resolve({
        AppSettings: [{ newsChannelRoomId: room, announcementApproverEmails: approvers }],
      });
    }
    if (query.includes('EventAnnouncementCandidates')) return Promise.resolve({ Course: events });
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
