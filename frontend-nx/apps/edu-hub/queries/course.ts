import { gql } from '@apollo/client';

import {
  ADMIN_COURSE_FRAGMENT,
  COURSE_FRAGMENT,
  COURSE_FRAGMENT_MINIMUM,
  COURSE_FRAGMENT_ANONYMOUS,
} from './courseFragment';
import { ADMIN_ENROLLMENT_FRAGMENT } from './enrollmentFragment';
import { ENROLLMENT_HISTORY_FRAGMENT } from './enrollmentHistoryFragment';
import { ADMIN_SESSION_FRAGMENT, SESSION_FRAGMENT } from './sessionFragement';
import { SESSION_ONLINE_LINKS_FRAGMENT } from './onlineMeetingLink';
import { USER_FRAGMENT } from './userFragment';
import { PROGRAM_FRAGMENT_MINIMUM_PROPERTIES } from './programFragment';

// Program-wide sessions are shown in every course of the program. Kept out
// of the course fragments so course lists do not fetch them.
export const COURSE = gql`
  ${COURSE_FRAGMENT}
  ${SESSION_FRAGMENT}
  query Course($id: Int!) {
    Course_by_pk(id: $id) {
      ...CourseFragment
      Program {
        id
        title
        Sessions(order_by: { startDateTime: asc }) {
          ...SessionFragment
        }
      }
    }
  }
`;

export const COURSE_ANONYMOUS = gql`
  ${COURSE_FRAGMENT_ANONYMOUS}
  ${SESSION_FRAGMENT}
  query CourseAnonymous($id: Int!) {
    Course_by_pk(id: $id) {
      ...CourseFragmentAnonymous
      Program {
        id
        title
        Sessions(order_by: { startDateTime: asc }) {
          ...SessionFragment
        }
      }
    }
  }
`;

export const COURSE_MINIMUM = gql`
  ${COURSE_FRAGMENT_MINIMUM}
  ${PROGRAM_FRAGMENT_MINIMUM_PROPERTIES}
  query CourseMinimum($id: Int!) {
    Course_by_pk(id: $id) {
      ...CourseFragmentMinimum
      Program {
        ...ProgramFragmentMinimumProperties
      }
    }
  }
`;

// Query to get the shell data needed for the initial manage course page.
/**
 * Whether the viewer may manage this course as an org admin: sent as org_admin with the
 * useManageCourseWhere scope (the course's program type must match one of their capabilities), so
 * it comes back empty for a course they may only read. The organizers tell the page whether the
 * viewer instructs the course, in which case the instructor role keeps applying.
 */
export const ORG_ADMIN_MANAGEABLE_COURSE = gql`
  query OrgAdminManageableCourse($where: Course_bool_exp!) {
    Course(where: $where, limit: 1) {
      id
      CourseInstructors {
        User {
          id
        }
      }
    }
  }
`;

export const MANAGED_COURSE = gql`
  ${ADMIN_COURSE_FRAGMENT}
  ${ADMIN_SESSION_FRAGMENT}
  ${SESSION_FRAGMENT}
  ${SESSION_ONLINE_LINKS_FRAGMENT}
  query ManagedCourse($id: Int!) {
    Course_by_pk(id: $id) {
      ...AdminCourseFragment
      CourseLocations {
        id
        defaultSessionAddress
        defaultSessionAddressId
        locationOption
        OnlineMeetingLink {
          id
          url
        }
      }
      Sessions(order_by: { startDateTime: asc }) {
        ...AdminSessionFragment
        # The public event created from this session, if any.
        PublicEvent {
          id
          title
          published
          publicParticipantCount
        }
      }
      Program {
        id
        title
        organizationId
        Sessions(order_by: { startDateTime: asc }) {
          ...SessionFragment
          ...SessionOnlineLinksFragment
        }
      }
    }
  }
`;

