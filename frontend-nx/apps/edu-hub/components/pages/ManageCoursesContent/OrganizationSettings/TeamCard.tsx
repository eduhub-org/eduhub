import { FC, Fragment, useCallback, useState } from 'react';
import { MdAddCircle } from 'react-icons/md';
import { useTranslations } from 'next-intl';

import { isLastInstructorOfPublishedCourse } from '../../../../helpers/courseInstructorRequirement';
import { useManageMutation } from '../../../../hooks/authedMutation';
import { useLazyRoleQuery } from '../../../../hooks/authedQuery';
import { useCurrentRole } from '../../../../hooks/authentication';
import { useManagementRoleContext } from '../../../../hooks/managementRole';
import useErrorHandler from '../../../../hooks/useErrorHandler';
import { DELETE_COURSE_INSRTRUCTOR, INSERT_A_COURSEINSTRUCTOR } from '../../../../queries/mutateCourseInstructor';
import { USER_SELECTION_WITH_FILTER, buildUserSelectionFilter } from '../../../../queries/user';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import {
  DeleteCourseInstructor,
  DeleteCourseInstructorVariables,
} from '../../../../queries/__generated__/DeleteCourseInstructor';
import {
  InsertCourseInstructor,
  InsertCourseInstructorVariables,
} from '../../../../queries/__generated__/InsertCourseInstructor';
import {
  UserSelectionWithFilter,
  UserSelectionWithFilterVariables,
  UserSelectionWithFilter_User,
} from '../../../../queries/__generated__/UserSelectionWithFilter';
import { ProgramType } from '../../../../types/enums';
import { order_by } from '../../../../__generated__/globalTypes';
import Card from '../../../common/Card';
import { CreateUserDialog } from '../../../common/dialogs/CreateUserDialog';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import { SelectUserDialog } from '../../../common/dialogs/SelectUserDialog';
import InstructorCertificatesButton from '../InstructorCertificatesButton';
import InstructorPaymentSection from '../InstructorPaymentSection';

