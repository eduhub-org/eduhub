import { gql } from '@apollo/client';

import { COURSE_FRAGMENT, COURSE_TILE_FRAGMENT_ANONYMOUS } from './courseFragment';
import { COURSE_INSTRUCTOR_FRAGMENT } from './courseInstructorFragment';
import { PROGRAM_FRAGMENT_MINIMUM_PROPERTIES } from './programFragment';
import { TICKET_OPTION_FRAGMENT, TICKET_QUESTION_FRAGMENT } from './ticket';

export const COURSE_LIST_ANONYMOUS = gql`
  ${COURSE_TILE_FRAGMENT_ANONYMOUS}
  query CourseTileListAnonymous {
    Course(order_by: { id: desc }) {
      ...CourseTileFragmentAnonymous
    }
  }
`;

export const COURSE_LIST = gql`
  ${COURSE_FRAGMENT}
  query CourseList {
    Course(order_by: { updated_at: desc }) {
      ...CourseFragment
    }
  }
`;

/**
 * The course list with the expandable rows, and what the Setup Points of each course are worked out
 * from (`helpers/courseSetup.ts`). Org Admins run it too, so they must be able to read every field.
 *
 * The long texts are not loaded: for those the setup only has to know whether they are filled in,
 * which the three lists of ids at the end say. They cover every course matching $where, not only
 * the page. Copying a course loads its texts on its own (COURSE_TEXTS).
 *
 * For a search, $where holds "%%" or "%something%".
 */
export const ADMIN_COURSE_LIST = gql`
  ${COURSE_INSTRUCTOR_FRAGMENT}
  ${PROGRAM_FRAGMENT_MINIMUM_PROPERTIES}
  ${TICKET_OPTION_FRAGMENT}
  ${TICKET_QUESTION_FRAGMENT}
  query AdminCourseList(
    $where: Course_bool_exp! = {}
    $limit: Int = null
    $offset: Int = 0
    $order_by: [Course_order_by!] = [{updated_at: desc}]
  ) {
    Course(
      order_by: $order_by
      where: $where
      limit: $limit
      offset: $offset
    ) {
      id
      title
      published
      language
      ects
      requiredEcts
      requiredEventCount
      weekDay
      startTime
      endTime
      applicationEnd
      coverImage
      coverImageCredits
      maxMissedSessions
      maxParticipants
      showAvailablePlaces
      learningGoals
      headingDescriptionField1
      headingDescriptionField2
      achievementCertificatePossible
      attendanceCertificatePossible
      projectProposalsEnabled
      projectSubmissionDeadline
      externalRegistrationLink
      registrationType
      registrationButtonLabelDe
      registrationButtonLabelEn
      guestRegistrationEnabled
      formbricksEnrollmentSurveyUrl
      sessionReminderLeadHours
      chatLink
      matrixRoomId
      programId
      Program {
        ...ProgramFragmentMinimumProperties
        organizationId
        matrixSpaceId
        matrixInstructorRoomId
      }
      # Set when this event was created from a session of another course.
      sourceSessionId
      SourceSession {
        id
        Course {
          id
          title
        }
      }
      CourseInstructors(order_by: { id: desc }) {
        ...CourseInstructorFragment
      }
      CourseLocations {
        id
        locationOption
        defaultSessionAddress
        defaultSessionAddressId
        OnlineMeetingLink {
          id
          url
        }
      }
      Sessions(order_by: { startDateTime: asc }) {
        id
        title
        startDateTime
        endDateTime
        SessionAddresses {
          id
          address
          courseLocationId
          locationAddressId
          OnlineMeetingLink {
            id
            url
          }
        }
      }
      Ticket {
        id
        maxPerOrder
        rightOfWithdrawal
        TicketOptions {
          ...TicketOptionFragment
        }
        TicketQuestions {
          ...TicketQuestionFragment
        }
      }
      CourseFundingOrganizations {
        id
        Organization {
          id
          name
          description
          type
          logo
          ReportAccess {
            id
            hasReportAccess
          }
        }
      }
      InstructorPayment {
        id
        totalAmount
        lockedAt
      }
      InstructorPaymentShares: CourseInstructors(order_by: { id: asc }) {
        id
        PaymentShare {
          id
          amount
        }
      }
      courseSeriesId
      CourseEnrollments(where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }) {
        id
        userId
        CourseEnrollmentStatus {
          value
        }
      }
      CourseGroups {
        id
        groupOptionId
        CourseGroupOption {
          id
          title
          organizationId
          programType
        }
      }
      CourseDegrees {
        id
        degreeCourseId
        Course {
          title
        }
        DegreeCourse {
          title
          Program {
            id
            organizationId
          }
        }
      }
      # Latest session whose attendance has been checked, for the attendance column.
      lastSessionAttendanceRate
      LastCheckedSession: Sessions(
        where: { attendanceData: { _is_null: false } }
        # Same order as course_last_session_attendance_rate, which sorts this column.
        order_by: [{ startDateTime: desc }, { id: desc }]
        limit: 1
      ) {
        id
        title
        startDateTime
        Attendances {
          id
          userId
          status
          source
          location
        }
      }
      AppliedAndUnratedCount: CourseEnrollments_aggregate(
        where: {
          _and: [
            { isTest: { _eq: false } }
            { isUnpaidApplication: { _eq: false } }
            { CourseEnrollmentStatus: { value: { _eq: "APPLIED" } } }
            { MotivationRating: { value: { _eq: "UNRATED" } } }
          ]
        }
      ) {
        aggregate {
          count
        }
      }
    }
    Course_aggregate(where: $where) {
      aggregate {
        count
      }
    }
    CoursesWithTagline: Course(where: { _and: [$where, { tagline: { _regex: "[^[:space:]]" } }] }) {
      id
    }
    CoursesWithContent1: Course(where: { _and: [$where, { contentDescriptionField1: { _regex: "[^[:space:]]" } }] }) {
      id
    }
    CoursesWithContent2: Course(where: { _and: [$where, { contentDescriptionField2: { _regex: "[^[:space:]]" } }] }) {
      id
    }
    CourseGroupOption {
      id
      title
      order
      sliderGroup
      programType
      organizationId
      contentType
    }
  }
`;

/** The texts the course list leaves out, for the courses that are being copied. */
export const COURSE_TEXTS = gql`
  query CourseTexts($courseIds: [Int!]!) {
    Course(where: { id: { _in: $courseIds } }) {
      id
      tagline
      contentDescriptionField1
      contentDescriptionField2
    }
  }
`;