export const MANAGED_COURSE_APPLICATIONS = gql`
  ${ADMIN_ENROLLMENT_FRAGMENT}
  ${ENROLLMENT_HISTORY_FRAGMENT}
  ${USER_FRAGMENT}
  query ManagedCourseApplications(
    $id: Int!
    $limit: Int = 15
    $offset: Int = 0
    $filter: CourseEnrollment_bool_exp = {}
    $order_by: [CourseEnrollment_order_by!] = [{ id: asc }]
    $expirationCutoff: date!
  ) {
    Course_by_pk(id: $id) {
      id
      registrationType
      guestRegistrationEnabled
      matrixRoomId
      maxParticipants
      # The Ticket's tiers and questions, for the Ticket columns (ADR 0015, #2336).
      Ticket {
        id
        TicketOptions {
          id
          kind
          name
        }
        TicketQuestions {
          id
          label
          sortOrder
        }
      }
      # Places taken, counted like course_active_participant_count. Organizers may
      # overbook; the dialogs warn when an action takes more than are free.
      TakenPlaces: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _in: [CONFIRMED, INVITED, REGISTERED] } }
      ) {
        aggregate {
          count
        }
      }
      # Waitlist order, so the organizer can move people up first come, first served.
      WaitlistOrder: CourseEnrollments(
        where: { isTest: { _eq: false }, status: { _eq: WAITLIST } }
        order_by: [{ created_at: asc }, { id: asc }]
      ) {
        id
      }
      formbricksEnrollmentSurveyUrl
      Program {
        id
        defaultFormbricksEnrollmentSurveyUrl
      }
      Sessions(order_by: { startDateTime: asc }) {
        id
        startDateTime
      }
      # Someone who left the checkout unpaid has not applied (#2361): in no list, count or bulk action.
      # Except in this list while the refund of an earlier application failed (#2368): it stays
      # visible and can be tried again.
      CourseEnrollments(
        limit: $limit
        offset: $offset
        where: {
          _and: [
            { isTest: { _eq: false } }
            { _or: [{ isUnpaidApplication: { _eq: false } }, { failedRefundAmount: { _gt: 0 } }] }
            $filter
          ]
        }
        order_by: $order_by
      ) {
        ...AdminEnrollmentFragment
        questionnaireResponse
        withdrawnAt
        isUnpaidApplication
        failedRefundAmount
        refundToRetryAmount
        orderId
        ticketOptionId
        ticketAnswers
        # Add-ons of every Order this person was in; those of orderId count.
        TicketAddons {
          id
          orderId
          ticketOptionId
        }
        # Who bought the Ticket, when it is someone else (#2337).
        buyerName
        buyerEmail
        User {
          ...UserFragment
          CourseEnrollments(where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }) {
            ...EnrollmentHistoryFragment
          }
          status
          organizationName
          Organization {
            id
            name
          }
        }
      }
      CourseEnrollments_aggregate(
        where: {
          _and: [
            { isTest: { _eq: false } }
            { _or: [{ isUnpaidApplication: { _eq: false } }, { failedRefundAmount: { _gt: 0 } }] }
            $filter
          ]
        }
      ) {
        aggregate {
          count
        }
      }
      TotalCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }
      ) {
        aggregate {
          count
        }
      }
      ApprovedCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false }, motivationRating: { _eq: INVITE } }
      ) {
        aggregate {
          count
        }
      }
      InvitedCourseEnrollments: CourseEnrollments_aggregate(
        where: {
          isTest: { _eq: false }
          _or: [
            { status: { _in: [INVITED, CONFIRMED, COMPLETED, REGISTERED, EXPIRED, ABORTED] } }
            { status: { _eq: CANCELLED }, invitationExpirationDate: { _is_null: false } }
          ]
        }
      ) {
        aggregate {
          count
        }
      }
      ConfirmedCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _in: [CONFIRMED, COMPLETED, REGISTERED] } }
      ) {
        aggregate {
          count
        }
      }
      RejectedCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _eq: REJECTED } }
      ) {
        aggregate {
          count
        }
      }
      # The hourly expire_invitations cron flips lapsed INVITED enrollments to
      # EXPIRED, so between runs an invitation can be past its expiration date
      # while still INVITED. The table marks those as expired, so the aggregate
      # applies the same date rule to stay consistent.
      ExpiredCourseEnrollments: CourseEnrollments_aggregate(
        where: {
          isTest: { _eq: false }
          _or: [
            { status: { _eq: EXPIRED } }
            { status: { _eq: INVITED }, invitationExpirationDate: { _lt: $expirationCutoff } }
          ]
        }
      ) {
        aggregate {
          count
        }
      }
      AbortedCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _eq: ABORTED } }
      ) {
        aggregate {
          count
        }
      }
      # Active participants without an account; unconfirmed guest sign-ups have no enrollment yet.
      GuestCourseEnrollments: CourseEnrollments_aggregate(
        where: {
          isTest: { _eq: false }
          status: { _in: [CONFIRMED, COMPLETED, REGISTERED] }
          User: { status: { _eq: GUEST } }
        }
      ) {
        aggregate {
          count
        }
      }
      PendingCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, isUnpaidApplication: { _eq: false }, status: { _in: [APPLIED, INVITED] } }
      ) {
        aggregate {
          count
        }
      }
      WaitlistedCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _eq: WAITLIST } }
      ) {
        aggregate {
          count
        }
      }
      CancelledCourseEnrollments: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _eq: CANCELLED } }
      ) {
        aggregate {
          count
        }
      }
    }
  }
`;

