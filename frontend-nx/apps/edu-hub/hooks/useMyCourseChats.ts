import { useMemo } from 'react';

import { useRoleQuery } from './authedQuery';
import { useUserId } from './user';
import { MY_COURSE_CHATS } from '../queries/myCourseChats';
import { MyCourseChats, MyCourseChatsVariables } from '../queries/__generated__/MyCourseChats';
import { splitCourseChats } from '../helpers/courseChatLists';

export type { CourseChatEntry, CourseChatLists } from '../helpers/courseChatLists';

const todayIso = () => new Date().toISOString().slice(0, 10);

/** The signed-in user's course chats, for /chats and the header's unread count. */
export const useMyCourseChats = (skip = false) => {
  const userId = useUserId();
  const { data, loading, error } = useRoleQuery<MyCourseChats, MyCourseChatsVariables>(MY_COURSE_CHATS, {
    variables: { userId },
    skip: skip || !userId,
    fetchPolicy: 'cache-and-network',
  });
  const lists = useMemo(() => splitCourseChats(data, todayIso()), [data]);
  return { ...lists, loading: loading && !data, error };
};
