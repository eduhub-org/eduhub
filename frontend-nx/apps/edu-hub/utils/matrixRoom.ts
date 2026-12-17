/**
 * Normalize pasted Element/Matrix room input to a canonical room id (!opaque:server).
 */
export function normalizeMatrixRoomId(input: string | null | undefined): string | null {
  const trimmed = input?.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      const hash = u.hash || '';
      const hashNoQuery = hash.split('?')[0];
      const elementRoom = hashNoQuery.match(/^#\/room\/([^/#]+)/);
      if (elementRoom) {
        try {
          return decodeURIComponent(elementRoom[1]);
        } catch {
          return elementRoom[1];
        }
      }
      // matrix.to: https://matrix.to/#/!room:server?via=… (room version 12 ids have no :server)
      const matrixToRoom = hashNoQuery.match(/^#\/?(![^:/#?]+(?::[^?#/]+)?)/);
      if (matrixToRoom) {
        try {
          return decodeURIComponent(matrixToRoom[1]);
        } catch {
          return matrixToRoom[1];
        }
      }
      const pathMatch = u.pathname.match(/\/room\/([^/?#]+)/);
      if (pathMatch) {
        try {
          return decodeURIComponent(pathMatch[1]);
        } catch {
          return pathMatch[1];
        }
      }
    } catch {
      /* ignore */
    }
  }

  const noFragment = trimmed.split('#')[0];
  const withoutQuery = noFragment.split('?')[0].trim();

  if (withoutQuery.startsWith('!')) {
    return withoutQuery;
  }

  const slashRoom = withoutQuery.match(/(?:^|\/)room\/([^/?#]+)/i);
  if (slashRoom) {
    try {
      return decodeURIComponent(slashRoom[1]);
    } catch {
      return slashRoom[1];
    }
  }

  return withoutQuery;
}

/**
 * Basic shape check, matching isValidMatrixRoomId in
 * functions/callNodeFunction/lib/matrixRoomUtils.js: "!opaque:server" (server
 * may carry a port or be an IP), or "!opaque" alone as in room version 12.
 */
export function isValidMatrixRoomId(roomId: string | null | undefined): boolean {
  if (!roomId?.trim()) return false;
  const match = /^![^\s:#/?]+(?::([^\s#/?]+))?$/.exec(roomId.trim());
  if (!match) return false;
  // Like the backend, a port must be between 1 and 65535.
  const port = match[1]?.match(/:(\d+)$/)?.[1];
  return port === undefined || (Number(port) >= 1 && Number(port) <= 65535);
}

/** The room in the Element web app, or null when no Element URL is configured. */
export function elementRoomUrl(roomId: string): string | null {
  const elementBaseUrl = process.env.NEXT_PUBLIC_MATRIX_ELEMENT_CLIENT_URL?.replace(/\/+$/, '');
  return elementBaseUrl ? `${elementBaseUrl}/#/room/${roomId}` : null;
}

/**
 * The room as a matrix.to link, which phones hand to an installed Matrix app
 * such as Element X. `via` names a server that knows the room: the room id's
 * own server, or ours for room version 12 ids, which have none.
 */
export function matrixToRoomUrl(
  roomId: string,
  serverName: string | null | undefined = process.env.NEXT_PUBLIC_MATRIX_SERVER_NAME
): string {
  const via = roomId.match(/^![^:]+:(.+)$/)?.[1] ?? serverName?.trim();
  return `https://matrix.to/#/${encodeURIComponent(roomId)}${via ? `?via=${encodeURIComponent(via)}` : ''}`;
}

/** Whether the browser runs on a phone or tablet, where Matrix apps take matrix.to links. */
export function isMobileDevice(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  if (/Android|iPhone|iPad|iPod/i.test(nav.userAgent)) return true;
  // iPadOS reports itself as a Mac; only the touch screen gives it away.
  return /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1;
}
