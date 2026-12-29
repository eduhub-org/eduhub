/**
 * The courses with links only admins may write: groups for sliders and widgets, and degrees.
 * Hasura refuses to copy them for an org admin, so the management UI explains it first.
 */
export const coursesWithAdminOnlyLinks = <
  T extends { CourseGroups: ReadonlyArray<unknown>; CourseDegrees: ReadonlyArray<unknown> }
>(
  courses: ReadonlyArray<T>
): T[] => courses.filter((course) => course.CourseGroups.length > 0 || course.CourseDegrees.length > 0);
