import { jest } from '@jest/globals';

process.env.GUEST_TOKEN_SECRET = 'test-guest-token-secret-at-least-32-characters';

const { default: registerGuestForCourse } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

describe('registerGuestForCourse', () => {
  it('gives no free place on an event that sells Tickets, whatever its registration type', async () => {
    const client = {
      request: jest.fn(async () => ({
        Course_by_pk: {
          id: 42,
          title: 'Guest event',
          published: true,
          guestRegistrationEnabled: true,
          registrationType: 'DIRECT_CONFIRMATION',
          sellsTickets: true,
          applicationEnd: '2099-01-01',
          Program: { published: true, type: 'EVENTS', organizationId: 7 },
        },
      })),
    };
    const input = { courseId: 42, firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.org', acceptTerms: true };

    const result = await registerGuestForCourse({ body: { input } }, logger, { client });

    expect(result).toMatchObject({ success: false, messageKey: 'GUEST_REGISTRATION_NOT_ENABLED' });
    // Only the course was read: no guest, no mail.
    expect(client.request).toHaveBeenCalledTimes(1);
  });
});
