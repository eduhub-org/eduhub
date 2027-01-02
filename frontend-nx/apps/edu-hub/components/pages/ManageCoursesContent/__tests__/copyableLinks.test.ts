import { ProgramType } from '../../../../types/enums';
import { splitLinksForCopy } from '../copyableLinks';

const grant = (organizationId: number, capabilities = {}) => ({
  organizationId,
  Organization: null,
  canManageCourses: false,
  canManageEvents: false,
  canManageDegrees: false,
  canManageSettings: false,
  ...capabilities,
});

const group = (id: number, organizationId: number | null, programType: string | null = null) => ({
  __typename: 'CourseGroup' as const,
  id,
  groupOptionId: id,
  CourseGroupOption: {
    __typename: 'CourseGroupOption' as const,
    id,
    title: `Group ${id}`,
    organizationId,
    programType,
  },
});

const degree = (id: number, organizationId: number | null) => ({
  __typename: 'CourseDegree' as const,
  id,
  degreeCourseId: id,
  Course: { __typename: 'Course' as const, title: 'Course' },
  // No organization stands for a degree the Org Admin can't see.
  DegreeCourse:
    organizationId === null
      ? null
      : {
          __typename: 'Course' as const,
          title: `Degree ${id}`,
          Program: { __typename: 'Program' as const, id, organizationId },
        },
});

const split = (
  links: { groups?: ReturnType<typeof group>[]; degrees?: ReturnType<typeof degree>[] },
  grants: ReturnType<typeof grant>[] | null,
  programType = ProgramType.COURSES
) =>
  splitLinksForCopy(
    // The generated types call DegreeCourse non-null, but row permissions can hide it.
    { CourseGroups: links.groups ?? [], CourseDegrees: (links.degrees ?? []) as never },
    grants,
    programType
  );

describe('splitLinksForCopy', () => {
  it('copies every link for an Admin', () => {
    expect(split({ groups: [group(1, null), group(2, 7)], degrees: [degree(3, 7), degree(4, null)] }, null)).toEqual({
      courseGroups: [{ groupOptionId: 1 }, { groupOptionId: 2 }],
      courseDegrees: [{ degreeCourseId: 3 }, { degreeCourseId: 4 }],
      leftOut: { courseGroups: [], degrees: [] },
    });
  });

  it("copies only links to the Org Admin's own organization and names the others", () => {
    const grants = [grant(7, { canManageCourses: true, canManageDegrees: true })];
    expect(
      split(
        { groups: [group(1, null), group(2, 7), group(3, 8)], degrees: [degree(4, 7), degree(5, 8), degree(6, null)] },
        grants
      )
    ).toEqual({
      courseGroups: [{ groupOptionId: 2 }],
      courseDegrees: [{ degreeCourseId: 4 }],
      leftOut: { courseGroups: ['Group 1', 'Group 3'], degrees: ['Degree 5', null] },
    });
  });

  it('needs the capability for the kind of course, and for degrees', () => {
    const links = { groups: [group(1, 7)], degrees: [degree(2, 7)] };
    const leftOut = (capabilities: object, type?: ProgramType) => split(links, [grant(7, capabilities)], type).leftOut;

    expect(leftOut({ canManageCourses: true })).toEqual({ courseGroups: [], degrees: ['Degree 2'] });
    expect(leftOut({ canManageDegrees: true })).toEqual({ courseGroups: ['Group 1'], degrees: [] });
    expect(leftOut({ canManageEvents: true }, ProgramType.EVENTS)).toEqual({
      courseGroups: [],
      degrees: ['Degree 2'],
    });
    expect(leftOut({ canManageSettings: true })).toEqual({ courseGroups: [], degrees: [] });
  });

  it('leaves out a Course Group tied to a program type without naming it', () => {
    expect(split({ groups: [group(1, null, 'COURSES')] }, [grant(7, { canManageCourses: true })])).toMatchObject({
      courseGroups: [],
      leftOut: { courseGroups: [] },
    });
  });
});
