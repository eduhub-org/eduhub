/**
 * @jest-environment node
 *
 * Who may put a course into a Course Group or link it to a degree, checked against a real local
 * Hasura with real Keycloak tokens and the mutation "copy course" sends. Skipped unless the
 * variables of lib/mcp/hasura.integration.test.ts and MCP_IT_HASURA_ADMIN_SECRET are set, so CI
 * skips it.
 *
 * Seed data it relies on (backend/seeds): orgadmin@example.com administers organization 9100,
 * which has the COURSES program 9201 and the degree 9003; degree 7000 belongs to another
 * organization; Course Group 1 belongs to none. The test changes that admin's capabilities and
 * puts them back, and deletes the courses and Course Groups it creates.
 */
import { DocumentNode, print } from 'graphql';

import { COPY_COURSES_TO_PROGRAM } from './copyCourse';
import { INSERT_COURSE_DEGREE_TAG } from './courseDegree';
import { INSERT_COURSE_GROUP_TAG } from './courseGroup';

const url = process.env.MCP_IT_HASURA_URL;
const adminSecret = process.env.MCP_IT_HASURA_ADMIN_SECRET;
const tokens = { instructor: process.env.MCP_IT_TOKEN_INSTRUCTOR, org_admin: process.env.MCP_IT_TOKEN_ORGADMIN };
const enabled = !!(url && adminSecret && tokens.instructor && tokens.org_admin);

const ORG_9100 = 9100;
const OTHER_ORG = 1;
const ORG_9100_COURSE = 9002;
const ORG_9100_PROGRAM = 9201;
const ORG_9100_DEGREE = 9003;
const OTHER_ORG_PROGRAM = 1;
const OTHER_ORG_DEGREE = 7000;
const SHARED_GROUP = 1;
const RUN = Date.now();

// Plain strings, so that `yarn apollo` generates no types for the test's own documents.
const SET_CAPABILITIES = `
  mutation SetCapabilities($capabilities: OrganizationAdmin_set_input!) {
    update_OrganizationAdmin(where: { organizationId: { _eq: 9100 }, User: { email: { _eq: "orgadmin@example.com" } } }, _set: $capabilities) {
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
    delete_Course(where: { title: { _like: $title } }) {
      affected_rows
    }
    delete_CourseGroupOption(where: { title: { _like: $title } }) {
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
// The seeded grant.
const SETTINGS_ADMIN = { ...NO_CAPABILITY, canManageEvents: true, canManageSettings: true };

(enabled ? describe : describe.skip)('Course Group and degree links against local Hasura', () => {
  let ownGroup: number;
  let otherGroup: number;
  let copies = 0;

  const setCapabilities = (capabilities: object) => asAdmin(SET_CAPABILITIES, { capabilities });

  /** Copies a course with the links; the result is the links saved, or the error code. */
  const copy = async (
    links: { group?: number; degree?: number },
    { role = 'org_admin' as 'admin' | keyof typeof tokens, programId = ORG_9100_PROGRAM } = {}
  ) => {
    const title = `Links ${RUN}-${copies++}`;
    const { errors } = await send(role, COPY_COURSES_TO_PROGRAM, {
      courses: [
        {
          title,
          tagline: '',
          language: 'DE',
          applicationEnd: '2030-01-01',
          maxMissedSessions: 0,
          programId,
          published: false,
          registrationType: 'APPROVAL_WITH_INPUT',
          ...(links.group && { CourseGroups: { data: [{ groupOptionId: links.group }] } }),
          ...(links.degree && { CourseDegrees: { data: [{ degreeCourseId: links.degree }] } }),
        },
      ],
    });
    const { Course } = await asAdmin(LINKS, { title });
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
    const insertGroup = async (organizationId: number) => {
      const group = { title: `Links ${RUN} ${organizationId}`, order: 99, sliderGroup: false, organizationId };
      return (await asAdmin(INSERT_GROUP, { group })).insert_CourseGroupOption_one.id;
    };
    ownGroup = await insertGroup(ORG_9100);
    otherGroup = await insertGroup(OTHER_ORG);
  });

  beforeEach(() => setCapabilities(SETTINGS_ADMIN));

  afterAll(async () => {
    await setCapabilities(SETTINGS_ADMIN);
    await asAdmin(CLEAN_UP, { title: `Links ${RUN}%` });
  });

  it("an Org Admin copies a course with their organization's Course Group and degree", async () => {
    const links = { group: ownGroup, degree: ORG_9100_DEGREE };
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
    expect(await copy({ degree: ORG_9100_DEGREE })).toBe('permission-error');

    await setCapabilities({ ...NO_CAPABILITY, canManageCourses: true, canManageDegrees: true });
    expect(await copy({ degree: ORG_9100_DEGREE })).toEqual({ degree: ORG_9100_DEGREE });

    await setCapabilities({ ...NO_CAPABILITY, canManageDegrees: true });
    expect(await copy({ degree: ORG_9100_DEGREE })).toBe('permission-error');

    await setCapabilities({ ...NO_CAPABILITY, canManageEvents: true });
    expect(await copy({ group: ownGroup })).toBe('permission-error');
  });

  it.each(['org_admin', 'instructor'] as const)("%s can't change the links of an existing course", async (role) => {
    for (const [document, tagId] of [
      [INSERT_COURSE_GROUP_TAG, ownGroup],
      [INSERT_COURSE_GROUP_TAG, SHARED_GROUP],
      [INSERT_COURSE_DEGREE_TAG, ORG_9100_DEGREE],
      [INSERT_COURSE_DEGREE_TAG, OTHER_ORG_DEGREE],
    ] as [DocumentNode, number][]) {
      const { errors } = await send(role, document, { itemId: ORG_9100_COURSE, tagId });
      expect(errors[0].extensions.code).toBe('validation-failed');
    }
  });

  it("an instructor can't copy a course with links", async () => {
    expect(await copy({ group: ownGroup }, { role: 'instructor' })).toBe('validation-failed');
  });

  it('an Admin can set every link', async () => {
    const links = { group: SHARED_GROUP, degree: OTHER_ORG_DEGREE };
    expect(await copy(links, { role: 'admin' })).toEqual(links);
  });
});
