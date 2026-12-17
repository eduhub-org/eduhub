import { saveMatrixSession, clearMatrixSession, MatrixSession } from './session';
import { createMatrixClientFromSession } from './oauth';
import { MatrixClientStatus, subscribeMatrixClient } from './sharedClient';

jest.mock('./oauth', () => ({ createMatrixClientFromSession: jest.fn() }));
jest.mock('matrix-js-sdk', () => ({
  ClientEvent: { Sync: 'sync' },
  HttpApiEvent: { SessionLoggedOut: 'Session.logged_out' },
  SyncState: { Prepared: 'PREPARED', Syncing: 'SYNCING', Catchup: 'CATCHUP', Error: 'ERROR', Reconnecting: 'RECONNECTING' },
}));

const USER = 'user-1';
const SESSION: MatrixSession = {
  homeserverUrl: 'https://matrix.example',
  userId: '@ina:example',
  deviceId: 'DEVICE',
  accessToken: 'token',
  oauthClientId: 'client',
  issuer: 'https://auth.example/',
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('subscribeMatrixClient', () => {
  afterEach(() => clearMatrixSession(USER));

  it('connects in place when another window saves a session', async () => {
    const startClient = jest.fn().mockResolvedValue(undefined);
    (createMatrixClientFromSession as jest.Mock).mockResolvedValue({
      on: jest.fn(),
      startClient,
      stopClient: jest.fn(),
      removeAllListeners: jest.fn(),
    });
    const states: MatrixClientStatus['state'][] = [];
    const unsubscribe = subscribeMatrixClient(USER, (status) => states.push(status.state));
    await flush();
    expect(states).toContain('needs-login');
    expect(startClient).not.toHaveBeenCalled();

    // The login popup saves the session; this tab only hears the storage event.
    saveMatrixSession(USER, SESSION);
    window.dispatchEvent(new StorageEvent('storage', { key: `eduhub.matrix.session.${USER}` }));
    await flush();
    await flush();

    expect(states.slice(-1)[0]).toBe('connecting');
    expect(createMatrixClientFromSession).toHaveBeenCalledWith(USER, SESSION);
    expect(startClient).toHaveBeenCalled();
    unsubscribe();
  });

  it("ignores other keys' changes", async () => {
    const states: MatrixClientStatus['state'][] = [];
    const unsubscribe = subscribeMatrixClient('user-2', (status) => states.push(status.state));
    await flush();
    window.dispatchEvent(new StorageEvent('storage', { key: 'something.else' }));
    await flush();
    expect(states.slice(-1)[0]).toBe('needs-login');
    unsubscribe();
  });
});
