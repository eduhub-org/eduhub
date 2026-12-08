import { gql } from '@apollo/client';

/**
 * The courses with a course chat that the signed-in user takes part in
 * (confirmed, completed, or registered directly for an event) or teaches;
 * the same people the course page shows the chat to: the list on /chats and the unread
 * count in the header.
 */
export const MY_COURSE_CHATS = gql`
  query MyCourseChats($userId: uuid!) {
    CourseEnrollment(
      where: {
        userId: { _eq: $userId }
        status: { _in: [CONFIRMED, COMPLETED, REGISTERED] }
        Course: { matrixRoomId: { _is_null: false } }
      }
    ) {
      id
      Course {
        ...MyCourseChat
      }
    }
    CourseInstructor(where: { userId: { _eq: $userId }, Course: { matrixRoomId: { _is_null: false } } }) {
      id
      Course {
        ...MyCourseChat
      }
    }
  }

  fragment MyCourseChat on Course {
    id
    title
    matrixRoomId
    Program {
      id
      title
      lectureEnd
    }
  }
`;
