import { FC } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { CourseChatEntry } from '../../../hooks/useMyCourseChats';
import { CourseChatSummary } from '../../../hooks/useCourseChatSummaries';
import { avatarColorClass, initials } from '../CourseContent/CourseChat/senderAvatar';

interface ChatListProps {
  entries: CourseChatEntry[];
  summaries: Map<string, CourseChatSummary>;
  selectedCourseId: number | null;
  ownUserId: string | null;
  onSelect: (courseId: number) => void;
}

/** "14:05" today, "Mo." this week, otherwise the date. */
const formatWhen = (ts: number, locale: string): string => {
  const date = new Date(ts);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  if (now.getTime() - ts < 6 * 24 * 60 * 60 * 1000) return date.toLocaleDateString(locale, { weekday: 'short' });
  return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
};

const ChatList: FC<ChatListProps> = ({ entries, summaries, selectedCourseId, ownUserId, onSelect }) => {
  const t = useTranslations('chatsPage');
  const tChat = useTranslations('matrixChat');
  const locale = useLocale();

  return (
    <ul className="flex flex-col gap-1">
      {entries.map((entry) => {
        const summary = summaries.get(entry.roomId);
        const last = summary?.last;
        const unread = summary?.unread ?? 0;
        const selected = entry.courseId === selectedCourseId;
        let preview: string;
        if (!summary) preview = entry.programTitle;
        else if (!summary.joined) preview = t('not_joined');
        else if (!last) preview = tChat('empty_title');
        else {
          const who = last.senderId === ownUserId ? tChat('you') : last.senderName;
          const what = last.isImage ? tChat('image_preview') : last.body ?? tChat('unsupported');
          preview = `${who}: ${what}`;
        }
        return (
          <li key={entry.courseId}>
            <button
              type="button"
              onClick={() => onSelect(entry.courseId)}
              aria-current={selected ? 'true' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                selected ? 'bg-bg-secondary' : 'hover:bg-bg-secondary'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold text-white ${avatarColorClass(
                  entry.roomId
                )}`}
              >
                {initials(entry.title)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`truncate text-sm ${unread > 0 ? 'font-bold' : 'font-semibold'} text-label-primary`}>
                    {entry.title}
                  </span>
                  {last && (
                    <span className="ml-auto shrink-0 text-xs text-label-secondary">{formatWhen(last.ts, locale)}</span>
                  )}
                </span>
                <span className="mt-0.5 flex items-center gap-2">
                  <span className={`truncate text-xs ${unread > 0 ? 'text-label-primary' : 'text-label-secondary'}`}>
                    {preview}
                  </span>
                  {unread > 0 && (
                    <span className="ml-auto shrink-0 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">
                      <span className="sr-only">{tChat('unread', { count: unread })}</span>
                      <span aria-hidden="true">{unread}</span>
                    </span>
                  )}
                </span>
                {entry.isInstructor && (
                  <span className="mt-1 inline-block rounded-full border border-brand px-2 py-px text-[10px] font-medium text-brand">
                    {tChat('role_instructor')}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

export default ChatList;
