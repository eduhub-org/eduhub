import { useCallback } from 'react';
import { useTranslations } from 'next-intl';

import { findTitleClash } from '../../../helpers/courseTitles';
import { useLazyRoleQuery } from '../../../hooks/authedQuery';
import { useManageRole } from '../../../hooks/authentication';
import { COURSE_TITLES_IN_PROGRAMS } from '../../../queries/course';
import {
  CourseTitlesInPrograms,
  CourseTitlesInProgramsVariables,
} from '../../../queries/__generated__/CourseTitlesInPrograms';

/** The titles taken in a program, where they have to be unique (see `titlesMustBeUnique`). */
const useCourseTitles = () => {
  const t = useTranslations('manageCourses');
  const role = useManageRole();
  const [fetchCourseTitles] = useLazyRoleQuery<CourseTitlesInPrograms, CourseTitlesInProgramsVariables>(
    COURSE_TITLES_IN_PROGRAMS,
    { context: { role }, fetchPolicy: 'network-only' }
  );
  const courseTitlesIn = useCallback(
    async (programId: number) => {
      const { data, error } = await fetchCourseTitles({ variables: { programIds: [programId] } });
      if (error || !data) throw error ?? new Error('Could not load the course titles');
      return data.Course;
    },
    [fetchCourseTitles]
  );
  /** For a title field: an error message when another course in the program has the title. */
  const titleFreeCheck = useCallback(
    (courseId: number, programId: number) => async (title: string) => {
      const clash = findTitleClash(await courseTitlesIn(programId), title, courseId);
      return clash ? t('title_taken', { title: clash.title.trim() }) : null;
    },
    [courseTitlesIn, t]
  );
  return { courseTitlesIn, titleFreeCheck };
};

export default useCourseTitles;
