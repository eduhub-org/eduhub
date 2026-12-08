import { FC, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdChatBubbleOutline } from 'react-icons/md';

import { useSignedInUserId } from '../../hooks/authentication';
import { useMyCourseChats } from '../../hooks/useMyCourseChats';
import { useCourseChatSummaries } from '../../hooks/useCourseChatSummaries';
import { MatrixClientStatus, watchMatrixClient } from '../../lib/matrix/sharedClient';

/**
 * Chat icon in the header, linking to /chats. Shows the unread count while a
 * chat in this tab runs the Matrix client; it never starts the client itself.
 * Browser only (matrix-js-sdk); load it with `ssr: false`.
 */
const HeaderChatLink: FC = () => {
  const t = useTranslations('chatsPage');
  const eduHubUserId = useSignedInUserId();
  const { current, past } = useMyCourseChats(!eduHubUserId);
  const [status, setStatus] = useState<MatrixClientStatus | null>(null);

  useEffect(() => {
    if (!eduHubUserId) return undefined;
    return watchMatrixClient(eduHubUserId, setStatus);
  }, [eduHubUserId]);

  const client = status?.state === 'ready' || status?.state === 'offline' ? status.client : null;
  const roomIds = useMemo(() => [...current, ...past].map((entry) => entry.roomId), [current, past]);
  const summaries = useCourseChatSummaries(client, roomIds);

  if (roomIds.length === 0) return null;
  let unread = 0;
  summaries.forEach((summary) => {
    unread += summary.unread;
  });

  return (
    <Link
      href="/chats"
      className="relative mr-4 flex items-center text-white hover:text-brand"
      aria-label={unread > 0 ? `${t('title')}, ${t('unread_total', { count: unread })}` : t('title')}
    >
      <MdChatBubbleOutline size={24} aria-hidden="true" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-2 -top-1.5 min-w-[1.1rem] rounded-full bg-brand px-1 text-center text-[10px] font-semibold leading-[1.1rem] text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
};

export default HeaderChatLink;
