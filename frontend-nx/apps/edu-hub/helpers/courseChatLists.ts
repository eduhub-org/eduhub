import { MyCourseChats } from '../queries/__generated__/MyCourseChats';
import { MyCourseChat } from '../queries/__generated__/MyCourseChat';

export interface CourseChatEntry {
  courseId: number;
  title: string;
  roomId: string;
  programTitle: string;
  isInstructor: boolean;
}

export interface CourseChatLists {
  /** Courses whose program has not ended yet (or has no end date). */
  current: CourseChatEntry[];
  /** Courses of programs whose lectures ended before today. */
  past: CourseChatEntry[];
}

/**
 * Merges taking part and teaching into one entry per course and splits the
 * courses into current and past by the end of their program's lectures.
 */
export const splitCourseChats = (data: MyCourseChats | undefined, today: string): CourseChatLists => {
  const byCourse = new Map<number, { course: MyCourseChat; isInstructor: boolean }>();
  data?.CourseEnrollment.forEach(({ Course }) => byCourse.set(Course.id, { course: Course, isInstructor: false }));
  data?.CourseInstructor.forEach(({ Course }) => byCourse.set(Course.id, { course: Course, isInstructor: true }));

  const lists: CourseChatLists = { current: [], past: [] };
  byCourse.forEach(({ course, isInstructor }) => {
    if (!course.matrixRoomId) return;
    const entry: CourseChatEntry = {
      courseId: course.id,
      title: course.title,
      roomId: course.matrixRoomId,
      programTitle: course.Program.title,
      isInstructor,
    };
    const lectureEnd = typeof course.Program.lectureEnd === 'string' ? course.Program.lectureEnd.slice(0, 10) : null;
    (lectureEnd && lectureEnd < today ? lists.past : lists.current).push(entry);
  });
  const byTitle = (a: CourseChatEntry, b: CourseChatEntry) => a.title.localeCompare(b.title);
  lists.current.sort(byTitle);
  lists.past.sort(byTitle);
  return lists;
};