export const MANAGED_COURSE_APPLICATION_RECIPIENTS = gql`
  query ManagedCourseApplicationRecipients(
    $id: Int!
    $limit: Int!
    $filter: CourseEnrollment_bool_exp = {}
  ) {
    Course_by_pk(id: $id) {
      id
      maxParticipants
      # Places taken, counted like course_active_participant_count. "Send by rating" invites no more
      # than maxParticipants minus this; other invitations warn before overbooking.
      TakenPlaces: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, status: { _in: [CONFIRMED, INVITED, REGISTERED] } }
      ) {
        aggregate {
          count
        }
      }
      # Someone who left the checkout unpaid has not applied (#2361): in no list, count or bulk action.
      CourseEnrollments(
        limit: $limit
        where: { _and: [{ isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }, $filter] }
        order_by: [{ User: { lastName: asc } }, { User: { firstName: asc } }, { id: asc }]
      ) {
        id
        status
        motivationRating
        created_at
        User {
          id
          firstName
          lastName
          email
        }
      }
      CourseEnrollments_aggregate(where: { _and: [{ isTest: { _eq: false }, isUnpaidApplication: { _eq: false } }, $filter] }) {
        aggregate {
          count
        }
      }
    }
  }
`;

export const INSERT_SESSION = gql`
  mutation InsertSession(
    $courseId: Int!
    $startTime: timestamptz!
    $endTime: timestamptz!
  ) {
    insert_Session(
      objects: {
        courseId: $courseId
        title: ""
        startDateTime: $startTime
        endDateTime: $endTime
        description: ""
      }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

export const DELETE_SESSION = gql`
  mutation DeleteSession($id: Int!) {
    delete_Session_by_pk(id: $id) {
      id
    }
  }
`;

export const UPDATE_SESSION_TITLE = gql`
  mutation UpdateSessionTitle($itemId: Int!, $text: String!) {
    update_Session_by_pk(
      pk_columns: { id: $itemId }
      _set: { title: $text }
    ) {
      id
      title
    }
  }
`;

export const UPDATE_SESSION_IS_MANDATORY = gql`
  mutation UpdateSessionIsMandatory($sessionId: Int!, $value: Boolean!) {
    update_Session_by_pk(
      pk_columns: { id: $sessionId }
      _set: { isMandatory: $value }
    ) {
      id
      isMandatory
    }
  }
`;

export const UPDATE_SESSION_START_TIME = gql`
  mutation UpdateSessionStartTime($sessionId: Int!, $value: timestamptz!) {
    update_Session_by_pk(
      pk_columns: { id: $sessionId }
      _set: { startDateTime: $value }
    ) {
      id
    }
  }
`;

export const UPDATE_SESSION_END_TIME = gql`
  mutation UpdateSessionEndTime($sessionId: Int!, $value: timestamptz!) {
    update_Session_by_pk(
      pk_columns: { id: $sessionId }
      _set: { endDateTime: $value }
    ) {
      id
    }
  }
`;

export const UPDATE_SESSION_DESCRIPTION = gql`
  mutation UpdateSessionDescription($itemId: Int!, $text: String!) {
    update_Session_by_pk(
      pk_columns: { id: $itemId }
      _set: { description: $text }
    ) {
      id
      description
    }
  }
