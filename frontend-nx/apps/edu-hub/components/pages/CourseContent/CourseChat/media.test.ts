import { isSafeImageType, mediaPath, parseMxc } from './media';

describe('parseMxc', () => {
  it('splits an mxc URL', () => {
    expect(parseMxc('mxc://matrix.example.org/AbC123')).toEqual({ serverName: 'matrix.example.org', mediaId: 'AbC123' });
  });

  it('rejects anything else', () => {
    expect(parseMxc('https://matrix.example.org/AbC123')).toBeNull();
    expect(parseMxc('mxc://matrix.example.org/')).toBeNull();
    expect(parseMxc('mxc://matrix.example.org/a/b')).toBeNull();
  });
});

describe('mediaPath', () => {
  it('builds the authenticated media path', () => {
    expect(mediaPath({ serverName: 'matrix.example.org', mediaId: 'AbC' }, 'thumbnail')).toBe(
      '/media/thumbnail/matrix.example.org/AbC'
    );
  });
});

describe('isSafeImageType', () => {
  it('accepts raster images', () => {
    expect(isSafeImageType('image/png')).toBe(true);
    expect(isSafeImageType('IMAGE/JPEG; charset=binary')).toBe(true);
  });

  it('refuses types that can run script', () => {
    expect(isSafeImageType('text/html')).toBe(false);
    expect(isSafeImageType('image/svg+xml')).toBe(false);
    expect(isSafeImageType('application/xhtml+xml')).toBe(false);
    expect(isSafeImageType('')).toBe(false);
  });
});
