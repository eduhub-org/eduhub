import { AdminCourseList_Course } from '../../../queries/__generated__/AdminCourseList';
import { ProgramType } from '../../../types/enums';
import { grantAllowsProgramType, ProgramCreationGrant } from '../ManageProgramsContent/programCreation';

/**
 * Whether an Org Admin may link courses to a Course Group or degree of this organization. Mirrors the
 * org_admin_access rules in public_CourseGroup.yaml and public_CourseDegree.yaml.
 *
 * @param grants the Org Admin's grants, or null for an Admin, who may set every link
 * @param programType the kind of course for a Course Group, DEGREES for a degree
 */
export const managesLinksOf = (
  organizationId: number | null | undefined,
  grants: ProgramCreationGrant[] | null,
  programType: ProgramType
): boolean =>
  grants === null ||
  grants.some((grant) => grant.organizationId === organizationId && grantAllowsProgramType(grant, programType));

type LinkedCourse = Pick<AdminCourseList_Course, 'CourseGroups' | 'CourseDegrees'>;

/**
 * Splits a course's Course Groups and degrees into the ones the copy gets and the ones left out
 * because the Org Admin may not set them.
 *
 * @param grants the Org Admin's grants, or null for an Admin, who may set every link
 * @param programType the kind of program the course is copied into
 */
export const splitLinksForCopy = (
  { CourseGroups, CourseDegrees }: LinkedCourse,
  grants: ProgramCreationGrant[] | null,
  programType: ProgramType
) => {
  const groupAllowed = ({ CourseGroupOption }: LinkedCourse['CourseGroups'][number]) =>
    managesLinksOf(CourseGroupOption.organizationId, grants, programType);
  // DegreeCourse is null when the Org Admin can't see the degree, e.g. another organization's draft.
  const degreeAllowed = ({ DegreeCourse }: LinkedCourse['CourseDegrees'][number]) =>
    managesLinksOf(DegreeCourse?.Program?.organizationId, grants, ProgramType.DEGREES);

  return {
    courseGroups: CourseGroups.filter(groupAllowed).map(({ groupOptionId }) => ({ groupOptionId })),
    courseDegrees: CourseDegrees.filter(degreeAllowed).map(({ degreeCourseId }) => ({ degreeCourseId })),
    leftOut: {
      // A Course Group tied to a program type holds its courses on its own, so nothing is lost there.
      courseGroups: CourseGroups.filter(
        (link) => !groupAllowed(link) && link.CourseGroupOption.programType === null
      ).map(({ CourseGroupOption }) => CourseGroupOption.title),
      /** Titles; null for a degree the Org Admin can't see. */
      degrees: CourseDegrees.filter((link) => !degreeAllowed(link)).map(
        ({ DegreeCourse }) => DegreeCourse?.title ?? null
      ),
    },
  };
};
