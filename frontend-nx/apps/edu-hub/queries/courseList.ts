import { gql } from '@apollo/client';

import { ADMIN_COURSE_FRAGMENT, COURSE_FRAGMENT, COURSE_TILE_FRAGMENT_ANONYMOUS } from './courseFragment';
import { PROGRAM_FRAGMENT_MINIMUM_PROPERTIES } from './programFragment';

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
 *
 * shortTitle: {} means null
 *
 * We have to carefull here:
 *
 * $courseTitle = "%%" or %something%
 *
 */

export const ADMIN_COURSE_LIST = gql`
  ${ADMIN_COURSE_FRAGMENT}
  ${PROGRAM_FRAGMENT_MINIMUM_PROPERTIES}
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
      ...AdminCourseFragment
      Program {
        ...ProgramFragmentMinimumProperties
        organizationId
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
          title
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
    CourseGroupOption {
      id
      title
      order
      sliderGroup
      programType
      contentType
    }
  }
`;
