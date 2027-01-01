import { useCallback } from 'react';

import { useManageMutation } from '../../../hooks/authedMutation';
import { UPDATE_COURSE_PROPERTY } from '../../../queries/mutateCourse';
import { UpdateCourseByPk, UpdateCourseByPkVariables } from '../../../queries/__generated__/UpdateCourseByPk';

/** Saves changes to a course and resolves once the refetched course has them. */
const useSaveCourse = (courseId: number) => {
  const [updateCourse] = useManageMutation<UpdateCourseByPk, UpdateCourseByPkVariables>(UPDATE_COURSE_PROPERTY, {
    refetchQueries: ['AdminCourseList'],
    awaitRefetchQueries: true,
  });
  return useCallback(
    (changes: UpdateCourseByPkVariables['changes']) => updateCourse({ variables: { id: courseId, changes } }),
    [courseId, updateCourse]
  );
};

export default useSaveCourse;
