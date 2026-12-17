/**
 * The chat login in a popup, so the page with the chat stays where it is.
 *
 * The auth server's consent page cannot be embedded (it sends
 * X-Frame-Options: DENY), so a popup is the closest to "in place". The popup
 * runs /matrix/login and /matrix/callback, saves the session to localStorage
 * and closes itself; the chat in the opening tab sees the new session through
 * the `storage` event and connects.
 */

const POPUP_WIDTH = 520;
const POPUP_HEIGHT = 720;

/** The login page URL for the popup: the same page, marked with popup=1. */
export const matrixLoginPopupUrl = (loginHref: string): string =>
  `${loginHref}${loginHref.includes('?') ? '&' : '?'}popup=1`;

/**
 * Opens the chat login in a popup, centred on the current window. Call it
 * directly in a click handler: browsers only allow popups there. Returns false
 * when the browser blocked it, so the caller can log in in the same tab.
 */
export const openMatrixLoginPopup = (loginHref: string): boolean => {
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - POPUP_WIDTH) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - POPUP_HEIGHT) / 2));
  const popup = window.open(
    matrixLoginPopupUrl(loginHref),
    'eduhub-matrix-login',
    `popup=yes,width=${POPUP_WIDTH},height=${POPUP_HEIGHT},left=${left},top=${top}`
  );
  if (!popup) return false;
  popup.focus();
  return true;
};