/** The instructors of a course or the organizers of an event, with their fee and certificates. */
const TeamCard: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const { error, handleError, resetError } = useErrorHandler();
  const managementRole = useManagementRoleContext();
  const currentRole = useCurrentRole();
  const queryRole = managementRole ?? currentRole;
  const isEventCourse = course.Program?.type === ProgramType.EVENTS;

  // Helper function
  const makeFullName = (firstName: string, lastName: string): string => {
    return `${firstName} ${lastName}`;
  };

  // Entity render functions for EntityListManager
  const renderInstructor = useCallback(
    (instructor: any, onDelete: (id: string) => void) => (
      <div className="flex items-center justify-between bg-bg-secondary p-2 rounded">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <div className="font-medium text-label-primary">
            {makeFullName(instructor.User.firstName, instructor.User.lastName ?? '')}
            {instructor.User.email && (
              <span className="text-sm text-label-secondary ml-1">({instructor.User.email})</span>
            )}
          </div>
        </div>
        <button onClick={() => onDelete(String(instructor.User.id))} className="text-error hover:text-error p-1">
          ×
        </button>
      </div>
    ),
    []
  );

  // Instructor management state
  const [instructorDialogOpen, setInstructorDialogOpen] = useState(false);
  const [createUserDialogOpen, setCreateUserDialogOpen] = useState(false);
  const [searchValueForNewUser, setSearchValueForNewUser] = useState('');

  // Instructor management mutations
  const [insertCourseInstructor] = useManageMutation<InsertCourseInstructor, InsertCourseInstructorVariables>(
    INSERT_A_COURSEINSTRUCTOR,
    {
      refetchQueries: ['AdminCourseList'],
    }
  );

  const [deleteInstructorAPI] = useManageMutation<DeleteCourseInstructor, DeleteCourseInstructorVariables>(
    DELETE_COURSE_INSRTRUCTOR,
    {
      refetchQueries: ['AdminCourseList'],
    }
  );

  const [fetchUserByEmail] = useLazyRoleQuery<UserSelectionWithFilter, UserSelectionWithFilterVariables>(
    USER_SELECTION_WITH_FILTER
  );

  // Instructor management functions
  const openInstructorDialog = useCallback(() => {
    setInstructorDialogOpen(true);
  }, []);

  const closeInstructorDialog = useCallback(() => {
    setInstructorDialogOpen(false);
  }, []);

  const deleteInstructorFromCourse = useCallback(
    async (userId: string) => {
      // A published course or event keeps at least one instructor/organizer (the database
      // refuses removing the last one too).
      const lastInstructorMessage = t(
        isEventCourse ? 'manageCourses.instructors.last_required_event' : 'manageCourses.instructors.last_required'
      );
      if (isLastInstructorOfPublishedCourse(course, course.Program?.type as ProgramType | undefined)) {
        handleError(lastInstructorMessage);
        return;
      }

      try {
        const response = await deleteInstructorAPI({
          variables: {
            courseId: course.id,
            userId,
          },
        });

        const message = response.errors?.[0]?.message;
        if (message) {
          handleError(message.includes('published_course_requires_instructor') ? lastInstructorMessage : message);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        handleError(message.includes('published_course_requires_instructor') ? lastInstructorMessage : t('common.error'));
      }
    },
    [deleteInstructorAPI, course, handleError, isEventCourse, t]
  );

  const addInstructorHandler = useCallback(
    async (confirmed: boolean, user: UserSelectionWithFilter_User | null) => {
      if (!confirmed || user == null) {
        closeInstructorDialog();
        return;
      }

      // Check if user is already an instructor for this course
      if (course.CourseInstructors.some((instructor) => instructor.User.id === user.id)) {
        closeInstructorDialog();
        return;
      }

      const response = await insertCourseInstructor({
        variables: {
          courseId: course.id,
          userId: user.id,
        },
      });

      if (response.errors) {
        handleError(response.errors?.[0]?.message || t('operation_failed'));
        closeInstructorDialog();
        return;
      }

      closeInstructorDialog();
    },
    [course, insertCourseInstructor, closeInstructorDialog, handleError, t]
  );

  const handleAddNewUser = useCallback(
    (searchValue: string) => {
      setSearchValueForNewUser(searchValue);
      setInstructorDialogOpen(false);
      setCreateUserDialogOpen(true);
    },
    []
  );

  const parseSearchValue = useCallback((searchValue: string) => {
    const trimmed = searchValue.trim();
    const parts = trimmed.split(' ');
    if (parts.length >= 2) {
      return {
        firstName: parts[0],
        lastName: parts.slice(1).join(' '),
        email: '',
      };
    } else if (trimmed.includes('@')) {
      return {
        firstName: '',
        lastName: '',
        email: trimmed,
      };
    } else {
      return {
        firstName: trimmed,
        lastName: '',
        email: '',
      };
    }
  }, []);

  const handleUserCreated = useCallback(
    async (userId: string, _firstName: string, _lastName: string, email: string) => {
      setCreateUserDialogOpen(false);

      // Fetch the newly created user to get the full UserSelectionWithFilter_User structure
      try {
        const { data } = await fetchUserByEmail({
          variables: {
            limit: 100,
            filter: buildUserSelectionFilter(
              {
                _or: [{ id: { _eq: userId } }, { email: { _ilike: `%${email}%` } }],
              },
              queryRole
            ),
            order_by: [{ lastName: order_by.asc }, { firstName: order_by.asc }],
          },
        });

        const newUser = data?.User?.find((u) => u.id === userId);
        if (newUser) {
          // Auto-select the new user as instructor
          await addInstructorHandler(true, newUser);
        }
      } catch (error) {
        console.error('Error fetching new user:', error);
        handleError(t('operation_failed'));
      } finally {
        setSearchValueForNewUser('');
      }
    },
    [fetchUserByEmail, addInstructorHandler, handleError, queryRole, t]
  );

  const parsedSearchValues = parseSearchValue(searchValueForNewUser);

  return (
    <Card
      title={t(isEventCourse ? 'manageCourses.instructors.label_event' : 'manageCourses.instructors.label')}
      description={t(
        isEventCourse ? 'manageCourses.instructors.help_text_event' : 'manageCourses.instructors.help_text'
      )}
    >
      <div className="space-y-2">
        {course.CourseInstructors.map((courseInstructor) => (
          <Fragment key={courseInstructor.User.id}>
            {renderInstructor(courseInstructor, deleteInstructorFromCourse)}
          </Fragment>
        ))}
        <button
          onClick={openInstructorDialog}
          className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 p-2 w-full rounded hover:bg-blue-50 transition-colors"
        >
          <MdAddCircle className="w-5 h-5" />
          <span>{t(isEventCourse ? 'manageCourses.instructors.add_event' : 'manageCourses.instructors.add')}</span>
        </button>
      </div>
      <InstructorPaymentSection course={course} isEventCourse={isEventCourse} onError={handleError} />
      <InstructorCertificatesButton courseId={course.id} />

      {/* Instructor Management Dialog */}
      {instructorDialogOpen && (
        <SelectUserDialog
          onClose={addInstructorHandler}
          open={instructorDialogOpen}
          title={t(isEventCourse ? 'manageCourses.instructors.add_event' : 'manageCourses.instructors.add')}
          onAddNewUser={handleAddNewUser}
          showAddNewUserOption={true}
        />
      )}

      {/* Create User Dialog */}
      <CreateUserDialog
        open={createUserDialogOpen}
        onClose={() => {
          setCreateUserDialogOpen(false);
          setSearchValueForNewUser('');
        }}
        onSuccess={() => {
          // Refetch handled in handleUserCreated
        }}
        onUserCreated={handleUserCreated}
        initialFirstName={parsedSearchValues.firstName}
        initialLastName={parsedSearchValues.lastName}
        initialEmail={parsedSearchValues.email}
      />

      {/* Error Message Dialog */}
      {error && <ErrorMessageDialog errorMessage={error} open={!!error} onClose={resetError} />}
    </Card>
  );
};

export default TeamCard;
