/**
 * Sending images from the course chat. The checks and the message shape are
 * plain functions; `prepareImage` is the browser part that strips metadata.
 */

/** Largest file EduHub sends, before and after re-encoding. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Longest side after re-encoding; larger photos are scaled down. */
export const MAX_IMAGE_SIDE = 4096;

/** What the file picker offers and what may be sent: raster images the chat can show. */
export const UPLOADABLE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

export type ImageCheck = 'ok' | 'unsupported_type' | 'empty' | 'too_large';

const normalizeType = (mimeType: string): string => mimeType.split(';')[0].trim().toLowerCase();

export const validateImageFile = ({ type, size }: { type: string; size: number }): ImageCheck => {
  if (!(UPLOADABLE_IMAGE_TYPES as readonly string[]).includes(normalizeType(type))) return 'unsupported_type';
  if (size <= 0) return 'empty';
  if (size > MAX_IMAGE_BYTES) return 'too_large';
  return 'ok';
};

/**
 * Photos can carry EXIF data such as the place they were taken. Drawing them
 * onto a canvas and encoding them again drops it. GIFs stay as they are: a
 * canvas keeps only the first frame, and GIF has no EXIF block.
 */
export const shouldStripMetadata = (mimeType: string): boolean => normalizeType(mimeType) !== 'image/gif';

export const fitWithin = (width: number, height: number, maxSide: number): { width: number; height: number } => {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  // At least 1 px each: a 10000×1 image must not become 4096×0, which a canvas cannot encode.
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

export interface ImageContentInput {
  mxcUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
}

export interface ImageMessageContent {
  msgtype: 'm.image';
  body: string;
  url: string;
  info: { mimetype: string; size: number; w: number; h: number };
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/** The m.image event content; `info` lets Element size the image before it loads. */
export const buildImageContent = ({
  mxcUrl,
  fileName,
  mimeType,
  size,
  width,
  height,
}: ImageContentInput): ImageMessageContent => {
  const type = normalizeType(mimeType);
  const name = fileName.trim() || `image.${EXTENSIONS[type] ?? 'img'}`;
  return {
    msgtype: 'm.image',
    body: name,
    url: mxcUrl,
    info: { mimetype: type, size, w: width, h: height },
  };
};

export interface PreparedImage {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
}

/** Thrown when even the smallest encoding is over MAX_IMAGE_BYTES. */
export class ImageTooLargeError extends Error {
  constructor() {
    super('The image is too large after re-encoding');
    this.name = 'ImageTooLargeError';
    Object.setPrototypeOf(this, ImageTooLargeError.prototype);
  }
}

/**
 * A canvas can encode an image larger than the original: Safari writes WebP
 * as PNG, and canvas PNG compresses worse than most tools. Such an image is
 * encoded again as JPEG; a JPEG that is still too large has nothing smaller.
 */
export const smallerEncodingFor = ({ type, size }: { type: string; size: number }): 'image/jpeg' | null =>
  size > MAX_IMAGE_BYTES && normalizeType(type) !== 'image/jpeg' ? 'image/jpeg' : null;

const canvasToBlob = (canvas: HTMLCanvasElement, type: string): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));

/**
 * Reads the image in the browser. Photos are drawn onto a canvas (turned the
 * way the camera meant, scaled to MAX_IMAGE_SIDE) and encoded again, which
 * leaves the metadata behind. A browser that cannot encode the type (Safari
 * and WebP) returns PNG instead; the real type is taken from the result.
 * An encoding over MAX_IMAGE_BYTES is retried as JPEG, then refused.
 */
export const prepareImage = async (file: File): Promise<PreparedImage> => {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    if (!shouldStripMetadata(file.type)) {
      return { blob: file, mimeType: normalizeType(file.type), width: bitmap.width, height: bitmap.height };
    }
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_IMAGE_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    context.drawImage(bitmap, 0, 0, width, height);
    let blob = await canvasToBlob(canvas, normalizeType(file.type));
    if (!blob) throw new Error('Could not encode the image');
    const fallback = smallerEncodingFor(blob);
    if (fallback) {
      // JPEG has no transparency: put see-through parts on white instead of black.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      blob = await canvasToBlob(canvas, fallback);
      if (!blob) throw new Error('Could not encode the image');
    }
    if (blob.size > MAX_IMAGE_BYTES) throw new ImageTooLargeError();
    return { blob, mimeType: normalizeType(blob.type), width, height };
  } finally {
    bitmap.close();
  }
};
