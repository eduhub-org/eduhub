import { gql } from '@apollo/client';

// Shared Program selection for the degree enrollment views, so `type` (used for classification) and
// the display fields stay consistent across both queries.
const DEGREE_COURSE_PROGRAM_FIELDS = gql`
  fragment DegreeCourseProgramFields on Program {
    id
    type
    shortTitle
    title
  }
`;

export const DEGREE_COURSES = gql`
  query DegreeCourses {
    Course(where: {Program: {type: {_eq: "DEGREES"}}}) {
      id
      title
      Program {
        id
        organizationId
      }
    }
  }
`;

export const COMPLETED_DEGREE_ENROLLMENTS = gql`
  query CompletedDegreeEnrollments($degreeCourseId: Int!, $userId: uuid!) {
    CourseEnrollment(
      where: {
        isTest: { _eq: false },
        _or: [
          {
            userId: { _eq: $userId },
            Course: { CourseDegrees: { degreeCourseId: { _eq: $degreeCourseId } } },
            achievementCertificateURL: { _is_null: false }
          },
          {
            userId: { _eq: $userId },
            Course: {
              CourseDegrees: { degreeCourseId: { _eq: $degreeCourseId } },
              Program: { type: { _eq: "EVENTS" } }
            }
          }
        ]
      }
    ) {
      Course {
        id
        title
        ects
        Program {
          ...DegreeCourseProgramFields
        }
      }
    }
  }
  ${DEGREE_COURSE_PROGRAM_FIELDS}
`;

export const DEGREE_PARTICIPANTS_WITH_DEGREE_ENROLLMENTS = gql`
  query DegreeParticipantsWithDegreeEnrollments(
    $degreeCourseId: Int!
    $limit: Int = 15
    $offset: Int = 0
    $filter: CourseEnrollment_bool_exp = {}
    $order_by: [CourseEnrollment_order_by!] = {updated_at: desc}
  ) {
    Course_by_pk(id: $degreeCourseId) {
      # Without id Apollo cannot normalize this Course and stores it inline under
      # Course_by_pk, replacing ManagedCourse's reference; the two queries then
      # keep refetching each other on the manage page.
      id
      CourseEnrollments(
        limit: $limit
        offset: $offset
        where: { _and: [{ isTest: { _eq: false } }, $filter] }
        order_by: $order_by
      ) {
        id
        status
        achievementCertificateURL
        attendanceCertificateURL
        DegreeParticipationStats {
          ectsTotal
          attendedEventCount
        }
        User {
          id
          firstName
          lastName
          email
          CourseEnrollments(
            where: {
              isTest: { _eq: false }
              isUnpaidApplication: { _eq: false }
              Course: { CourseDegrees: { degreeCourseId: { _eq: $degreeCourseId } } }
            }
          ) {
            id
            status
            achievementCertificateURL
            attendanceCertificateURL
            updated_at
            Course {
              id
              title
              ects
              Program {
                ...DegreeCourseProgramFields
              }
            }
          }
        }
      }
      CourseEnrollments_aggregate(where: { _and: [{ isTest: { _eq: false } }, $filter] }) {
        aggregate {
          count
        }
      }
    }
  }
  ${DEGREE_COURSE_PROGRAM_FIELDS}
`;

export const INSERT_COURSE_DEGREE_TAG = gql`
  mutation InsertCourseDegreeTag($itemId: Int!, $tagId: Int!) {
    insert_CourseDegree(
      objects: { courseId: $itemId, degreeCourseId: $tagId }
    ) {
      affected_rows
    }
  }
`;

export const DELETE_COURSE_DEGREE_TAG = gql`
  mutation DeleteCourseDegreeTag($itemId: Int!, $tagId: Int!) {
    delete_CourseDegree(
      where: {
        Course: { id: { _eq: $itemId } }
        _and: { DegreeCourse: { id: { _eq: $tagId } } }
      }
    ) {
      affected_rows
    }
  }
`;
