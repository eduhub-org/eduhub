import { gql } from '@apollo/client';

import { TICKET_OPTION_FRAGMENT } from './ticket';

// Accepting applicants on a course with application and payment (ADR 0015, #2363).

/**
 * What the accept dialog checks when it opens: which of the chosen people can still be accepted,
 * and the places of the course and its Ticket options, of which only accepted people hold any.
 */
export const APPLICATIONS_TO_ACCEPT = gql`
  ${TICKET_OPTION_FRAGMENT}
  query ApplicationsToAccept($courseId: Int!, $enrollmentIds: [Int!]!) {
    Course_by_pk(id: $courseId) {
      id
      maxParticipants
      TakenPlaces: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _in: [CONFIRMED, INVITED, REGISTERED] } }
      ) {
        aggregate {
          count
        }
      }
      Ticket {
        id
        maxPerOrder
        TicketOptions {
          ...TicketOptionFragment
        }
      }
      CourseEnrollments(
        where: {
          id: { _in: $enrollmentIds }
          isTest: { _eq: false }
          status: { _eq: APPLIED }
          isUnpaidApplication: { _eq: false }
        }
        order_by: { id: asc }
      ) {
        id
        orderId
        ticketOptionId
        # Add-ons of every Order this person was in; those of orderId count.
        TicketAddons {
          id
          orderId
          ticketOptionId
        }
        User {
          id
          firstName
          lastName
        }
      }
    }
  }
`;

/**
 * Confirms applicants at once, as they have paid already. Only rows still undecided and paid (or
 * free) change, so an application withdrawn or decided while the dialog was open is left alone;
 * `affected_rows` says how many were accepted.
 */
export const ACCEPT_APPLICATIONS = gql`
  mutation AcceptApplications($courseId: Int!, $enrollmentIds: [Int!]!) {
    update_CourseEnrollment(
      where: {
        _and: [
          { id: { _in: $enrollmentIds } }
          { courseId: { _eq: $courseId } }
          { status: { _eq: APPLIED } }
          { isUnpaidApplication: { _eq: false } }
        ]
      }
      _set: { status: CONFIRMED }
    ) {
      affected_rows
    }
  }
`;
