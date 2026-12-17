import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';

import MatrixAuthStatus from '../../components/pages/MatrixAuth/MatrixAuthStatus';
import { useSignedInMatrixHandle, useSignedInUserId } from '../../hooks/authentication';
import { abandonMatrixLogin, completeMatrixLogin, MatrixLoginError, parseMatrixCallback } from '../../lib/matrix/oauth';
import { matrixLoginPopupUrl } from '../../lib/matrix/loginPopup';
import { takeMatrixLoginPopup } from '../../lib/matrix/session';

/**
 * Where the homeserver's OAuth 2.0 server sends the browser back after the
 * chat login, with code and state in the URL fragment (#code=…&state=…).
 * In the login popup it closes the window once the session is saved; the
 * opening tab's chat then connects by itself.
 */
const MatrixCallbackPage = () => {
  const router = useRouter();
  const t = useTranslations('matrixChat');
  const { status } = useSession();
  const eduHubUserId = useSignedInUserId();
  const expectedMatrixHandle = useSignedInMatrixHandle();
  const [error, setError] = useState<string | null>(null);
  // Where the user wanted to go, for the links on the error page.
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [inPopup, setInPopup] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (status === 'loading' || started.current) return;
    started.current = true;
    const popup = takeMatrixLoginPopup();
    setInPopup(popup);

    const { code, state, error: oauthError } = parseMatrixCallback(window.location.hash);
    // Drop the one-time code from the address bar and the browser history.
    window.history.replaceState(null, '', window.location.pathname);

    if (status === 'unauthenticated' || !eduHubUserId) {
      setError(t('session_missing'));
      return;
    }
    if (oauthError) {
      setReturnTo(abandonMatrixLogin(state, eduHubUserId));
      setError(oauthError === 'access_denied' ? t('login_denied') : t('login_failed'));
      return;
    }
    if (!code || !state) {
      setReturnTo(abandonMatrixLogin(state, eduHubUserId));
      setError(t('login_failed'));
      return;
    }

    completeMatrixLogin({ code, state, eduHubUserId, expectedMatrixHandle, origin: window.location.origin })
      .then(({ returnTo }) => {
        if (!popup) return router.replace(returnTo);
        setReturnTo(returnTo);
        setDone(true);
        // Allowed because a script opened this window; if the browser still
        // refuses, the page says the chat is connected and offers to close it.
        window.close();
        return undefined;
      })
      .catch((loginError) => {
        console.error('Could not complete the Matrix login', loginError);
        if (loginError instanceof MatrixLoginError) setReturnTo(loginError.returnTo ?? null);
        if (loginError instanceof MatrixLoginError && loginError.reason === 'WRONG_MATRIX_ACCOUNT') {
          setError(t('wrong_account', { matrixId: loginError.message }));
        } else if (loginError instanceof MatrixLoginError && loginError.reason === 'WRONG_USER') {
          setError(t('session_missing'));
        } else {
          setError(t('login_failed'));
        }
      });
  }, [status, eduHubUserId, expectedMatrixHandle, router, t]);

  const loginHref = returnTo ? `/matrix/login?returnTo=${encodeURIComponent(returnTo)}` : '/matrix/login';
  const retryHref = inPopup ? matrixLoginPopupUrl(loginHref) : loginHref;
  return (
    <MatrixAuthStatus
      message={t(done ? 'login_done_popup' : 'login_completing')}
      error={error}
      retryHref={retryHref}
      backHref={returnTo}
      inPopup={inPopup}
      done={done}
    />
  );
};

export default MatrixCallbackPage;
