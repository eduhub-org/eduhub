import { coursesWithAdminOnlyLinks } from './adminOnlyCourseLinks';

describe('coursesWithAdminOnlyLinks', () => {
  it('returns the courses with a group or a degree link', () => {
    const plain = { CourseGroups: [], CourseDegrees: [] };
    const grouped = { CourseGroups: [{ id: 1 }], CourseDegrees: [] };
    const inDegree = { CourseGroups: [], CourseDegrees: [{ id: 1 }] };
    expect(coursesWithAdminOnlyLinks([plain, grouped, inDegree])).toEqual([grouped, inDegree]);
  });
});
