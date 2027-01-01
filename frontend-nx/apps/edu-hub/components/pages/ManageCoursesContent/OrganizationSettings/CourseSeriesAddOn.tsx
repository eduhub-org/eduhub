import { FC, useMemo } from 'react';
import { useTranslations } from 'next-intl';

import { useRoleQuery } from '../../../../hooks/authedQuery';
import {
  COURSE_SERIES_OPTIONS,
  COURSE_SERIES_RUNS,
  CREATE_COURSE_SERIES,
  UPDATE_COURSE_SERIES,
} from '../../../../queries/courseSeries';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import { CourseSeriesOptions, CourseSeriesOptionsVariables } from '../../../../queries/__generated__/CourseSeriesOptions';
import { CourseSeriesRuns, CourseSeriesRunsVariables } from '../../../../queries/__generated__/CourseSeriesRuns';
import DropDownSelector from '../../../inputs/DropDownSelector';
import AddOn from '../AddOn';
import FieldHint from '../FieldHint';
import useSaveCourse from '../useSaveCourse';

/** The course series: past runs' projects are shown on the course page. */
const CourseSeriesAddOn: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const saveCourse = useSaveCourse(course.id);

  // A course series belongs to the organization of the course's program.
  const courseOrganizationId = course.Program?.organizationId ?? null;
  const { data: courseSeriesData } = useRoleQuery<CourseSeriesOptions, CourseSeriesOptionsVariables>(
    COURSE_SERIES_OPTIONS,
    {
      variables: { organizationId: courseOrganizationId ?? 0 },
      skip: courseOrganizationId === null,
    }
  );
  const courseSeriesOptions = useMemo(
    () => courseSeriesData?.CourseSeries.map((series) => ({ value: series.id.toString(), label: series.title })) ?? [],
    [courseSeriesData]
  );
  const { data: courseSeriesRunsData } = useRoleQuery<CourseSeriesRuns, CourseSeriesRunsVariables>(
    COURSE_SERIES_RUNS,
    {
      variables: { courseSeriesId: course.courseSeriesId ?? 0 },
      skip: course.courseSeriesId === null,
    }
  );
  const otherSeriesRuns = courseSeriesRunsData?.Course.filter((run) => run.id !== course.id) ?? [];

  if (courseOrganizationId === null) return null;

  return (
    <AddOn
      label={t('manageCourses.course_series.label')}
      description={t('manageCourses.add_ons.description.series')}
      inUse={course.courseSeriesId !== null}
      discardQuestion={t('manageCourses.add_ons.discard.series')}
      onSwitchOff={() => saveCourse({ courseSeriesId: null })}
    >
      <div>
        <DropDownSelector
          variant="material"
          label={t('manageCourses.course_series.label')}
          placeholder={t('manageCourses.course_series.placeholder')}
          value={course.courseSeriesId?.toString() ?? ''}
          options={courseSeriesOptions}
          updateValueMutation={UPDATE_COURSE_SERIES}
          createOptionMutation={CREATE_COURSE_SERIES}
          identifierVariables={{ itemId: course.id, organizationId: courseOrganizationId }}
          creatable
          nullable
          nullableLabel={t('manageCourses.course_series.none')}
          refetchQueries={['AdminCourseList', 'CourseSeriesOptions', 'CourseSeriesRuns']}
        />
        <FieldHint>{t('manageCourses.course_series.help_text')}</FieldHint>
        {course.courseSeriesId !== null && (
          <div className="mt-2 text-sm text-label-secondary">
            {otherSeriesRuns.length > 0 ? (
              <>
                <p>{t('manageCourses.course_series.other_runs')}</p>
                <ul className="list-disc pl-5">
                  {otherSeriesRuns.map((run) => (
                    <li key={run.id}>
                      {run.title} ({run.Program?.shortTitle || run.Program?.title})
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{t('manageCourses.course_series.no_other_runs')}</p>
            )}
          </div>
        )}
      </div>
    </AddOn>
  );
};

export default CourseSeriesAddOn;
