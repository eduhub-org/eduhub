import { useIsLoggedIn } from './authentication';
import { useViewAs } from './viewAs';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { getMatrixHomeserverUrl } from '../lib/matrix/config';

/**
 * Whether the chats page and its header icon apply: the course chat is switched
 * on and configured, and the user is not viewing as someone else (the Matrix
 * session is always their own).
 */
export const useCourseChatsAvailable = (): boolean => {
  const isLoggedIn = useIsLoggedIn();
  const { asPlainUser } = useViewAs();
  const { matrixChatEnabled } = useAppSettings();
  return isLoggedIn && matrixChatEnabled && !asPlainUser && getMatrixHomeserverUrl() !== null;
};
