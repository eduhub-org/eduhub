/**
 * @jest-environment node
 *
 * Who may put a course into a Course Group or link it to a degree, when copying it and later, who
 * may set its funding organizations and switch its certificates on, checked against a real local Hasura with real Keycloak tokens
 * and the app's own mutations. Skipped unless the
 * variables of lib/mcp/hasura.integration.test.ts and MCP_IT_HASURA_ADMIN_SECRET are set, so CI
 * skips it.
 *
 * Seed data it relies on (backend/seeds): orgadmin@example.com has no grant for organization 1 or
 * for the one of program 1 and degree 7000; Course Group 1 belongs to no organization. The test
 * works in an organization of its own, as other integration tests use the seeded grant at the same
 * time, and deletes everything it creates.
 */
import { DocumentNode, print } from 'graphql';

import { COPY_COURSES_TO_PROGRAM } from './copyCourse';
import { DELETE_COURSE_DEGREE_TAG, INSERT_COURSE_DEGREE_TAG } from './courseDegree';
import { DELETE_COURSE_GROUP_TAG, INSERT_COURSE_GROUP_TAG } from './courseGroup';
import { UPDATE_COURSE_PROPERTY } from './mutateCourse';
import { DELETE_COURSE_FUNDING_ORGANIZATION, INSERT_COURSE_FUNDING_ORGANIZATION } from './mutateCourseFundingOrganization';

const url = process.env.MCP_IT_HASURA_URL;
const adminSecret = process.env.MCP_IT_HASURA_ADMIN_SECRET;
const tokens = { instructor: process.env.MCP_IT_TOKEN_INSTRUCTOR, org_admin: process.env.MCP_IT_TOKEN_ORGADMIN };
const enabled = !!(url && adminSecret && tokens.instructor && tokens.org_admin);

const OTHER_ORG = 1;
const OTHER_ORG_PROGRAM = 1;
const OTHER_ORG_DEGREE = 7000;
const SHARED_GROUP = 1;
const RUN = Date.now();

// Plain strings, so that `yarn apollo` generates no types for the test's own documents.
const INSERT_ORGANIZATION = `
  mutation InsertOrganization($name: String!, $userId: uuid!) {
    insert_Organization_one(object: { name: $name, type: OTHER, OrganizationAdmins: { data: { userId: $userId } } }) {
      id
    }
  }
`;
const INSERT_PROGRAMS = `
  mutation InsertPrograms($organizationId: Int!, $title: String!) {
    courses: insert_Program_one(object: { title: $title, type: COURSES, organizationId: $organizationId }) {
      id
    }
    degrees: insert_Program_one(object: { title: $title, type: DEGREES, organizationId: $organizationId }) {
      id
    }
  }
`;
const ORG_ADMIN_ID = `
  query OrgAdminId {
    User(where: { email: { _eq: "orgadmin@example.com" } }) {
      id
    }
  }
`;
const SET_CAPABILITIES = `
  mutation SetCapabilities($organizationId: Int!, $capabilities: OrganizationAdmin_set_input!) {
    update_OrganizationAdmin(where: { organizationId: { _eq: $organizationId } }, _set: $capabilities) {
      affected_rows
    }
  }
`;
const INSERT_GROUP = `
  mutation InsertGroup($group: CourseGroupOption_insert_input!) {
    insert_CourseGroupOption_one(object: $group) {
      id
    }
  }
`;
const CLEAN_UP = `
  mutation CleanUp($title: String!) {
    delete_CourseDegree(where: { Course: { title: { _like: $title } } }) {
      affected_rows
    }
    delete_CourseFundingOrganization(where: { Course: { title: { _like: $title } } }) {
      affected_rows
    }
    delete_Course(where: { title: { _like: $title } }) {
      affected_rows
    }
    # By organization, as the database gives every new one an Events program.
    delete_Program(where: { Organization: { name: { _like: $title } } }) {
      affected_rows
    }
    delete_CourseGroupOption(where: { title: { _like: $title } }) {
      affected_rows
    }
    delete_OrganizationAdmin(where: { Organization: { name: { _like: $title } } }) {
      affected_rows
    }
    delete_Organization(where: { name: { _like: $title } }) {
      affected_rows
    }
  }
`;
const LINKS = `
  query Links($title: String!) {
    Course(where: { title: { _eq: $title } }) {
      CourseGroups {
        groupOptionId
      }
      CourseDegrees {
        degreeCourseId
      }
    }
  }
`;

