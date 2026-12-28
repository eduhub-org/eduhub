import { jest } from '@jest/globals';

const { default: createPaidEnrollment } = await import('../index.js');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => document.match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const enroll = async (registrationType, { sellsTickets = false, status = 'APPLIED', applicationEnd = '2099-01-01', userId = USER_ID } = {}) => {
  const answers = {
    GetCourseRegistrationType: { Course_by_pk: { registrationType, sellsTickets } },
    CreateEnrollment: { insert_CourseEnrollment: { returning: [{ id: 99 }] } },
    GetEnrollmentState: { CourseEnrollment_by_pk: { status, Course: { applicationEnd } } },
  };
  const client = { request: jest.fn(async (document) => answers[operationName(document)]) };
  const req = {
    body: { session_variables: { 'x-hasura-user-id': USER_ID }, input: { courseId: 42, userId } },
  };
  const result = await createPaidEnrollment(req, logger, { client });
  return { result, operations: client.request.mock.calls.map(([document]) => operationName(document)) };
};

describe('createPaidEnrollment', () => {
  it('creates no unpaid application on a course with application and payment', async () => {
    const { result, operations } = await enroll('APPROVAL_WITH_INPUT_AND_PAYMENT');
    expect(result).toMatchObject({ success: false, messageKey: 'TICKET_REQUIRED', enrollmentId: null });
    expect(operations).not.toContain('CreateEnrollment');
  });

  it('creates no enrollment past the Ticket of a course with direct registration', async () => {
    const { result, operations } = await enroll('DIRECT_WITH_INPUT_AND_PAYMENT', { sellsTickets: true });
    expect(result).toMatchObject({ success: false, messageKey: 'TICKET_REQUIRED', enrollmentId: null });
    expect(operations).not.toContain('CreateEnrollment');
  });

  it('enrolls for direct registration with payment, without asking for a survey', async () => {
    const { result } = await enroll('DIRECT_WITH_INPUT_AND_PAYMENT');
    expect(result).toEqual({ success: true, enrollmentId: 99, messageKey: 'SUCCESS' });
  });

  it('takes a cancelled participant back while registration is open', async () => {
    const { result, operations } = await enroll('DIRECT_CONFIRMATION_AND_PAYMENT', { status: 'CANCELLED' });
    expect(result).toMatchObject({ success: true, enrollmentId: 99 });
    expect(operations).toContain('ReactivateCancelledEnrollment');
  });

  it('keeps a cancelled participant out once registration has closed', async () => {
    const { result, operations } = await enroll('DIRECT_CONFIRMATION_AND_PAYMENT', {
      status: 'CANCELLED',
      applicationEnd: '2020-01-01',
    });
    expect(result).toMatchObject({ success: false, messageKey: 'REGISTRATION_CLOSED', enrollmentId: null });
    expect(operations).not.toContain('ReactivateCancelledEnrollment');
  });

  it('enrolls nobody else', async () => {
    const { result, operations } = await enroll('DIRECT_CONFIRMATION_AND_PAYMENT', {
      userId: '22222222-2222-4222-8222-222222222222',
    });
    expect(result).toMatchObject({ success: false, messageKey: 'UNAUTHORIZED', enrollmentId: null });
    expect(operations).toEqual([]);
  });
});
