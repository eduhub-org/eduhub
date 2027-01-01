import { jest } from '@jest/globals';

const mockGraphqlRequest = jest.fn();
const mockValidateAndExtract = jest.fn();
const mockIsOrgAdminOfCourse = jest.fn();

const mockLogger = {
  info: jest.fn(),
  debug: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
};

jest.unstable_mockModule('graphql-request', () => {
  const actual = jest.requireActual('graphql-request');
  return {
    ...actual,
    GraphQLClient: jest.fn().mockImplementation(() => ({
      request: mockGraphqlRequest,
    })),
  };
});

jest.unstable_mockModule('../../lib/formbricks.js', () => ({
  validateAndExtractFormbricksSurvey: mockValidateAndExtract,
}));

jest.unstable_mockModule('../../lib/orgAdminScope.js', () => ({
  isOrgAdminOfCourse: mockIsOrgAdminOfCourse,
}));

const ADMIN = { 'x-hasura-role': 'admin', 'x-hasura-user-id': 'admin-1' };
const ORG_ADMIN = { 'x-hasura-role': 'org_admin', 'x-hasura-user-id': 'user-1' };

const { default: saveCourseFormbricksEnrollmentSurvey } = await import('../index.js');

describe('saveCourseFormbricksEnrollmentSurvey', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.HASURA_ENDPOINT = 'http://localhost:8080/v1/graphql';
    process.env.HASURA_ADMIN_SECRET = 'test-admin-secret';
    process.env.FORMBRICKS_API_KEY = 'fbk_test';
    process.env.FORMBRICKS_API_URL = 'https://formbricks.example.com';
    mockValidateAndExtract.mockReturnValue({
      baseUrl: 'https://formbricks.example.com',
      surveyId: 'survey_123',
    });
  });

  it('rejects invalid course id', async () => {
    const req = { body: { session_variables: ADMIN, input: { itemId: 'abc', text: 'https://formbricks.example.com/s/survey_123' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('MISSING_COURSE_ID');
  });

  it('saves for an org admin whose grant covers the course', async () => {
    mockIsOrgAdminOfCourse.mockResolvedValueOnce(true);
    mockGraphqlRequest.mockResolvedValueOnce({
      update_Course_by_pk: { id: 42, formbricksEnrollmentSurveyUrl: null },
    });

    const req = { body: { session_variables: ORG_ADMIN, input: { itemId: 42, text: '' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(true);
    expect(mockIsOrgAdminOfCourse).toHaveBeenCalledWith(expect.anything(), 'user-1', 42);
  });

  it.each([
    ['an org admin of another organization', ORG_ADMIN],
    ['a caller without a session', undefined],
  ])('refuses %s', async (_who, sessionVariables) => {
    mockIsOrgAdminOfCourse.mockResolvedValueOnce(false);

    const req = { body: { session_variables: sessionVariables, input: { itemId: 42, text: '' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result).toMatchObject({ success: false, messageKey: 'FORMBRICKS_UNAUTHORIZED' });
    expect(mockGraphqlRequest).not.toHaveBeenCalled();
  });

  it('clears survey url when text is empty', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      update_Course_by_pk: { id: 42, formbricksEnrollmentSurveyUrl: null },
    });

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: '   ' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(true);
    expect(result.formbricksEnrollmentSurveyUrl).toBeNull();
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(1);
    const variables = mockGraphqlRequest.mock.calls[0][1];
    expect(variables).toEqual({ courseId: 42, surveyUrl: null });
  });

  it('rejects non-formbricks link when parser fails', async () => {
    mockValidateAndExtract.mockReturnValueOnce(null);

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: 'https://example.com/forms/abc' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('INVALID_SURVEY_URL');
    expect(mockGraphqlRequest).not.toHaveBeenCalled();
  });

  it('rejects survey when token lacks access', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: jest.fn().mockResolvedValue('forbidden'),
    });

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: 'https://formbricks.example.com/s/survey_123' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('FORMBRICKS_AUTH_ERROR');
    expect(mockGraphqlRequest).not.toHaveBeenCalled();
  });

  it('rejects survey when mandatory hidden fields are missing', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        data: {
          id: 'survey_123',
          hiddenFields: {
            enabled: true,
            fieldIds: ['eduhubEnrollmentId'],
          },
        },
      }),
    });

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: 'https://formbricks.example.com/s/survey_123' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('FORMBRICKS_REQUIRED_HIDDEN_FIELDS_MISSING');
    expect(result.error).toContain('eduhubUserId');
    expect(result.error).toContain('eduhubCourseId');
    expect(mockGraphqlRequest).not.toHaveBeenCalled();
  });

  it('accepts survey when mandatory hidden fields are configured', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        data: {
          id: 'survey_123',
          hiddenFields: {
            enabled: true,
            fieldIds: ['eduhubUserId', 'eduhubCourseId', 'eduhubEnrollmentId'],
          },
        },
      }),
    });
    mockGraphqlRequest.mockResolvedValueOnce({
      update_Course_by_pk: { id: 42, formbricksEnrollmentSurveyUrl: 'https://formbricks.example.com/s/survey_123' },
    });

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: 'https://formbricks.example.com/s/survey_123' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(true);
    expect(result.formbricksEnrollmentSurveyUrl).toBe('https://formbricks.example.com/s/survey_123');
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(1);
  });

  it('saves canonical survey url after successful access validation', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        data: {
          id: 'survey_123',
          hiddenFields: {
            enabled: true,
            fieldIds: ['eduhubUserId', 'eduhubCourseId'],
          },
        },
      }),
    });
    mockGraphqlRequest.mockResolvedValueOnce({
      update_Course_by_pk: { id: 42, formbricksEnrollmentSurveyUrl: 'https://formbricks.example.com/s/survey_123' },
    });

    const req = { body: { session_variables: ADMIN, input: { itemId: 42, text: 'https://formbricks.example.com/s/survey_123?foo=bar' } } };
    const result = await saveCourseFormbricksEnrollmentSurvey(req, mockLogger);

    expect(result.success).toBe(true);
    expect(result.formbricksEnrollmentSurveyUrl).toBe('https://formbricks.example.com/s/survey_123');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://formbricks.example.com/api/v1/management/surveys/survey_123',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'x-api-key': 'fbk_test',
        }),
      })
    );

    const variables = mockGraphqlRequest.mock.calls[0][1];
    expect(variables).toEqual({
      courseId: 42,
      surveyUrl: 'https://formbricks.example.com/s/survey_123',
    });
  });
});
