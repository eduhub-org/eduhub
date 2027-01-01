/**
 * @jest-environment node
 *
 * Who may change a course's Registration Type, checked against a real local Hasura with real
 * Keycloak tokens and the documents the course list sends. Skipped unless the variables of
 * lib/mcp/hasura.integration.test.ts are set (see there), so CI skips it.
 *
 * Seed data it relies on (backend/seeds): orgadmin@example.com is a settings admin of organization
 * 9100, which has program 9201 but not course 7001; instructor@example.com teaches course 7001.
 * The test deletes the courses and Ticket Template options it creates; program 9201 keeps an
 * empty Ticket Template, which is never copied.
 */
import { DocumentNode, print } from 'graphql';

import { COPY_COURSES_TO_PROGRAM } from './copyCourse';
import { DELETE_A_COURSE, UPDATE_COURSE_PROPERTY } from './mutateCourse';
import {
  COURSES_TICKETS,
  DELETE_TICKET_OPTION,
  INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION,
  INSERT_TICKET_OPTION,
  PROGRAM_TICKET_TEMPLATE,
} from './ticket';

const url = process.env.MCP_IT_HASURA_URL;
const tokens = { instructor: process.env.MCP_IT_TOKEN_INSTRUCTOR, org_admin: process.env.MCP_IT_TOKEN_ORGADMIN };
const enabled = !!(url && tokens.instructor && tokens.org_admin);

const OTHER_ORG_COURSE = 7001; // taught by instructor@example.com
const ORG_9100_PROGRAM = 9201;
const RUN = Date.now();

const send = async (role: keyof typeof tokens, document: DocumentNode, variables: Record<string, unknown>) => {
  const response = await fetch(url as string, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens[role]}`, 'x-hasura-role': role, 'content-type': 'application/json' },
    body: JSON.stringify({ query: print(document), variables }),
  });
  return response.json();
};

const asOrgAdmin = async (document: DocumentNode, variables: Record<string, unknown>) => {
  const { data, errors } = await send('org_admin', document, variables);
  if (errors) throw new Error(JSON.stringify(errors));
  return data;
};

(enabled ? describe : describe.skip)('Registration Type permissions against local Hasura', () => {
  const courseIds: number[] = [];
  let templateOptionId: number;

  /** Creates a course the way "copy course" does. */
  const copyCourse = async (registrationType: string) => {
    const data = await asOrgAdmin(COPY_COURSES_TO_PROGRAM, {
      courses: [
        {
          title: `Registration Type ${RUN}-${courseIds.length}`,
          tagline: '',
          language: 'DE',
          applicationEnd: '2030-01-01',
          maxMissedSessions: 0,
          programId: ORG_9100_PROGRAM,
          published: false,
          registrationType,
        },
      ],
    });
    const { id } = data.insert_Course.returning[0];
    courseIds.push(id);
    return id as number;
  };

  const optionNames = async (courseId: number) => {
    const { Ticket } = await asOrgAdmin(COURSES_TICKETS, { courseIds: [courseId] });
    return Ticket.flatMap((ticket: { TicketOptions: { name: string }[] }) => ticket.TicketOptions.map((o) => o.name));
  };

  beforeAll(async () => {
    const option = { kind: 'TIER', name: `Template ${RUN}`, price: 10, vat: '19', sortOrder: 0 };
    const { Ticket } = await asOrgAdmin(PROGRAM_TICKET_TEMPLATE, { programId: ORG_9100_PROGRAM });
    if (Ticket.length) {
      const data = await asOrgAdmin(INSERT_TICKET_OPTION, { option: { ...option, ticketId: Ticket[0].id } });
      templateOptionId = data.insert_TicketOption_one.id;
    } else {
      const data = await asOrgAdmin(INSERT_PROGRAM_TICKET_TEMPLATE_WITH_OPTION, { programId: ORG_9100_PROGRAM, option });
      templateOptionId = data.insert_Ticket_one.TicketOptions[0].id;
    }
  });

  afterAll(async () => {
    for (const id of courseIds) await asOrgAdmin(DELETE_A_COURSE, { id });
    if (templateOptionId) await asOrgAdmin(DELETE_TICKET_OPTION, { id: templateOptionId });
  });

  it('an Org Admin switches the type, and the course gets the Ticket Template', async () => {
    const id = await copyCourse('APPROVAL_WITH_INPUT');
    expect(await optionNames(id)).toEqual([]);

    const changes = { registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', externalRegistrationLink: null };
    const data = await asOrgAdmin(UPDATE_COURSE_PROPERTY, { id, changes });

    expect(data.update_Course_by_pk).toMatchObject({ id });
    expect(await optionNames(id)).toContain(`Template ${RUN}`);
  });

  it('an Org Admin copies a course with its type, and the copy gets the Ticket Template', async () => {
    const id = await copyCourse('APPROVAL_WITH_INPUT_AND_PAYMENT');
    expect(await optionNames(id)).toContain(`Template ${RUN}`);
  });

  it("an Org Admin can't switch the type of another organization's course", async () => {
    const data = await asOrgAdmin(UPDATE_COURSE_PROPERTY, {
      id: OTHER_ORG_COURSE,
      changes: { registrationType: 'DIRECT_CONFIRMATION' },
    });
    expect(data.update_Course_by_pk).toBeNull();
  });

  it("an instructor can't switch the type of their own course", async () => {
    const { errors } = await send('instructor', UPDATE_COURSE_PROPERTY, {
      id: OTHER_ORG_COURSE,
      changes: { registrationType: 'DIRECT_CONFIRMATION' },
    });
    expect(errors[0].message).toContain("field 'registrationType' not found in type: 'Course_set_input'");
  });
});
