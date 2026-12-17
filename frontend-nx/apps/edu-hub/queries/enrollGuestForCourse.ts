import { gql } from '@apollo/client';

/**
 * An Organizer enrolls a Guest without an account (ADR 0012). Unlike the public
 * guest form, the result says whether the address already had an account or
 * guest record - only the course's Organizers may call it.
 */
export const ENROLL_GUEST_FOR_COURSE = gql`
  mutation EnrollGuestForCourse(
    $courseId: Int!
    $firstName: String!
    $lastName: String!
    $email: String!
    $organizationName: String
  ) {
    enrollGuestForCourse(
      courseId: $courseId
      firstName: $firstName
      lastName: $lastName
      email: $email
      organizationName: $organizationName
    ) {
      success
      error
      messageKey
      userId
      existingAccount
      existingGuest
      alreadyEnrolled
    }
  }
`;
