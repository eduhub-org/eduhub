import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { signIn, useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';

import MatrixAuthStatus from '../../components/pages/MatrixAuth/MatrixAuthStatus';
import { useAppSettings } from '../../contexts/AppSettingsContext';
import { useSignedInUserId } from '../../hooks/authentication';
import { safeReturnTo } from '../../lib/matrix/config';
import { markMatrixLoginPopup, takeMatrixLoginPopup } from '../../lib/matrix/session';
import { MatrixLoginError, startMatrixLogin } from '../../lib/matrix/oauth';

/**
 * Starts the chat login: /matrix/login?returnTo=/course/123
 * Requires an EduHub login first, then sends the browser to the homeserver's
 * OAuth 2.0 server, which comes back to /matrix/callback. With popup=1 it runs
 * in the login popup (lib/matrix/loginPopup.ts), which the callback closes.
 */
const MatrixLoginPage = () => {
  const router = useRouter();
  const t = useTranslations('matrixChat');
  const { status } = useSession();
  const eduHubUserId = useSignedInUserId();
  const { matrixChatEnabled, loading: settingsLoading } = useAppSettings();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!router.isReady || status === 'loading' || settingsLoading || started.current) return;
    // Write the mark either way: a popup login abandoned earlier in this tab
    // must not make this same-tab login close the window at the end.
    if (router.query.popup === '1') markMatrixLoginPopup();
    else takeMatrixLoginPopup();

    // Feature flag (Settings → Course chat): no chat, no chat login.
    if (!matrixChatEnabled) {
      started.current = true;
      setError(t('not_configured'));
      return;
    }

    if (status === 'unauthenticated') {
      started.current = true;
      signIn('keycloak', { callbackUrl: window.location.href });
      return;
    }
    if (!eduHubUserId) return;

    started.current = true;
    startMatrixLogin({
      eduHubUserId,
      returnTo: safeReturnTo(router.query.returnTo),
      origin: window.location.origin,
    })
      .then((url) => {
        // The popup goes on to the auth server's pages: cut its tie to the
        // course tab, so nothing loaded there can steer that tab.
        if (router.query.popup === '1') window.opener = null;
        window.location.assign(url);
      })
      .catch((loginError) => {
        console.error('Could not start the Matrix login', loginError);
        setError(
          loginError instanceof MatrixLoginError && loginError.reason === 'NOT_CONFIGURED'
            ? t('not_configured')
            : t('login_failed')
        );
      });
  }, [router.isReady, router.query.returnTo, router.query.popup, status, eduHubUserId, settingsLoading, matrixChatEnabled, t]);

  return (
    <MatrixAuthStatus
      message={t('login_redirecting')}
      error={error}
      retryHref={router.asPath}
      backHref={safeReturnTo(router.query.returnTo)}
      inPopup={router.query.popup === '1'}
    />
  );
};

export default MatrixLoginPage;
