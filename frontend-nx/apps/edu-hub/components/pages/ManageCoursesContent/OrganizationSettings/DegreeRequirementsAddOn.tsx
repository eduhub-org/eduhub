import { FC } from 'react';
import { useTranslations } from 'next-intl';

import { UPDATE_COURSE_REQUIRED_ECTS, UPDATE_COURSE_REQUIRED_EVENT_COUNT } from '../../../../queries/course';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import InputField from '../../../inputs/InputField';
import AddOn from '../AddOn';
import { LearningGoalsField } from '../CertificatesSection';
import FieldHint from '../FieldHint';
import useSaveCourse from '../useSaveCourse';

/**
 * What a degree certificate takes and says. An empty field means that requirement is not checked
 * when the degree certificate is generated.
 */
const DegreeRequirementsAddOn: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const saveCourse = useSaveCourse(course.id);

  return (
    <AddOn
      label={t('manageCourses.degree_requirements.label')}
      description={t('manageCourses.degree_requirements.help_text')}
      inUse={course.requiredEcts != null || course.requiredEventCount != null || Boolean(course.learningGoals?.trim())}
      discardQuestion={t('manageCourses.add_ons.discard.degree_requirements')}
      onSwitchOff={() => saveCourse({ requiredEcts: null, requiredEventCount: null, learningGoals: null })}
    >
      <div>
        <InputField
          variant="material"
          type="decimal"
          label={t('manageCourses.degree_requirements.required_ects.label')}
          placeholder={t('manageCourses.degree_requirements.required_ects.placeholder')}
          itemId={course.id}
          value={course.requiredEcts != null ? String(course.requiredEcts) : ''}
          updateValueMutation={UPDATE_COURSE_REQUIRED_ECTS}
          refetchQueries={['AdminCourseList']}
          min={0}
        />
        <FieldHint>{t('manageCourses.degree_requirements.required_ects.help_text')}</FieldHint>
      </div>
      <div>
        <InputField
          variant="material"
          type="number"
          label={t('manageCourses.degree_requirements.required_event_count.label')}
          placeholder={t('manageCourses.degree_requirements.required_event_count.placeholder')}
          itemId={course.id}
          value={course.requiredEventCount != null ? String(course.requiredEventCount) : ''}
          updateValueMutation={UPDATE_COURSE_REQUIRED_EVENT_COUNT}
          refetchQueries={['AdminCourseList']}
          min={0}
        />
        <FieldHint>{t('manageCourses.degree_requirements.required_event_count.help_text')}</FieldHint>
      </div>
      <LearningGoalsField course={course} />
    </AddOn>
  );
};

export default DegreeRequirementsAddOn;
