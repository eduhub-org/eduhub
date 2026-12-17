/**
 * Browser storage for the embedded Matrix chat.
 *
 * - The Matrix session (tokens, user and device) lives in localStorage, keyed
 *   by the EduHub user, so a later visit reuses it instead of logging in again
 *   and creating another device. It is removed on EduHub logout.
 * - The OAuth client registration is per homeserver auth server and app origin.
 * - A login in progress (PKCE verifier, device, return path) lives in
 *   sessionStorage under its OAuth `state` and is consumed by the callback.
 * - A login running in a popup marks its own tab in sessionStorage, so the
 *   callback knows to close the window instead of navigating on.
 *
 * Storage can be unavailable (private mode, blocked site data), so every
 * access is guarded and a failure behaves like "nothing stored".
 */

export interface MatrixSession {
  homeserverUrl: string;
  userId: string;
  deviceId: string;
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds when the access token expires, if the server said. */
  expiresAt?: number;
  oauthClientId: string;
  issuer: string;
}

export interface PendingMatrixLogin {
  eduHubUserId: string;
  homeserverUrl: string;
  issuer: string;
  clientId: string;
  deviceId: string;
  codeVerifier: string;
  returnTo: string;
  createdAt: number;
}

const SESSION_PREFIX = 'eduhub.matrix.session.';
const CLIENT_PREFIX = 'eduhub.matrix.oauthClient.';
const PENDING_PREFIX = 'eduhub.matrix.pendingLogin.';
const POPUP_KEY = 'eduhub.matrix.loginPopup';

/** A pending login older than this is ignored (the user abandoned it). */
const PENDING_MAX_AGE_MS = 30 * 60 * 1000;

const read = <T>(storage: () => Storage, key: string): T | null => {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (storage: () => Storage, key: string, value: unknown): void => {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Without storage the session simply does not survive a reload.
  }
};

const remove = (storage: () => Storage, key: string): void => {
  try {
    storage().removeItem(key);
  } catch {
    // Nothing stored that we could remove.
  }
};

const local = () => window.localStorage;
const session = () => window.sessionStorage;

export const loadMatrixSession = (eduHubUserId: string): MatrixSession | null =>
  read<MatrixSession>(local, SESSION_PREFIX + eduHubUserId);

export const saveMatrixSession = (eduHubUserId: string, matrixSession: MatrixSession): void =>
  write(local, SESSION_PREFIX + eduHubUserId, matrixSession);

export const clearMatrixSession = (eduHubUserId: string): void => remove(local, SESSION_PREFIX + eduHubUserId);

/** Whether a localStorage key (e.g. from a `storage` event) is this EduHub user's Matrix session. */
export const isMatrixSessionKey = (key: string | null, eduHubUserId: string): boolean =>
  key === SESSION_PREFIX + eduHubUserId;

/** EduHub user ids that have a Matrix session stored in this browser. */
export const listMatrixSessionOwners = (): string[] => {
  try {
    return Object.keys(window.localStorage)
      .filter((key) => key.startsWith(SESSION_PREFIX))
      .map((key) => key.slice(SESSION_PREFIX.length));
  } catch {
    return [];
  }
};

const clientKey = (issuer: string, origin: string) => `${CLIENT_PREFIX}${issuer}|${origin}`;

export const loadRegisteredClientId = (issuer: string, origin: string): string | null =>
  read<string>(local, clientKey(issuer, origin));

export const saveRegisteredClientId = (issuer: string, origin: string, clientId: string): void =>
  write(local, clientKey(issuer, origin), clientId);

export const forgetRegisteredClientId = (issuer: string, origin: string): void =>
  remove(local, clientKey(issuer, origin));

export const savePendingMatrixLogin = (state: string, pending: PendingMatrixLogin): void =>
  write(session, PENDING_PREFIX + state, pending);

/** Returns the pending login for this `state` once; a second call finds nothing. */
export const takePendingMatrixLogin = (state: string, now = Date.now()): PendingMatrixLogin | null => {
  const pending = read<PendingMatrixLogin>(session, PENDING_PREFIX + state);
  remove(session, PENDING_PREFIX + state);
  if (!pending || now - pending.createdAt > PENDING_MAX_AGE_MS) return null;
  return pending;
};

/**
 * Forgets the stored session only if it is still the one with this access
 * token. A tab whose session ended must not wipe a newer login that another
 * tab saved in the meantime.
 */
export const clearMatrixSessionIfCurrent = (eduHubUserId: string, accessToken: string | null): boolean => {
  const stored = loadMatrixSession(eduHubUserId);
  if (!stored || stored.accessToken !== accessToken) return false;
  clearMatrixSession(eduHubUserId);
  return true;
};

/** Marks this tab as the login popup; the callback reads it with takeMatrixLoginPopup. */
export const markMatrixLoginPopup = (): void => write(session, POPUP_KEY, true);

/** Whether this tab is a login popup. Clears the mark, so a later login here is a normal one. */
export const takeMatrixLoginPopup = (): boolean => {
  const inPopup = read<boolean>(session, POPUP_KEY) === true;
  remove(session, POPUP_KEY);
  return inPopup;
};
