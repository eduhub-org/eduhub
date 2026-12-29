import { parseApproverEmails, parseNewsRoomId } from './announcementSettings';

describe('parseApproverEmails', () => {
  it('refuses an entry that is not an email address', () => {
    expect(parseApproverEmails('anna@example.org\nnot-an-email')).toEqual({
      emails: ['anna@example.org'],
      invalid: ['not-an-email'],
    });
  });

  it('keeps an address typed twice only once, whatever its case', () => {
    expect(parseApproverEmails('anna@example.org, Anna@Example.org; ben@example.org')).toEqual({
      emails: ['anna@example.org', 'ben@example.org'],
      invalid: [],
    });
  });
});

describe('parseNewsRoomId', () => {
  it('treats an empty field as no News Room, which turns announcements off', () => {
    expect(parseNewsRoomId('   ')).toEqual({ roomId: null, valid: true });
  });

  it('reads the room ID from a link copied out of Element', () => {
    expect(parseNewsRoomId('https://chat.opencampus.sh/#/room/!news123:opencampus.sh')).toEqual({
      roomId: '!news123:opencampus.sh',
      valid: true,
    });
  });

  it('refuses anything that is not a room ID, such as a room alias', () => {
    expect(parseNewsRoomId('#news:opencampus.sh').valid).toBe(false);
  });
});
