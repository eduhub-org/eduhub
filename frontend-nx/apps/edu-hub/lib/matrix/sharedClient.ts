/**
 * One running Matrix client per browser, shared by every chat on the page.
 *
 * MAS rotates refresh tokens: each refresh returns a new one and retires the
 * old. Two clients holding the same session (two components, React's double
 * mount in development, or two tabs) would race to refresh, and the loser's
 * spent token can end the session. So:
 * - within a tab, all subscribers share one client (reference counted), and
 * - across tabs, a Web Lock lets only one tab run it; the others wait and take
 *   over when that tab closes.
 */
import type { MatrixClient } from 'matrix-js-sdk';

import { createMatrixClientFromSession } from './oauth';
import { clearMatrixSessionIfCurrent, isMatrixSessionKey, loadMatrixSession } from './session';

export type MatrixClientStatus =
  | { state: 'connecting' }
  | { state: 'needs-login' }
  | { state: 'other-tab' }
  /** Starting the client failed (e.g. homeserver unreachable); the session is kept. */
  | { state: 'error' }
  | { state: 'ready'; client: MatrixClient }
  /** The client is still running and retrying; the connection is just down. */
  | { state: 'offline'; client: MatrixClient };

type Listener = (status: MatrixClientStatus) => void;

interface Shared {
  eduHubUserId: string;
  status: MatrixClientStatus;
  listeners: Set<Listener>;
  client?: MatrixClient;
  releaseLock?: () => void;
  stopTimer?: ReturnType<typeof setTimeout>;
  stopped: boolean;
}

/** Keeps the client alive briefly after the last subscriber leaves (re-mounts, page transitions). */
const STOP_DELAY_MS = 2000;

let shared: Shared | null = null;

type Watcher = (eduHubUserId: string | null, status: MatrixClientStatus | null) => void;

/** Watchers only look: they neither start the client nor keep it running. */
const watchers = new Set<Watcher>();

const setStatus = (s: Shared, status: MatrixClientStatus) => {
  s.status = status;
  s.listeners.forEach((listener) => listener(status));
  watchers.forEach((watcher) => watcher(s.eduHubUserId, status));
};

const stop = (s: Shared) => {
  s.stopped = true;
  s.client?.stopClient();
  s.client?.removeAllListeners();
  s.client = undefined;
  s.releaseLock?.();
  s.releaseLock = undefined;
};

const run = async (s: Shared) => {
  const session = loadMatrixSession(s.eduHubUserId);
  if (!session) {
    setStatus(s, { state: 'needs-login' });
    return;
  }

  const { ClientEvent, HttpApiEvent, SyncState } = await import('matrix-js-sdk');
  const client = await createMatrixClientFromSession(s.eduHubUserId, session);
  if (s.stopped) return;
  s.client = client;

  client.on(ClientEvent.Sync, (state) => {
    if (state === SyncState.Prepared || state === SyncState.Syncing || state === SyncState.Catchup) {
      setStatus(s, { state: 'ready', client });
    } else if (state === SyncState.Error || state === SyncState.Reconnecting) {
      setStatus(s, { state: 'offline', client });
    }
  });

  // The token is gone for good (refresh failed, or the session was ended
  // elsewhere): forget it, so the chat offers to connect again.
  client.on(HttpApiEvent.SessionLoggedOut, () => {
    const ended = clearMatrixSessionIfCurrent(s.eduHubUserId, client.getAccessToken());
    stop(s);
    if (ended || !loadMatrixSession(s.eduHubUserId)) {
      setStatus(s, { state: 'needs-login' });
      return;
    }
    // A newer login was saved meanwhile (another tab): start again with it.
    s.stopped = false;
    setStatus(s, { state: 'connecting' });
    start(s);
  });

  await client.startClient({ initialSyncLimit: 30, lazyLoadMembers: true });
};

const start = (s: Shared) => {
  const lockName = `eduhub-matrix-client-${s.eduHubUserId}`;
  if (typeof navigator === 'undefined' || !navigator.locks) {
    run(s).catch(() => setStatus(s, { state: 'error' }));
    return;
  }

  const holdLockWhileRunning = () =>
    new Promise<void>((resolve) => {
      s.releaseLock = resolve;
      if (s.stopped) {
        resolve();
        return;
      }
      run(s).catch(() => {
        // Let another tab (or a later retry here) take over instead of
        // holding the lock for a client that never started.
        s.client?.stopClient();
        s.client = undefined;
        s.releaseLock = undefined;
        resolve();
        setStatus(s, { state: 'error' });
      });
    });

  navigator.locks.request(lockName, { ifAvailable: true }, (lock) => {
    if (lock) return holdLockWhileRunning();
    // Another tab runs the chat. Wait in line and take over when it closes.
    setStatus(s, { state: 'other-tab' });
    navigator.locks.request(lockName, () => (s.stopped ? undefined : holdLockWhileRunning()));
    return undefined;
  });
};

/**
 * A login finished in another window (the login popup, or another tab) saved
 * a session while this tab waits for one: start the client with it, so the
 * chat connects in place without a reload.
 */
const onStorage = (event: StorageEvent) => {
  const s = shared;
  if (!s || s.status.state !== 'needs-login' || !isMatrixSessionKey(event.key, s.eduHubUserId)) return;
  if (!loadMatrixSession(s.eduHubUserId)) return;
  stop(s);
  s.stopped = false;
  setStatus(s, { state: 'connecting' });
  start(s);
};
if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);

/**
 * Subscribes to the shared client of this EduHub user, starting it if needed.
 * The listener is called right away with the current status and on every change.
 * Returns the unsubscribe function.
 */
export const subscribeMatrixClient = (eduHubUserId: string, listener: Listener): (() => void) => {
  if (shared && shared.eduHubUserId !== eduHubUserId) {
    stop(shared);
    shared = null;
  }
  if (!shared) {
    shared = { eduHubUserId, status: { state: 'connecting' }, listeners: new Set(), stopped: false };
    start(shared);
  }

  const s = shared;
  clearTimeout(s.stopTimer);
  s.listeners.add(listener);
  listener(s.status);

  return () => {
    s.listeners.delete(listener);
    if (s.listeners.size > 0) return;
    s.stopTimer = setTimeout(() => {
      stop(s);
      if (shared === s) {
        shared = null;
        watchers.forEach((watcher) => watcher(null, null));
      }
    }, STOP_DELAY_MS);
  };
};

/**
 * Follows the client of this EduHub user while some chat in this tab runs it,
 * without starting it: the header's unread count must not take the chat's
 * one-tab lock on every page. The listener gets null while no client runs.
 * Returns the unsubscribe function.
 */
export const watchMatrixClient = (
  eduHubUserId: string,
  listener: (status: MatrixClientStatus | null) => void
): (() => void) => {
  const watcher: Watcher = (userId, status) => listener(userId === eduHubUserId ? status : null);
  watchers.add(watcher);
  watcher(shared?.eduHubUserId ?? null, shared && !shared.stopped ? shared.status : null);
  return () => {
    watchers.delete(watcher);
  };
};