`;

export const INSERT_NEW_SESSION_SPEAKER = gql`
  mutation InsertNewSessionSpeaker($sessionId: Int!, $userId: uuid!) {
    insert_SessionSpeaker(
      objects: { sessionId: $sessionId, userId: $userId }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

export const DELETE_SESSION_SPEAKER = gql`
  mutation DeleteSessionSpeaker($speakerId: Int!) {
    delete_SessionSpeaker_by_pk(id: $speakerId) {
      id
    }
  }
`;

export const INSERT_SESSION_ADDRESS = gql`
  mutation InsertSessionAddress($sessionId: Int!, $address: String!, $courseLocationId: Int!) {
    insert_SessionAddress(
      objects: { sessionId: $sessionId, address: $address, courseLocationId: $courseLocationId}
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

export const INSERT_SESSION_WITH_ADDRESSES = gql`
  mutation InsertSessionWithAddresses(
    $courseId: Int!
    $startTime: timestamptz!
    $endTime: timestamptz!
    $sessionAddresses: [SessionAddress_insert_input!]!
  ) {
    insert_Session(
      objects: {
        courseId: $courseId
        title: ""
        startDateTime: $startTime
        endDateTime: $endTime
        description: ""
        SessionAddresses: {
          data: $sessionAddresses
        }
      }
    ) {
      affected_rows
      returning {
        id
        SessionAddresses {
          id
          address
          courseLocationId
        }
      }
    }
  }
`;

export const UPDATE_SESSION_ADDRESS = gql`
  mutation UpdateSessionAddress(
    $itemId: Int!
    $value: Int
  ) {
    update_SessionAddress_by_pk(
      pk_columns: { id: $itemId }
      _set: { locationAddressId: $value }
    ) {
      id
      locationAddressId
    }
  }
`;

export const UPDATE_SESSION_ADDRESS_LOCATION = gql`
  mutation UpdateSessionAddressLocation(
    $itemId: Int!
    $locationAddressId: Int
  ) {
    update_SessionAddress_by_pk(
      pk_columns: { id: $itemId }
      _set: { locationAddressId: $locationAddressId }
    ) {
      id
      locationAddressId
    }
  }
`;

export const DELETE_SESSION_ADDRESS = gql`
  mutation DeleteSessionAddress($id: Int!) {
    delete_SessionAddress_by_pk(id: $id) {
      id
    }
  }
`;

export const DELETE_SESSION_ADDRESSES_BY_COURSE_AND_LOCATION = gql`
  mutation DeleteSessionAddressesByCourseAndLocation(
    $courseId: Int!,
    $courseLocationId: Int!
  ) {
    delete_SessionAddress(where: {
      Session: {courseId: {_eq: $courseId}},
      courseLocationId: {_eq: $courseLocationId}
    }) {
      affected_rows
    }
  }
`;

export const LOCATION_OPTIONS = gql`
  query LocationOptions {
    LocationOption {
      value
    }
  }
`;

export const INSERT_COURSE_LOCATION = gql`
  mutation InsertCourseLocation(
    $courseId: Int!
    $option: LocationOption_enum!
  ) {
    insert_CourseLocation(
      objects: {
        courseId: $courseId
        locationOption: $option
        defaultSessionAddress: ""
      }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

export const UPDATE_COURSE_LOCATION = gql`
  mutation UpdateCourseLocation(
    $locationId: Int!
    $value: LocationOption_enum!
  ) {
    update_CourseLocation_by_pk(
      pk_columns: { id: $locationId }
      _set: { locationOption: $value }
    ) {
      id
      locationOption
    }
  }
`;

export const UPDATE_COURSE_DEFAULT_SESSION_ADDRESS_ID = gql`
  mutation UpdateCourseDefaultSessionAddressId(
    $itemId: Int!
    $value: Int
  ) {
    update_CourseLocation_by_pk(
      pk_columns: { id: $itemId }
      _set: { defaultSessionAddressId: $value }
    ) {
      id
      defaultSessionAddressId
    }
  }
`;

export const DELETE_COURSE_LOCATION = gql`
  mutation DeleteCourseLocation($locationId: Int!) {
    delete_CourseLocation_by_pk(id: $locationId) {
      id
    }
  }
`;

export const UPDATE_COURSE_START_TIME = gql`
  mutation UpdateCourseStartTime($courseId: Int!, $value: time) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { startTime: $value }
    ) {
      id
      startTime
    }
  }
`;

export const UPDATE_COURSE_END_TIME = gql`
  mutation UpdateCourseEndTime($courseId: Int!, $value: time) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { endTime: $value }
    ) {
      id
      endTime
    }
  }
`;

export const UPDATE_COURSE_LANGUAGE = gql`
  mutation UpdateCourseLanguage($courseId: Int!, $value: String!) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { language: $value }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_WEEKDAY = gql`
  mutation UpdateCourseWeekday($courseId: Int!, $value: Weekday_enum!) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { weekDay: $value }
    ) {
      id
      weekDay
    }
  }
`;

export const UPDATE_COURSE_HEADING_DESCRIPTION_1 = gql`
  mutation UpdateCourseHeadingDescription1(
    $itemId: Int!
    $text: String!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { headingDescriptionField1: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_HEADING_DESCRIPTION_2 = gql`
  mutation UpdateCourseHeadingDescription2(
    $itemId: Int!
    $text: String!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { headingDescriptionField2: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_CONTENT_DESCRIPTION_FIELD_1 = gql`
  mutation UpdateCourseContentDescriptionField1(
    $itemId: Int!
    $text: String!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { contentDescriptionField1: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_CONTENT_DESCRIPTION_FIELD_2 = gql`
  mutation UpdateCourseContentDescriptionField2(
    $itemId: Int!
    $text: String!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { contentDescriptionField2: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_LEARNING_GOALS = gql`
  mutation UpdateCourseLearningGoals($itemId: Int!, $text: String!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { learningGoals: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_SHORT_DESCRIPTION = gql`
  mutation UpdateShortDescription($itemId: Int!, $text: String!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { tagline: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_MAX_PARTICIPANTS = gql`
  mutation UpdateCourseMaxParticipants(
    $itemId: Int!
    # Null (an emptied field) removes the limit.
    $text: Int
  ) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { maxParticipants: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_STATUS = gql`
  mutation UpdateCourseStatus($courseId: Int!, $status: CourseStatus_enum!) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { status: $status }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_ATTENDANCE_CERTIFICATE_POSSIBLE = gql`
  mutation UpdateCourseAttendanceCertificatePossible(
    $courseId: Int!
    $isPossible: Boolean!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { attendanceCertificatePossible: $isPossible }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_SHOW_AVAILABLE_PLACES = gql`
  mutation UpdateCourseShowAvailablePlaces($courseId: Int!, $showAvailablePlaces: Boolean!) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { showAvailablePlaces: $showAvailablePlaces }
    ) {
      id
      showAvailablePlaces
    }
  }
`;

export const UPDATE_COURSE_SESSION_REMINDER_LEAD_HOURS = gql`
  mutation UpdateCourseSessionReminderLeadHours($courseId: Int!, $leadHours: Int) {
    update_Course_by_pk(pk_columns: { id: $courseId }, _set: { sessionReminderLeadHours: $leadHours }) {
      id
      sessionReminderLeadHours
    }
  }
`;

export const UPDATE_COURSE_ACHIEVEMENT_CERTIFICATE_POSSIBLE = gql`
  mutation UpdateCourseAchievementCertificatePossible(
    $courseId: Int!
    $isPossible: Boolean!
  ) {
    update_Course_by_pk(
      pk_columns: { id: $courseId }
      _set: { achievementCertificatePossible: $isPossible }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_TITLE = gql`
  mutation UpdateCourseTitle($itemId: Int!, $text: String!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { title: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_CHAT_LINK = gql`
  mutation UpdateCourseChatLink($itemId: Int!, $text: String!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { chatLink: $text }
    ) {
      id
    }
  }
`;

export const UPDATE_COURSE_ECTS = gql`
  mutation UpdateCourseEcts($itemId: Int!, $text: String!) {
    update_Course_by_pk(pk_columns: { id: $itemId }, _set: { ects: $text }) {
      id
    }
  }
`;

// Degree completion thresholds. Only meaningful for a course in a DEGREES program;
// null means the requirement is not checked when a degree certificate is generated,
// so both variables must stay nullable for clearing the field to work.
export const UPDATE_COURSE_REQUIRED_ECTS = gql`
  mutation UpdateCourseRequiredEcts($itemId: Int!, $text: numeric) {
    update_Course_by_pk(pk_columns: { id: $itemId }, _set: { requiredEcts: $text }) {
      id
      requiredEcts
    }
  }
`;

export const UPDATE_COURSE_REQUIRED_EVENT_COUNT = gql`
  mutation UpdateCourseRequiredEventCount($itemId: Int!, $text: Int) {
    update_Course_by_pk(pk_columns: { id: $itemId }, _set: { requiredEventCount: $text }) {
      id
      requiredEventCount
    }
  }
`;

export const UPDATE_COURSE_PROJECT_PROPOSALS_ENABLED = gql`
  mutation UpdateCourseProjectProposalsEnabled($itemId: Int!, $value: Boolean) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { projectProposalsEnabled: $value }
    ) {
      id
      projectProposalsEnabled
    }
  }
`;

export const UPDATE_COURSE_PROJECT_SUBMISSION_DEADLINE = gql`
  mutation UpdateCourseProjectSubmissionDeadline($itemId: Int!, $value: timestamptz) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { projectSubmissionDeadline: $value }
    ) {
      id
      projectSubmissionDeadline
    }
  }
`;

export const UPDATE_COURSE_EXTERNAL_REGISTRATION_LINK = gql`
  mutation UpdateCourseExternalRegistrationLink($itemId: Int!, $text: String!) {
    update_Course_by_pk(pk_columns: { id: $itemId }, _set: { externalRegistrationLink: $text }) {
      id
    }
  }
`;

export const UPDATE_COURSE_MAX_MISSED_SESSION = gql`
  mutation UpdateCourseMaxMissedSessions($itemId: Int!, $text: Int!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { maxMissedSessions: $text }
    ) {
      id
      maxMissedSessions
    }
  }
`;

export const UPDATE_COURSE_REGISTRATION_TYPE = gql`
  mutation UpdateCourseRegistrationType($itemId: Int!, $value: CourseRegistrationType_enum!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { registrationType: $value }
    ) {
      id
      registrationType
    }
  }
`;

export const SAVE_COURSE_FORMBRICKS_ENROLLMENT_SURVEY = gql`
  mutation UpdateCourseFormbricksEnrollmentSurvey(
    $itemId: Int!
    $text: String!
  ) {
    saveCourseFormbricksEnrollmentSurvey(
      itemId: $itemId
      text: $text
    ) {
      success
      error
      messageKey
      courseId
      surveyId
      formbricksEnrollmentSurveyUrl
    }
  }
`;

export const UPDATE_COURSE_BASE_PRICE = gql`
  mutation UpdateCourseBasePrice($itemId: Int!, $text: Int!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { basePrice: $text }
    ) {
      id
      basePrice
    }
  }
`;

export const UPDATE_COURSE_CURRENCY = gql`
  mutation UpdateCourseCurrency($itemId: Int!, $value: String!) {
    update_Course_by_pk(
      pk_columns: { id: $itemId }
      _set: { currency: $value }
    ) {
      id
      currency
    }
  }
`;

/**
 * Guest registration is opt-in per event because it opens the only
 * unauthenticated write path in the application. The backend applies the same
 * check plus the program-type and registration-type restrictions.
 */
export const UPDATE_COURSE_GUEST_REGISTRATION_ENABLED = gql`
  mutation UpdateCourseGuestRegistrationEnabled($courseId: Int!, $value: Boolean!) {
    update_Course_by_pk(pk_columns: { id: $courseId }, _set: { guestRegistrationEnabled: $value }) {
      id
      guestRegistrationEnabled
    }
  }
`;

/**
 * Everyone with an active enrollment, for the participant exports on the
 * manage-course page (CSV, attendance list, name tags). Guests are REGISTERED,
 * regular participants CONFIRMED or COMPLETED.
 */
export const MANAGED_COURSE_PARTICIPANT_EXPORT = gql`
  query ManagedCourseParticipantExport($id: Int!) {
    Course_by_pk(id: $id) {
      id
      title
      # The Ticket's tiers and questions, for the Ticket columns (ADR 0015, #2336).
      Ticket {
        id
        TicketOptions {
          id
          name
        }
        TicketQuestions {
          id
          label
          sortOrder
        }
      }
      Sessions(order_by: { startDateTime: asc }, limit: 1) {
        id
        startDateTime
      }
      CourseEnrollments(
        where: { isTest: { _eq: false }, status: { _in: [REGISTERED, CONFIRMED, COMPLETED] } }
        order_by: [{ User: { lastName: asc } }, { User: { firstName: asc } }, { id: asc }]
      ) {
        id
        status
        ticketOptionId
        ticketAnswers
        # Who bought the Ticket, when it is someone else (#2337).
        buyerName
        buyerEmail
        User {
          id
          firstName
          lastName
          email
          organizationName
          Organization {
            id
            name
          }
        }
      }
      CourseInstructors(order_by: { id: asc }) {
        id
        User {
          id
          firstName
          lastName
        }
      }
    }
  }
`;

/** Course titles of programs, to keep titles unique per course/degree program (helpers/courseTitles). */
export const COURSE_TITLES_IN_PROGRAMS = gql`
  query CourseTitlesInPrograms($programIds: [Int!]!) {
    Course(where: { programId: { _in: $programIds } }) {
      id
      title
      programId
    }
  }
`;
