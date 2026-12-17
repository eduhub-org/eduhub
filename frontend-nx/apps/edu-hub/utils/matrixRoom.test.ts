import { isMobileDevice, isValidMatrixRoomId, matrixToRoomUrl, normalizeMatrixRoomId } from './matrixRoom';

describe('isValidMatrixRoomId', () => {
  it('accepts room ids with a server name, port or IP', () => {
    expect(isValidMatrixRoomId('!abc:example.org')).toBe(true);
    expect(isValidMatrixRoomId('!abc:example.org:8448')).toBe(true);
    expect(isValidMatrixRoomId('!abc:192.168.0.1')).toBe(true);
  });

  it('accepts room version 12 ids, which have no server name', () => {
    expect(isValidMatrixRoomId('!FGdr_TaXi2Zjq1y7jBVW7qXVJokAlTrYDkOCV6g0QWU')).toBe(true);
  });

  it('rejects anything that is not a room id', () => {
    expect(isValidMatrixRoomId('not-a-room')).toBe(false);
    expect(isValidMatrixRoomId('#alias:example.org')).toBe(false);
    expect(isValidMatrixRoomId('!abc def')).toBe(false);
    expect(isValidMatrixRoomId('!')).toBe(false);
    expect(isValidMatrixRoomId('   ')).toBe(false);
  });

  it('rejects ports the backend would reject', () => {
    expect(isValidMatrixRoomId('!abc:example.org:65536')).toBe(false);
    expect(isValidMatrixRoomId('!abc:example.org:0')).toBe(false);
  });
});

describe('normalizeMatrixRoomId', () => {
  it('reads a room version 12 id from a matrix.to link', () => {
    expect(normalizeMatrixRoomId('https://matrix.to/#/!localopaque123?via=example.org')).toBe('!localopaque123');
  });

  it('reads a room version 12 id from a matrix.to link to a message', () => {
    expect(normalizeMatrixRoomId('https://matrix.to/#/!localopaque123/$event?via=example.org')).toBe(
      '!localopaque123'
    );
  });

  it('reads a room id from an Element link', () => {
    expect(normalizeMatrixRoomId('https://element.example.org/#/room/!abc:example.org')).toBe('!abc:example.org');
  });
});

describe('matrixToRoomUrl', () => {
  it("routes via the room id's own server", () => {
    expect(matrixToRoomUrl('!abc:example.org', 'other.org')).toBe('https://matrix.to/#/!abc%3Aexample.org?via=example.org');
  });

  it('routes room version 12 ids via our server', () => {
    expect(matrixToRoomUrl('!abc', 'example.org')).toBe('https://matrix.to/#/!abc?via=example.org');
  });

  it('leaves via out when no server is known', () => {
    expect(matrixToRoomUrl('!abc', '')).toBe('https://matrix.to/#/!abc');
  });
});

describe('isMobileDevice', () => {
  const nav = (userAgent: string, maxTouchPoints = 0) => ({ userAgent, maxTouchPoints });

  it('recognises phones and tablets', () => {
    expect(isMobileDevice(nav('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36'))).toBe(true);
    expect(isMobileDevice(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(true);
    expect(isMobileDevice(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5))).toBe(true);
  });

  it('leaves desktops alone', () => {
    expect(isMobileDevice(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'))).toBe(false);
    expect(isMobileDevice(nav('Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0'))).toBe(false);
  });
});
