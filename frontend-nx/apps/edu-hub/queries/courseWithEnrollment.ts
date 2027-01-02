import { gql } from '@apollo/client';

import { COURSE_FRAGMENT } from './courseFragment';
import { ENROLLMENT_FRAGMENT } from './enrollmentFragment';
import { USER_PROGRAM_FRAGMENT } from './programFragment';
import { SESSION_FRAGMENT } from './sessionFragement';
import { SESSION_ONLINE_LINKS_FRAGMENT } from './onlineMeetingLink';

export const COURSE_WITH_ENROLLMENT = gql`
  ${COURSE_FRAGMENT}
  ${ENROLLMENT_FRAGMENT}
  ${SESSION_FRAGMENT}
  ${USER_PROGRAM_FRAGMENT}
  ${SESSION_ONLINE_LINKS_FRAGMENT}
  # Runs as the logged-in role, so it may read the meeting links Hasura lets that user see.
  query CourseWithEnrollment($id: Int!, $userId: uuid!) {
    Course_by_pk(id: $id) {
      ...CourseFragment
      chatLink
      matrixRoomId
      # LinkVideoCall
      CourseEnrollments {
        ...EnrollmentFragment
        cancellationRequestedAt
        # Also true for a paid Ticket someone else bought, whose invoice is the buyer's (#2338).
        isPaid
        # The checkout of an application with payment was left unpaid: not applied yet (#2361).
        isUnpaidApplication
        withdrawnAt
        # What the Ticket cost, which withdrawing the application refunds (#2366): its tier and the
        # add-ons of its current Order. Those of earlier Orders are history.
        orderId
        priceAtPurchase
        TicketAddons {
          id
          orderId
          priceAtPurchase
        }
      }
      CourseLocations {
        id
        locationOption
        defaultSessionAddress
        OnlineMeetingLink {
          id
          url
        }
      }
      Program {
        ...ProgramFragment
        Sessions(order_by: { startDateTime: asc }) {
          ...SessionFragment
          ...SessionOnlineLinksFragment
          Attendances(where: { User: { id: { _eq: $userId } } }) {
            id
            status
            source
            updated_at
          }
        }
      }
      Sessions (order_by: { startDateTime: asc }) {
        ...SessionFragment
        ...SessionOnlineLinksFragment
        Attendances(where: { User: { id: { _eq: $userId } } }) {
          id
          status
          source
          updated_at
        }
      }
    }
  }
`;
