import { FC, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useTranslations } from 'next-intl';
import { MdArrowBack } from 'react-icons/md';

import Loading from '../../common/Loading';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { useMyCourseChats } from '../../../hooks/useMyCourseChats';
import { useCourseChatSummaries } from '../../../hooks/useCourseChatSummaries';
import { coursePath } from '../../../helpers/coursePath';
import { elementRoomUrl } from '../../../utils/matrixRoom';
import ChatList from './ChatList';

const CourseChat = dynamic(() => import('../CourseContent/CourseChat'), { ssr: false });

/**
 * All course chats of the signed-in user on one page: the list on the left,
 * the chosen chat on the right. On phones the list and the chat take turns.
 * Browser only (it runs the Matrix client); load it with `ssr: false`.
 */
const ChatsContent: FC = () => {
  const t = useTranslations('chatsPage');
  const router = useRouter();
  const status = useMatrixClient();
  const { current, past, loading, error } = useMyCourseChats();
  const connected = status.state === 'ready' || status.state === 'offline';
  const client = connected ? status.client : null;
  const all = useMemo(() => [...current, ...past], [current, past]);
  const summaries = useCourseChatSummaries(
    client,
    all.map((entry) => entry.roomId)
  );

  // The newest conversation first; chats not joined yet keep their title order below.
  const sortedCurrent = useMemo(
    () =>
      [...current].sort(
        (a, b) => (summaries.get(b.roomId)?.last?.ts ?? 0) - (summaries.get(a.roomId)?.last?.ts ?? 0)
      ),
    [current, summaries]
  );

  const requested = Number(router.query.course);
  const selected = all.find((entry) => entry.courseId === requested) ?? null;
  // A link to a course whose chat is not in the list: say so rather than
  // quietly showing another course's chat.
  // Only once the list really loaded: a failed request says nothing about the course.
  const requestedMissing = router.query.course !== undefined && !selected && !error;
  // Wide screens always show a chat; phones show the list until one is chosen.
  const shown = selected ?? (requestedMissing ? null : sortedCurrent[0] ?? null);

  const select = (courseId: number | null) => {
    router.replace({ pathname: router.pathname, query: courseId ? { course: courseId } : {} }, undefined, {
      shallow: true,
    });
  };

  if (status.state === 'unavailable') {
    return <p className="pt-32 text-center text-label-secondary">{t('unavailable')}</p>;
  }
  if (loading) {
    return (
      <div className="flex justify-center pt-32">
        <Loading />
      </div>
    );
  }
  if (error && all.length === 0) {
    return <p className="pt-32 text-center text-label-secondary">{t('load_failed')}</p>;
  }
  if (all.length === 0) {
    return (
      <div className="mx-auto max-w-md px-6 pt-32 text-center">
        <h1 className="text-2xl font-bold text-label-primary">{t('title')}</h1>
        <p className="mt-4 text-label-secondary">{t(requestedMissing ? 'not_found_none' : 'none')}</p>
      </div>
    );
  }

  const ownUserId = client?.getUserId() ?? null;
  const list = (
    <nav aria-label={t('title')} className="flex min-h-0 flex-col">
      <h1 className="px-3 pb-3 text-2xl font-bold text-label-primary">{t('title')}</h1>
      {requestedMissing && (
        <p role="status" className="mx-3 mb-3 rounded-lg bg-bg-secondary px-3 py-2 text-sm text-label-secondary">
          {t('not_found')}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <ChatList
          entries={sortedCurrent}
          summaries={summaries}
          selectedCourseId={shown?.courseId ?? null}
          ownUserId={ownUserId}
          onSelect={select}
        />
        {past.length > 0 && (
          <details className="mt-4 group">
            <summary className="cursor-pointer list-none px-3 py-2 text-xs font-semibold uppercase tracking-wide text-label-secondary hover:text-label-primary">
              {t('past', { count: past.length })}
            </summary>
            <ChatList
              entries={past}
              summaries={summaries}
              selectedCourseId={shown?.courseId ?? null}
              ownUserId={ownUserId}
              onSelect={select}
            />
          </details>
        )}
      </div>
    </nav>
  );

  return (
    <div className="mx-auto w-full max-w-screen-xl px-4 pb-6 pt-24 md:px-6 xl:px-0">
      <div className="grid h-[calc(100dvh-11rem)] min-h-[26rem] grid-cols-1 gap-6 md:grid-cols-[300px_minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={`min-h-0 ${selected ? 'hidden md:flex' : 'flex'} flex-col`}>{list}</div>
        {shown && (
          <div className={`min-h-0 flex-col gap-2 ${selected ? 'flex' : 'hidden md:flex'}`}>
            <div className="flex items-center gap-3 text-sm">
              <button
                type="button"
                onClick={() => select(null)}
                className="inline-flex items-center gap-1 text-label-secondary hover:text-brand md:hidden"
              >
                <MdArrowBack aria-hidden="true" />
                {t('back')}
              </button>
              <Link href={coursePath(shown.courseId)} className="ml-auto text-label-secondary underline hover:text-brand">
                {t('to_course')}
              </Link>
            </div>
            <div className="min-h-0 flex-1">
              <CourseChat
                key={shown.roomId}
                roomId={shown.roomId}
                courseTitle={shown.title}
                elementHref={elementRoomUrl(shown.roomId)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatsContent;
