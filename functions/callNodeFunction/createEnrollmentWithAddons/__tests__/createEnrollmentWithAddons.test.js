import { jest } from '@jest/globals';

const { default: createEnrollmentWithAddons } = await import('../index.js');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => document.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const enroll = async (registrationType, sellsTickets = false) => {
  const answers = {
    GetCourseRegistrationType: { Course_by_pk: { registrationType, sellsTickets } },
    CreateEnrollment: { insert_CourseEnrollment: { returning: [{ id: 99 }] } },
    GetEnrollmentState: { CourseEnrollment_by_pk: { status: 'APPLIED', Course: { applicationEnd: '2099-01-01' } } },
  };
  const client = { request: jest.fn(async (document) => answers[operationName(document)]) };
  const req = {
    body: { session_variables: { 'x-hasura-user-id': USER_ID }, input: { courseId: 42, userId: USER_ID } },
  };
  const result = await createEnrollmentWithAddons(req, logger, { client });
  return { result, operations: client.request.mock.calls.map(([document]) => operationName(document)) };
};

describe('createEnrollmentWithAddons', () => {
  it('creates no unpaid application on a course with application and payment', async () => {
    const { result, operations } = await enroll('APPROVAL_WITH_INPUT_AND_PAYMENT');
    expect(result).toMatchObject({ success: false, messageKey: 'TICKET_REQUIRED', enrollmentId: null });
    expect(operations).not.toContain('CreateEnrollment');
  });

  it('creates no enrollment past the Ticket of a course with direct registration', async () => {
    const { result, operations } = await enroll('DIRECT_WITH_INPUT_AND_PAYMENT', true);
    expect(result).toMatchObject({ success: false, messageKey: 'TICKET_REQUIRED', enrollmentId: null });
    expect(operations).not.toContain('CreateEnrollment');
  });

  it('still enrolls for direct registration with payment', async () => {
    const { result } = await enroll('DIRECT_WITH_INPUT_AND_PAYMENT');
    expect(result).toMatchObject({ success: true, enrollmentId: 99 });
  });
});
