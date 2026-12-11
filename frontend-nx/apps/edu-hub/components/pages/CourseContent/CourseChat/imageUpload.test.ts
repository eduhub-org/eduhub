import {
  buildImageContent,
  fitWithin,
  ImageTooLargeError,
  MAX_IMAGE_BYTES,
  smallerEncodingFor,
  shouldStripMetadata,
  validateImageFile,
} from './imageUpload';

describe('validateImageFile', () => {
  it('accepts the raster types the chat can show', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
      expect(validateImageFile({ type, size: 1024 })).toBe('ok');
    }
  });

  it('refuses types that are not plain raster images', () => {
    expect(validateImageFile({ type: 'image/svg+xml', size: 1024 })).toBe('unsupported_type');
    expect(validateImageFile({ type: 'text/html', size: 1024 })).toBe('unsupported_type');
    expect(validateImageFile({ type: 'application/pdf', size: 1024 })).toBe('unsupported_type');
    expect(validateImageFile({ type: '', size: 1024 })).toBe('unsupported_type');
  });

  it('refuses empty files and files over the limit', () => {
    expect(validateImageFile({ type: 'image/png', size: 0 })).toBe('empty');
    expect(validateImageFile({ type: 'image/png', size: MAX_IMAGE_BYTES })).toBe('ok');
    expect(validateImageFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 })).toBe('too_large');
  });
});

describe('shouldStripMetadata', () => {
  it('re-encodes photos, which can carry the location', () => {
    expect(shouldStripMetadata('image/jpeg')).toBe(true);
    expect(shouldStripMetadata('image/png')).toBe(true);
    expect(shouldStripMetadata('image/webp')).toBe(true);
  });

  it('keeps GIFs as they are, so animations survive', () => {
    expect(shouldStripMetadata('image/gif')).toBe(false);
  });
});

describe('fitWithin', () => {
  it('keeps images that already fit', () => {
    expect(fitWithin(1200, 800, 4096)).toEqual({ width: 1200, height: 800 });
  });

  it('scales the longer side down and keeps the aspect ratio', () => {
    expect(fitWithin(8000, 6000, 4000)).toEqual({ width: 4000, height: 3000 });
    expect(fitWithin(3000, 9000, 4500)).toEqual({ width: 1500, height: 4500 });
  });
});

describe('buildImageContent', () => {
  it('builds an m.image message that Element understands', () => {
    expect(
      buildImageContent({
        mxcUrl: 'mxc://matrix.example.org/AbC',
        fileName: 'tafel.jpg',
        mimeType: 'image/jpeg',
        size: 2048,
        width: 640,
        height: 480,
      })
    ).toEqual({
      msgtype: 'm.image',
      body: 'tafel.jpg',
      url: 'mxc://matrix.example.org/AbC',
      info: { mimetype: 'image/jpeg', size: 2048, w: 640, h: 480 },
    });
  });

  it('falls back to a generic name when the file has none', () => {
    const content = buildImageContent({
      mxcUrl: 'mxc://matrix.example.org/AbC',
      fileName: '  ',
      mimeType: 'image/png',
      size: 1,
      width: 1,
      height: 1,
    });
    expect(content.body).toBe('image.png');
  });
});

describe('smallerEncodingFor', () => {
  it('keeps an encoded image that fits the limit', () => {
    expect(smallerEncodingFor({ type: 'image/png', size: MAX_IMAGE_BYTES })).toBeNull();
  });

  it('falls back to JPEG when a re-encoded PNG or WebP is too large', () => {
    expect(smallerEncodingFor({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 })).toBe('image/jpeg');
    expect(smallerEncodingFor({ type: 'image/webp', size: MAX_IMAGE_BYTES + 1 })).toBe('image/jpeg');
  });

  it('has no smaller encoding for a JPEG that is still too large', () => {
    expect(smallerEncodingFor({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1 })).toBeNull();
  });
});

describe('ImageTooLargeError', () => {
  it('can be told apart from other upload failures', () => {
    const error: unknown = new ImageTooLargeError();
    expect(error instanceof ImageTooLargeError).toBe(true);
    expect(error instanceof Error).toBe(true);
  });
});

describe('fitWithin with extreme proportions', () => {
  it('never scales a side down to zero pixels', () => {
    expect(fitWithin(10000, 1, 4096)).toEqual({ width: 4096, height: 1 });
    expect(fitWithin(1, 10000, 4096)).toEqual({ width: 1, height: 4096 });
  });
});
