import { gql } from '@apollo/client';

export const MULTI_PROGRAM_ENROLLMENTS = gql`
  query MultiProgramEnrollments($programIds: [Int!]) {
    Program(where: {id: {_in: $programIds}}) {
      id
      title
      shortTitle
      defaultApplicationEnd
      Courses {
        id
        title
        CourseEnrollments(where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }) {
          id
          status
          attendanceCertificateURL
          achievementCertificateURL
          created_at
          updated_at
        }
      }
    }
  }
`;