const send = async (role: 'admin' | keyof typeof tokens, document: DocumentNode | string, variables: Record<string, unknown>) => {
  const auth: Record<string, string> =
    role === 'admin'
      ? { 'x-hasura-admin-secret': adminSecret as string }
      : { authorization: `Bearer ${tokens[role]}`, 'x-hasura-role': role };
  const response = await fetch(url as string, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ query: typeof document === 'string' ? document : print(document), variables }),
  });
  return response.json();
};

const asAdmin = async (document: DocumentNode | string, variables: Record<string, unknown>) => {
  const { data, errors } = await send('admin', document, variables);
  if (errors) throw new Error(JSON.stringify(errors));
  return data;
};

const NO_CAPABILITY = {
  canManageCourses: false,
  canManageEvents: false,
  canManageDegrees: false,
  canManageSettings: false,
};
const SETTINGS_ADMIN = { ...NO_CAPABILITY, canManageSettings: true };

(enabled ? describe : describe.skip)('Course Group and degree links against local Hasura', () => {
  let organizationId: number;
  let ownProgram: number;
  let ownDegree: number;
  let ownGroup: number;
  let otherGroup: number;
  let copies = 0;

  const setCapabilities = (capabilities: object) => asAdmin(SET_CAPABILITIES, { organizationId, capabilities });

  const newCourse = (programId: number) => ({
    title: `Links ${RUN}-${copies++}`,
    tagline: '',
    language: 'DE',
    applicationEnd: '2030-01-01',
    maxMissedSessions: 0,
    programId,
    published: false,
    registrationType: 'APPROVAL_WITH_INPUT',
  });

  /** Copies a course with the links; the result is the links saved, or the error code. */
  const copy = async (
    links: { group?: number; degree?: number },
    { role = 'org_admin' as 'admin' | keyof typeof tokens, programId = ownProgram } = {}
  ) => {
    const course = newCourse(programId);
    const { errors } = await send(role, COPY_COURSES_TO_PROGRAM, {
      courses: [
        {
          ...course,
          ...(links.group && { CourseGroups: { data: [{ groupOptionId: links.group }] } }),
          ...(links.degree && { CourseDegrees: { data: [{ degreeCourseId: links.degree }] } }),
        },
      ],
    });
    const { Course } = await asAdmin(LINKS, { title: course.title });
    if (errors) {
      expect(Course).toEqual([]); // nothing half copied
      return errors[0].extensions.code;
    }
    return {
      group: Course[0].CourseGroups[0]?.groupOptionId,
      degree: Course[0].CourseDegrees[0]?.degreeCourseId,
    };
  };

  beforeAll(async () => {
    const { User } = await asAdmin(ORG_ADMIN_ID, {});
    const inserted = await asAdmin(INSERT_ORGANIZATION, { name: `Links ${RUN}`, userId: User[0].id });
    organizationId = inserted.insert_Organization_one.id;
    const programs = await asAdmin(INSERT_PROGRAMS, { organizationId, title: `Links ${RUN}` });
    ownProgram = programs.courses.id;
    const { insert_Course } = await asAdmin(COPY_COURSES_TO_PROGRAM, {
      courses: [newCourse(programs.degrees.id)],
    });
    ownDegree = insert_Course.returning[0].id;

    const insertGroup = async (owner: number) => {
      const group = { title: `Links ${RUN} ${owner}`, order: 99, sliderGroup: false, organizationId: owner };
      return (await asAdmin(INSERT_GROUP, { group })).insert_CourseGroupOption_one.id;
    };
    ownGroup = await insertGroup(organizationId);
    otherGroup = await insertGroup(OTHER_ORG);
  });

  beforeEach(() => setCapabilities(SETTINGS_ADMIN));

  afterAll(async () => {
    await asAdmin(CLEAN_UP, { title: `Links ${RUN}%` });
  });

  it("an Org Admin copies a course with their organization's Course Group and degree", async () => {
    const links = { group: ownGroup, degree: ownDegree };
    expect(await copy(links)).toEqual(links);
  });

  it("an Org Admin can't use a Course Group of no or another organization, or its degree", async () => {
    expect(await copy({ group: SHARED_GROUP })).toBe('permission-error');
    expect(await copy({ group: otherGroup })).toBe('permission-error');
    expect(await copy({ degree: OTHER_ORG_DEGREE })).toBe('permission-error');
  });

  it("an Org Admin can't copy into another organization's program", async () => {
    expect(await copy({ group: ownGroup }, { programId: OTHER_ORG_PROGRAM })).toBe('permission-error');
  });

  it('an Org Admin needs the capability for the course and for the degree', async () => {
    await setCapabilities({ ...NO_CAPABILITY, canManageCourses: true });
    expect(await copy({ group: ownGroup })).toEqual({ group: ownGroup });
    expect(await copy({ degree: ownDegree })).toBe('permission-error');

    await setCapabilities({ ...NO_CAPABILITY, canManageCourses: true, canManageDegrees: true });
    expect(await copy({ degree: ownDegree })).toEqual({ degree: ownDegree });

    await setCapabilities({ ...NO_CAPABILITY, canManageDegrees: true });
    expect(await copy({ degree: ownDegree })).toBe('permission-error');

    await setCapabilities({ ...NO_CAPABILITY, canManageEvents: true });
    expect(await copy({ group: ownGroup })).toBe('permission-error');
  });

  const currentLinks = async (title: string) => {
    const { Course } = await asAdmin(LINKS, { title });
    return {
      groups: Course[0].CourseGroups.map(({ groupOptionId }: { groupOptionId: number }) => groupOptionId),
      degrees: Course[0].CourseDegrees.map(({ degreeCourseId }: { degreeCourseId: number }) => degreeCourseId),
    };
  };
  const TAGS = {
    group: [INSERT_COURSE_GROUP_TAG, DELETE_COURSE_GROUP_TAG],
    degree: [INSERT_COURSE_DEGREE_TAG, DELETE_COURSE_DEGREE_TAG],
  };

  /** A new course, made by an Admin, with the links given. */
  const existingCourse = async (links: { group?: number; degree?: number } = {}, programId = ownProgram) => {
    const course = newCourse(programId);
    const { insert_Course } = await asAdmin(COPY_COURSES_TO_PROGRAM, { courses: [course] });
    const itemId: number = insert_Course.returning[0].id;
    if (links.group) await asAdmin(INSERT_COURSE_GROUP_TAG, { itemId, tagId: links.group });
    if (links.degree) await asAdmin(INSERT_COURSE_DEGREE_TAG, { itemId, tagId: links.degree });
    return { itemId, title: course.title };
  };

  it('an Org Admin adds and removes their own Course Group and degree on an existing course', async () => {
    const { itemId, title } = await existingCourse();
    for (const [insert, , tagId] of [
      [...TAGS.group, ownGroup],
      [...TAGS.degree, ownDegree],
    ] as [DocumentNode, DocumentNode, number][]) {
      expect((await send('org_admin', insert, { itemId, tagId })).errors).toBeUndefined();
    }
    expect(await currentLinks(title)).toEqual({ groups: [ownGroup], degrees: [ownDegree] });
    await send('org_admin', TAGS.group[1], { itemId, tagId: ownGroup });
    await send('org_admin', TAGS.degree[1], { itemId, tagId: ownDegree });
    expect(await currentLinks(title)).toEqual({ groups: [], degrees: [] });
  });

  it("an Org Admin can't add or remove a Course Group of no or another organization, or its degree", async () => {
    for (const [[insert, remove], links] of [
      [TAGS.group, { group: SHARED_GROUP }],
      [TAGS.group, { group: otherGroup }],
      [TAGS.degree, { degree: OTHER_ORG_DEGREE }],
    ] as [DocumentNode[], { group?: number; degree?: number }][]) {
      const tagId = links.group ?? links.degree;
      const empty = await existingCourse();
      const { errors } = await send('org_admin', insert, { itemId: empty.itemId, tagId });
      expect(errors[0].extensions.code).toBe('permission-error');

      const linked = await existingCourse(links);
      const before = await currentLinks(linked.title);
      await send('org_admin', remove, { itemId: linked.itemId, tagId });
      expect(await currentLinks(linked.title)).toEqual(before);
    }
  });

  it("an Org Admin can't change the links of another organization's course", async () => {
    const links = { group: ownGroup, degree: ownDegree };
    const empty = await existingCourse({}, OTHER_ORG_PROGRAM);
    const linked = await existingCourse(links, OTHER_ORG_PROGRAM);
    for (const kind of ['group', 'degree'] as const) {
      const [insert, remove] = TAGS[kind];
      const { errors } = await send('org_admin', insert, { itemId: empty.itemId, tagId: links[kind] });
      expect(errors[0].extensions.code).toBe('permission-error');
      await send('org_admin', remove, { itemId: linked.itemId, tagId: links[kind] });
    }
    expect(await currentLinks(linked.title)).toEqual({ groups: [ownGroup], degrees: [ownDegree] });
  });

  it('an Org Admin needs the capability to remove links too', async () => {
    const { itemId, title } = await existingCourse({ group: ownGroup, degree: ownDegree });
    await setCapabilities({ ...NO_CAPABILITY, canManageCourses: true });
    await send('org_admin', TAGS.degree[1], { itemId, tagId: ownDegree });
    await setCapabilities({ ...NO_CAPABILITY, canManageDegrees: true });
    await send('org_admin', TAGS.degree[1], { itemId, tagId: ownDegree });
    await send('org_admin', TAGS.group[1], { itemId, tagId: ownGroup });
    expect(await currentLinks(title)).toEqual({ groups: [ownGroup], degrees: [ownDegree] });
  });

  it("an instructor can't change the links of a course", async () => {
    const { itemId } = await existingCourse({ group: ownGroup, degree: ownDegree });
    for (const [document, tagId] of [
      [TAGS.group[0], ownGroup],
      [TAGS.group[1], ownGroup],
      [TAGS.degree[0], ownDegree],
      [TAGS.degree[1], ownDegree],
    ] as [DocumentNode, number][]) {
      const { errors } = await send('instructor', document, { itemId, tagId });
      expect(errors[0].extensions.code).toBe('validation-failed');
    }
  });

  it('only an Org Admin of the organization switches certificates on', async () => {
    const changes = { achievementCertificatePossible: true, attendanceCertificatePossible: true };
    const own = await existingCourse();
    const other = await existingCourse({}, OTHER_ORG_PROGRAM);

    const saved = await send('org_admin', UPDATE_COURSE_PROPERTY, { id: own.itemId, changes });
    expect(saved.errors).toBeUndefined();
    expect(saved.data.update_Course_by_pk.id).toBe(own.itemId);

    const refused = await send('org_admin', UPDATE_COURSE_PROPERTY, { id: other.itemId, changes });
    expect(refused.data.update_Course_by_pk).toBeNull();

    const { errors } = await send('instructor', UPDATE_COURSE_PROPERTY, { id: own.itemId, changes });
    expect(errors[0].extensions.code).toBe('validation-failed');
  });

  describe('funding organizations', () => {
    const FUNDERS = `query Funders($courseId: Int!) {
      CourseFundingOrganization(where: { courseId: { _eq: $courseId } }) { organizationId }
    }`;
    const SET_API_KEY_HASH = `mutation SetApiKeyHash($id: Int!, $hash: String) {
      update_Organization_by_pk(pk_columns: { id: $id }, _set: { apiKeyHash: $hash }) { id }
    }`;
    const INSERT_FUNDER = `mutation InsertFunder($name: String!) {
      insert_Organization_one(object: { name: $name, type: OTHER }) { id }
    }`;
    // No organization of the Org Admin: they may choose any without an API key.
    let funder: number;

    const setApiKeyHash = (hash: string | null) => asAdmin(SET_API_KEY_HASH, { id: funder, hash });
    const fundersOf = async (courseId: number) =>
      (await asAdmin(FUNDERS, { courseId })).CourseFundingOrganization.map(
        ({ organizationId: id }: { organizationId: number }) => id
      );
    const add = (role: 'admin' | keyof typeof tokens, courseId: number) =>
      send(role, INSERT_COURSE_FUNDING_ORGANIZATION, { courseId, organizationId: funder });
    const remove = (role: 'admin' | keyof typeof tokens, courseId: number) =>
      send(role, DELETE_COURSE_FUNDING_ORGANIZATION, { courseId, organizationId: funder });

    beforeAll(async () => {
      funder = (await asAdmin(INSERT_FUNDER, { name: `Links ${RUN} funder` })).insert_Organization_one.id;
    });
    beforeEach(() => setApiKeyHash(null));

    it('an Org Admin adds and removes one without an API key', async () => {
      const { itemId } = await existingCourse();
      expect((await add('org_admin', itemId)).errors).toBeUndefined();
      expect(await fundersOf(itemId)).toEqual([funder]);
      await remove('org_admin', itemId);
      expect(await fundersOf(itemId)).toEqual([]);
    });

    it('only an Admin adds or removes one with an API key', async () => {
      const { itemId } = await existingCourse();
      await setApiKeyHash(`hash ${RUN}`);
      expect((await add('org_admin', itemId)).errors[0].extensions.code).toBe('permission-error');
      expect((await add('admin', itemId)).errors).toBeUndefined();
      await remove('org_admin', itemId);
      expect(await fundersOf(itemId)).toEqual([funder]);
      await remove('admin', itemId);
      expect(await fundersOf(itemId)).toEqual([]);
    });

    it('one that gets an API key later stays, and the Org Admin can no longer remove it', async () => {
      const { itemId } = await existingCourse();
      await add('org_admin', itemId);
      await setApiKeyHash(`hash ${RUN}`);
      await remove('org_admin', itemId);
      expect(await fundersOf(itemId)).toEqual([funder]);
    });

    it("an Org Admin needs the capability and can't change another organization's course", async () => {
      await setCapabilities({ ...SETTINGS_ADMIN, canManageCourses: true });
      const other = await existingCourse({}, OTHER_ORG_PROGRAM);
      expect((await add('org_admin', other.itemId)).errors[0].extensions.code).toBe('permission-error');
      await add('admin', other.itemId);
      await remove('org_admin', other.itemId);
      expect(await fundersOf(other.itemId)).toEqual([funder]);

      const own = await existingCourse();
      await setCapabilities({ ...NO_CAPABILITY, canManageEvents: true });
      expect((await add('org_admin', own.itemId)).errors[0].extensions.code).toBe('permission-error');
      await add('admin', own.itemId);
      await remove('org_admin', own.itemId);
      expect(await fundersOf(own.itemId)).toEqual([funder]);
    });

    it("an instructor can't change them, nor see who has an API key", async () => {
      const { itemId } = await existingCourse();
      expect((await add('instructor', itemId)).errors[0].extensions.code).toBe('validation-failed');
      expect((await remove('instructor', itemId)).errors[0].extensions.code).toBe('validation-failed');
      const query = `query { OrganizationReportAccess(limit: 1) { hasReportAccess } }`;
      expect((await send('instructor', query, {})).errors[0].extensions.code).toBe('validation-failed');
    });

    it('an Org Admin sees that there is an API key, but not its hash', async () => {
      await setApiKeyHash(`hash ${RUN}`);
      const query = (fields: string) => `query ($id: Int!) { Organization_by_pk(id: $id) { ${fields} } }`;
      const seen = await send('org_admin', query('ReportAccess { hasReportAccess } Settings { apiKeyHash }'), {
        id: funder,
      });
      expect(seen.data.Organization_by_pk).toEqual({ ReportAccess: { hasReportAccess: true }, Settings: null });
      const hash = await send('org_admin', query('apiKeyHash'), { id: funder });
      expect(hash.errors[0].extensions.code).toBe('validation-failed');
    });
  });

  it("an instructor can't copy a course with links", async () => {
    expect(await copy({ group: ownGroup }, { role: 'instructor' })).toBe('validation-failed');
  });

  it('an Admin can set every link', async () => {
    const links = { group: SHARED_GROUP, degree: OTHER_ORG_DEGREE };
    expect(await copy(links, { role: 'admin' })).toEqual(links);
  });
});
