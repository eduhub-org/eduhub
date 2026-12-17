import { splitCourseChats } from './courseChatLists';
import { MyCourseChats } from '../queries/__generated__/MyCourseChats';

const course = (id: number, title: string, lectureEnd: string | null, matrixRoomId: string | null = `!r${id}`) => ({
  __typename: 'Course' as const,
  id,
  title,
  matrixRoomId,
  Program: { __typename: 'Program' as const, id: 1, title: 'WS 26', lectureEnd },
});

const data = (enrolled: ReturnType<typeof course>[], teaching: ReturnType<typeof course>[]): MyCourseChats => ({
  CourseEnrollment: enrolled.map((Course, i) => ({ __typename: 'CourseEnrollment', id: i, Course })),
  CourseInstructor: teaching.map((Course, i) => ({ __typename: 'CourseInstructor', id: i, Course })),
});

describe('splitCourseChats', () => {
  it('splits by the end of the program and sorts by title', () => {
    const lists = splitCourseChats(
      data([course(1, 'Python', '2026-02-10'), course(2, 'Design', '2027-02-10'), course(3, 'Agile', null)], []),
      '2026-12-04'
    );
    expect(lists.current.map((c) => c.title)).toEqual(['Agile', 'Design']);
    expect(lists.past.map((c) => c.title)).toEqual(['Python']);
  });

  it('lists a course once and marks it as taught when the user is also its instructor', () => {
    const lists = splitCourseChats(data([course(1, 'ML', null)], [course(1, 'ML', null)]), '2026-12-04');
    expect(lists.current).toHaveLength(1);
    expect(lists.current[0].isInstructor).toBe(true);
  });

  it('counts the last lecture day as current', () => {
    const lists = splitCourseChats(data([course(1, 'ML', '2026-12-04T00:00:00+00:00')], []), '2026-12-04');
    expect(lists.current).toHaveLength(1);
  });

  it('skips courses without a room and copes with no data', () => {
    expect(splitCourseChats(data([course(1, 'ML', null, null)], []), '2026-12-04').current).toHaveLength(0);
    expect(splitCourseChats(undefined, '2026-12-04')).toEqual({ current: [], past: [] });
  });
});
