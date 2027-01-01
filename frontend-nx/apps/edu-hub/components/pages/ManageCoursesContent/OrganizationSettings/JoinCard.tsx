import { FC, useMemo, useState } from 'react';
import { MdEdit } from 'react-icons/md';
import { useTranslations } from 'next-intl';

import { manageCoursePath } from '../../../../helpers/coursePath';
import useErrorHandler from '../../../../hooks/useErrorHandler';
import {
  SAVE_COURSE_FORMBRICKS_ENROLLMENT_SURVEY,
  UPDATE_COURSE_APPLICATION_END,
  UPDATE_COURSE_EXTERNAL_REGISTRATION_LINK,
} from '../../../../queries/course';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import { ProgramType } from '../../../../types/enums';
import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import Card from '../../../common/Card';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import { InfoDialog } from '../../../common/dialogs/InfoDialog';
import CheckboxSelector from '../../../inputs/CheckboxSelector';
import DatePicker from '../../../inputs/DatePicker';
import InputField from '../../../inputs/InputField';
import { submissionDeadlineToCalendarDate } from '../../CourseContent/Projects/projectEffectiveSubmissionDeadline';
import FieldHint from '../FieldHint';
import RegistrationButtonLabelDialog from '../RegistrationButtonLabelDialog';
import RegistrationTypeSwitches from '../RegistrationTypeSwitches';
import useSaveCourse from '../useSaveCourse';

/** How people join: the Registration Type with the fields it needs, the deadline and what the page says. */
const JoinCard: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const { error, handleError, resetError } = useErrorHandler();
  const saveCourse = useSaveCourse(course.id);
  const [buttonLabelDialogOpen, setButtonLabelDialogOpen] = useState(false);
  const [isFormbricksHelpDialogOpen, setIsFormbricksHelpDialogOpen] = useState(false);

  const isDegreeCourse = course.Program?.type === ProgramType.DEGREES;
  const isRegularCourse = course.Program?.type === ProgramType.COURSES;
  const isExternalRegistration = course.registrationType === CourseRegistrationType_enum.EXTERNAL_REGISTRATION;
  // Only applications to free courses are made with a Formbricks questionnaire (applicationSurveyUrl).
  const usesApplicationSurvey = course.registrationType === CourseRegistrationType_enum.APPROVAL_WITH_INPUT;
  const customButtonLabel = course.registrationButtonLabelDe || course.registrationButtonLabelEn;
  const deadline = useMemo(() => submissionDeadlineToCalendarDate(course.applicationEnd), [course.applicationEnd]);

  const handleShowAvailablePlaces = async (showAvailablePlaces: boolean) => {
    try {
      await saveCourse({ showAvailablePlaces });
    } catch (err) {
      console.error('Error saving the display of available places:', err);
      handleError(t('manageCourses.save_failed'));
    }
  };

  return (
    <Card title={t('manageCourses.how_people_join')} className="space-y-4">
      <RegistrationTypeSwitches
        courseId={course.id}
        registrationType={course.registrationType}
        hasTicketTab={!isDegreeCourse}
        ticketTabPath={`${manageCoursePath(course.id, course.Program?.type)}#ticket`}
      />

      {isExternalRegistration && (
        <div>
          <InputField
            variant="material"
            type="link"
            label={t('manageCourses.external_registration_link.label')}
            placeholder={t('manageCourses.external_registration_link.label')}
            itemId={course.id}
            value={course.externalRegistrationLink || ''}
            updateValueMutation={UPDATE_COURSE_EXTERNAL_REGISTRATION_LINK}
            refetchQueries={['AdminCourseList']}
          />
          <FieldHint>{t('manageCourses.external_registration_link.help_text')}</FieldHint>
        </div>
      )}

      {/* Questionnaire of an application to a free course */}
      {usesApplicationSurvey && (
        <div>
          <p className="text-sm font-medium text-label-primary">{t('manageCourse.formbricks.title')}</p>
          <FieldHint>{t('manageCourse.formbricks.help_text')}</FieldHint>
          <InputField
            variant="material"
            type="link"
            placeholder={
              course.Program?.defaultFormbricksEnrollmentSurveyUrl || t('manageCourse.formbricks.survey_url_helper')
            }
            itemId={course.id}
            value={course.formbricksEnrollmentSurveyUrl || ''}
            updateValueMutation={SAVE_COURSE_FORMBRICKS_ENROLLMENT_SURVEY}
            refetchQueries={['AdminCourseList']}
          />
          <button
            type="button"
            onClick={() => setIsFormbricksHelpDialogOpen(true)}
            className="text-xs text-blue-600 hover:text-blue-800 mt-1 underline"
          >
            {t('manageCourse.formbricks.learn_more')}
          </button>
        </div>
      )}

      <DatePicker
        variant="material"
        label={t('manageCourses.registration_deadline')}
        itemId={course.id}
        value={deadline}
        updateValueMutation={UPDATE_COURSE_APPLICATION_END}
        identifierVariables={{ itemId: course.id }}
        dateFieldName="value"
        refetchQueries={['AdminCourseList']}
      />

      {/* What the public course page states about numbers */}
      <div>
        <CheckboxSelector
          variant="switch"
          labelPlacement="end"
          label={t('manageCourses.participants.show_available_places')}
          checked={Boolean(course.showAvailablePlaces)}
          onValueUpdated={handleShowAvailablePlaces}
        />
        <FieldHint className="!-mt-1 ml-11">{t('manageCourses.participants.show_available_places_hint')}</FieldHint>
      </div>

      {/* Custom label for the register/apply button on the course page */}
      {isRegularCourse && (
        <button
          type="button"
          onClick={() => setButtonLabelDialogOpen(true)}
          className="flex items-center gap-1 text-left text-xs text-label-secondary hover:text-label-primary"
        >
          <MdEdit className="shrink-0" />
          {customButtonLabel
            ? t('manageCourses.registration_button_label.button_custom', { label: customButtonLabel })
            : t('manageCourses.registration_button_label.button')}
        </button>
      )}

      <InfoDialog
        open={isFormbricksHelpDialogOpen}
        onClose={() => setIsFormbricksHelpDialogOpen(false)}
        title={t('manageCourse.formbricks.setup_dialog_title')}
        content={t('manageCourse.formbricks.setup_dialog_content')}
      />
      {isRegularCourse && (
        <RegistrationButtonLabelDialog
          open={buttonLabelDialogOpen}
          onClose={() => setButtonLabelDialogOpen(false)}
          course={course}
        />
      )}
      {error && <ErrorMessageDialog errorMessage={error} open={!!error} onClose={resetError} />}
    </Card>
  );
};

export default JoinCard;
