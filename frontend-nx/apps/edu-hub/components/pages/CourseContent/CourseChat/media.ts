/**
 * Helpers for chat images. Media on the homeserver is authenticated
 * (Matrix 1.11), so images are downloaded with the access token and shown
 * from blob URLs.
 */

export interface MxcParts {
  serverName: string;
  mediaId: string;
}

/** Splits `mxc://server/mediaId`; null for anything else. */
export const parseMxc = (mxcUrl: string): MxcParts | null => {
  const match = /^mxc:\/\/([^/]+)\/([^/?#]+)$/.exec(mxcUrl);
  return match ? { serverName: match[1], mediaId: match[2] } : null;
};

/** Path below `/_matrix/client/v1` for the full file or a thumbnail. */
export const mediaPath = ({ serverName, mediaId }: MxcParts, kind: 'download' | 'thumbnail'): string =>
  `/media/${kind}/${encodeURIComponent(serverName)}/${encodeURIComponent(mediaId)}`;

/**
 * Raster image types that are safe to open in a tab of their own. A blob URL
 * belongs to EduHub's origin and loses the homeserver's protective headers, so
 * anything else (HTML, SVG with script, …) sent as an "image" would run as
 * EduHub. Those are never opened.
 */
const SAFE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

export const isSafeImageType = (mimeType: string): boolean =>
  SAFE_IMAGE_TYPES.has(mimeType.split(';')[0].trim().toLowerCase());
