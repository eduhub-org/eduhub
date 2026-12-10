// Runs against the local Hasura of `docker compose up` and checks the database
// trigger that records when a Registration's Certificates are issued and
// withdrawn (ADR 0011). Skipped when that Hasura is not reachable, as in CI.
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { GET_DELETION_DATA, ERASE_PERSONAL_DATA, getErasureVariables } from '../anonymizeUser/personalData.js';

const ENDPOINT = process.env.LOCAL_HASURA_URL || 'http://localhost:8080/v1/graphql';
const ADMIN_SECRET = process.env.DEV_HASURA_ADMIN_SECRET || 'myadminsecretkey';

async function hasura(query, variables = {}) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hasura-admin-secret': ADMIN_SECRET },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(5000),
  });
  const body = await response.json();
  if (body.errors) throw new Error(JSON.stringify(body.errors));
  return body.data;
}

const stackUp = await hasura('{ __typename }').then(() => true, () => false);

const FIELDS = `
  achievementCertificateURL achievementCertificateIssuedAt achievementCertificateWithdrawnAt
  attendanceCertificateURL attendanceCertificateIssuedAt attendanceCertificateWithdrawnAt
`;

(stackUp ? describe : describe.skip)('certificate issue and withdrawal timestamps', () => {
  const userId = randomUUID();
  let enrollmentId;

  const setLinks = async (set) => (await hasura(
    `mutation ($id: Int!, $set: CourseEnrollment_set_input!) {
      update_CourseEnrollment_by_pk(pk_columns: { id: $id }, _set: $set) { ${FIELDS} }
    }`,
    { id: enrollmentId, set },
  )).update_CourseEnrollment_by_pk;

  const read = async () => (await hasura(
    `query ($id: Int!) { CourseEnrollment_by_pk(id: $id) { ${FIELDS} } }`,
    { id: enrollmentId },
  )).CourseEnrollment_by_pk;

  beforeAll(async () => {
    const { Course } = await hasura('{ Course(limit: 1, order_by: { id: asc }) { id } }');
    await hasura(
      'mutation ($user: User_insert_input!) { insert_User_one(object: $user) { id } }',
      { user: { id: userId, firstName: 'Cert', lastName: 'Timestamps', email: `cert-${userId}@example.com` } },
    );
    // isTest keeps the enrollment e-mail event trigger from sending anything.
    const { insert_CourseEnrollment_one: row } = await hasura(
      `mutation ($row: CourseEnrollment_insert_input!) { insert_CourseEnrollment_one(object: $row) { id } }`,
      { row: { userId, courseId: Course[0].id, status: 'CONFIRMED', motivationLetter: '', isTest: true } },
    );
    enrollmentId = row.id;
  });

  afterAll(async () => {
    await hasura(
      `mutation ($userId: uuid!) {
        delete_CourseEnrollment(where: { userId: { _eq: $userId } }) { affected_rows }
        delete_User_by_pk(id: $userId) { id }
      }`,
      { userId },
    );
  });

  it('starts without timestamps', async () => {
    expect(await read()).toMatchObject({
      achievementCertificateIssuedAt: null, achievementCertificateWithdrawnAt: null,
      attendanceCertificateIssuedAt: null, attendanceCertificateWithdrawnAt: null,
    });
  });

  let firstIssuedAt;

  it('sets IssuedAt when a Certificate is issued', async () => {
    const before = Date.now();
    const row = await setLinks({ achievementCertificateURL: 'certs/a1.pdf' });
    firstIssuedAt = row.achievementCertificateIssuedAt;
    expect(Date.parse(firstIssuedAt)).toBeGreaterThanOrEqual(before - 5000);
    expect(row.achievementCertificateWithdrawnAt).toBeNull();
    expect(row.attendanceCertificateIssuedAt).toBeNull();
  });

  it('keeps the timestamps when a Certificate is regenerated', async () => {
    const row = await setLinks({ achievementCertificateURL: 'certs/a2.pdf' });
    expect(row.achievementCertificateIssuedAt).toBe(firstIssuedAt);
    expect(row.achievementCertificateWithdrawnAt).toBeNull();
  });

  it('sets WithdrawnAt when a Certificate is removed, and keeps IssuedAt', async () => {
    const row = await setLinks({ achievementCertificateURL: null });
    expect(row.achievementCertificateIssuedAt).toBe(firstIssuedAt);
    expect(Date.parse(row.achievementCertificateWithdrawnAt)).toBeGreaterThanOrEqual(Date.parse(firstIssuedAt));
  });

  it('sets a new IssuedAt and clears WithdrawnAt when a Certificate is issued again', async () => {
    const row = await setLinks({ achievementCertificateURL: 'certs/a3.pdf' });
    expect(Date.parse(row.achievementCertificateIssuedAt)).toBeGreaterThan(Date.parse(firstIssuedAt));
    expect(row.achievementCertificateWithdrawnAt).toBeNull();
  });

  it('treats each Certificate kind on its own', async () => {
    const row = await setLinks({ attendanceCertificateURL: 'certs/t1.pdf' });
    expect(row.attendanceCertificateIssuedAt).not.toBeNull();
    expect(row.attendanceCertificateWithdrawnAt).toBeNull();
    expect(row.achievementCertificateWithdrawnAt).toBeNull();
  });

  it('does not count account deletion as a withdrawal', async () => {
    const before = await read();
    const data = await hasura(GET_DELETION_DATA, { userId });
    await hasura(ERASE_PERSONAL_DATA, getErasureVariables(data, userId));
    const after = await read();
    expect(after).toEqual({
      ...before,
      achievementCertificateURL: null,
      attendanceCertificateURL: null,
    });
  });
});
