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

const { default: previewEventAnnouncement } = await import('../index.js');

const ROW = {
  id: 7,
  generatedIntro: 'Komm vorbei!',
  Course: {
    id: 42,
    title: 'KI im Alltag',
    language: 'DE',
    learningGoals: null,
    Sessions: [{ id: 1, startDateTime: '2027-01-14T17:00:00Z', endDateTime: null, SessionAddresses: [], SessionSpeakers: [] }],
  },
};

describe('previewEventAnnouncement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.HASURA_ENDPOINT = 'http://localhost:8080/v1/graphql';
    process.env.HASURA_ADMIN_SECRET = 'test-admin-secret';
    process.env.FRONTEND_URL = 'https://edu.opencampus.sh';
  });

  it('renders the announcement from the current Event data and the generated intro', async () => {
    mockGraphqlRequest.mockResolvedValue({ EventAnnouncement_by_pk: ROW });

    const result = await previewEventAnnouncement({ body: { input: { eventAnnouncementId: 7 } } }, mockLogger);

    expect(mockGraphqlRequest).toHaveBeenCalledWith(expect.any(String), { id: 7 });
    expect(result.success).toBe(true);
    expect(result.body).toBe(
      'KI im Alltag\n\nKomm vorbei!\n\n📅 Do., 14.01.2027, 18:00\n\nInfos und Anmeldung: https://edu.opencampus.sh/event/42?ref=matrix-news'
    );
    expect(result.formattedBody).toContain('<strong>KI im Alltag</strong>');
  });

  it('renders the intro an Approver saved instead of the generated one', async () => {
    mockGraphqlRequest.mockResolvedValue({ EventAnnouncement_by_pk: { ...ROW, editedIntro: 'Sei dabei!' } });

    const result = await previewEventAnnouncement({ body: { input: { eventAnnouncementId: 7 } } }, mockLogger);

    expect(result.body).toContain('\n\nSei dabei!\n\n');
    expect(result.body).not.toContain('Komm vorbei!');
  });

  it('renders the intro it is given while an Approver edits it', async () => {
    mockGraphqlRequest.mockResolvedValue({ EventAnnouncement_by_pk: { ...ROW, editedIntro: 'Sei dabei!' } });

    const result = await previewEventAnnouncement(
      { body: { input: { eventAnnouncementId: 7, intro: ' Noch besser. ' } } },
      mockLogger
    );

    expect(result.body).toContain('\n\nNoch besser.\n\n');
  });

  it('answers with an error when the announcement does not exist', async () => {
    mockGraphqlRequest.mockResolvedValue({ EventAnnouncement_by_pk: null });

    const result = await previewEventAnnouncement({ body: { input: { eventAnnouncementId: 8 } } }, mockLogger);

    expect(result).toMatchObject({ success: false, messageKey: 'EVENT_ANNOUNCEMENT_NOT_FOUND' });
  });
});
