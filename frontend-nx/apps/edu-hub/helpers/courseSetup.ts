import { setupPoints, type SetupCourse, type SetupPoint } from '@opencampus/course-setup';

/**
 * Glue between the course list and the shared setup rules. The rules themselves live in
 * `@opencampus/course-setup`; nothing here decides what a course should have.
 */

/** A course of the list, which doesn't load the long texts. */
type ListedCourse = { id: number } & Omit<
  SetupCourse,
  'tagline' | 'contentDescriptionField1' | 'contentDescriptionField2'
>;

/** The ids of the courses whose long texts are filled in, as AdminCourseList returns them. */
interface FilledTexts {
  CoursesWithTagline: ReadonlyArray<{ id: number }>;
  CoursesWithContent1: ReadonlyArray<{ id: number }>;
  CoursesWithContent2: ReadonlyArray<{ id: number }>;
}

/** The Setup Points of every course in the list, by course id. */
export const setupPointsByCourse = (
  courses: ReadonlyArray<ListedCourse>,
  filledTexts: FilledTexts
): Map<number, SetupPoint[]> => {
  const idsOf = (rows: ReadonlyArray<{ id: number }>) => new Set(rows.map(({ id }) => id));
  const tagline = idsOf(filledTexts.CoursesWithTagline);
  const content1 = idsOf(filledTexts.CoursesWithContent1);
  const content2 = idsOf(filledTexts.CoursesWithContent2);
  return new Map(
    courses.map((course) => [
      course.id,
      setupPoints({
        ...course,
        tagline: tagline.has(course.id),
        contentDescriptionField1: content1.has(course.id),
        contentDescriptionField2: content2.has(course.id),
      }),
    ])
  );
};
