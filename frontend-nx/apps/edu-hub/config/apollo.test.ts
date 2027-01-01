/** @jest-environment node */
import { gql } from '@apollo/client';

import { client } from './apollo';

const QUERY = gql`
  query Deadline {
    Course_by_pk(id: 7) {
      id
      applicationEnd
    }
  }
`;

const readBack = (applicationEnd: string | null) => {
  client.cache.writeQuery({ query: QUERY, data: { Course_by_pk: { __typename: 'Course', id: 7, applicationEnd } } });
  return client.cache.readQuery<{ Course_by_pk: { applicationEnd: Date | null } }>({ query: QUERY })?.Course_by_pk
    .applicationEnd;
};

describe('the registration deadline in the cache', () => {
  it('is a date', () => {
    expect(readBack('2027-03-01')).toEqual(new Date('2027-03-01'));
  });

  it('stays empty when a course has none', () => {
    expect(readBack(null)).toBeNull();
  });
});
