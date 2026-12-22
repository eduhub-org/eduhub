import { gql } from '@apollo/client';

import { APPLICATION_CHOICE_FRAGMENT, COURSE_PLACES_FRAGMENT } from './acceptApplications';

// Declining applicants on a course with application and payment (ADR 0015, #2364). The decline
// itself is the cancelEnrollments action (./ticketRefunds), which refunds; the database refuses to
// decline a paid application any other way.

/**
 * Which of the chosen people can be declined: undecided ones, and declined ones whose refund may
 * still be missing (enrollmentRefunds tells).
 */
export const APPLICATIONS_TO_DECLINE = gql`
  query ApplicationsToDecline($courseId: Int!, $enrollmentIds: [Int!]!) {
    Course_by_pk(id: $courseId) {
      id
      CourseEnrollments(
        where: {
          id: { _in: $enrollmentIds }
          isTest: { _eq: false }
          status: { _in: [APPLIED, WAITLIST, INVITED, REJECTED] }
          isUnpaidApplication: { _eq: false }
        }
        order_by: { id: asc }
      ) {
        id
        status
        User {
          id
          firstName
          lastName
        }
      }
    }
  }
`;

/** Everyone rated green or red who is still undecided, in application order, and the places left. */
export const RATED_APPLICATIONS = gql`
  ${COURSE_PLACES_FRAGMENT}
  ${APPLICATION_CHOICE_FRAGMENT}
  query RatedApplications($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      ...CoursePlacesFragment
      ToAccept: CourseEnrollments(
        where: {
          motivationRating: { _eq: INVITE }
          isTest: { _eq: false }
          status: { _eq: APPLIED }
          isUnpaidApplication: { _eq: false }
        }
        order_by: { id: asc }
      ) {
        ...ApplicationChoiceFragment
      }
      ToDecline: CourseEnrollments(
        where: {
          motivationRating: { _eq: DECLINE }
          isTest: { _eq: false }
          status: { _in: [APPLIED, WAITLIST] }
          isUnpaidApplication: { _eq: false }
        }
        order_by: { id: asc }
      ) {
        id
      }
    }
  }
`;
