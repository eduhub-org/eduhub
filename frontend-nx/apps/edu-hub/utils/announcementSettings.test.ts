import { parseApproverEmails, parseNewsChannelRoomId } from './announcementSettings';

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

describe('parseNewsChannelRoomId', () => {
  it('treats an empty field as no News Channel, which turns announcements off', () => {
    expect(parseNewsChannelRoomId('   ')).toEqual({ roomId: null, valid: true });
  });

  it('reads the room ID from a link copied out of Element', () => {
    expect(parseNewsChannelRoomId('https://chat.opencampus.sh/#/room/!news123:opencampus.sh')).toEqual({
      roomId: '!news123:opencampus.sh',
      valid: true,
    });
  });

  it('refuses anything that is not a room ID, such as a room alias', () => {
    expect(parseNewsChannelRoomId('#news:opencampus.sh').valid).toBe(false);
  });
});
