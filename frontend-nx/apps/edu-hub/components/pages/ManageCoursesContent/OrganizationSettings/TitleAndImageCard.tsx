import { FC } from 'react';
import { useTranslations } from 'next-intl';

import { translateErrorMessage } from '../../../../helpers/errorHandling';
import { titlesMustBeUnique } from '../../../../helpers/courseTitles';
import useErrorHandler from '../../../../hooks/useErrorHandler';
import { SAVE_COURSE_IMAGE } from '../../../../queries/actions';
import { UPDATE_COURSE_TITLE } from '../../../../queries/course';
import { UPDATE_COURSE_COVER_IMAGE_CREDITS, UPDATE_COURSE_PROPERTY } from '../../../../queries/mutateCourse';
import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import Card from '../../../common/Card';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import FileUploadField from '../../../inputs/FileUploadField';
import InputField from '../../../inputs/InputField';
import FieldHint from '../FieldHint';
import useCourseTitles from '../useCourseTitles';

/** What people see first: the title, the cover image and who made it. */
const TitleAndImageCard: FC<{ course: AdminCourseList_Course }> = ({ course }) => {
  const t = useTranslations();
  const { error, handleError, resetError } = useErrorHandler();
  const { titleFreeCheck } = useCourseTitles();

  return (
    <Card title={t('manageCourses.title_and_image')}>
      <InputField
        variant="material"
        type="input"
        label={t('manageCourses.table_header.title')}
        itemId={course.id}
        value={course.title || ''}
        updateValueMutation={UPDATE_COURSE_TITLE}
        validateBeforeSave={
          titlesMustBeUnique(course.Program?.type) ? titleFreeCheck(course.id, course.programId) : undefined
        }
        refetchQueries={['AdminCourseList']}
      />
      <div className="mt-3 mb-2">
        <p className="text-sm font-medium text-label-primary">{t('manageCourses.cover_image.label')}</p>
        <FieldHint>{t('manageCourses.cover_image.help_text')}</FieldHint>
      </div>
        <FileUploadField
          variant="material"
          currentFileUrl={course?.coverImage}
          mutationPreset="role"
          uploadMutation={SAVE_COURSE_IMAGE}
          updateMutation={UPDATE_COURSE_PROPERTY}
          identifierVariables={{ id: course.id }}
          uploadIdentifierVariables={{ courseId: course.id }}
          updateFieldName="coverImage"
          useChangesObject={true}
          acceptedFileTypes="image/*"
          maxFileSize={5 * 1024 * 1024}
          uploadText={t('manageCourses.cover_image.upload_text')}
          altText={t('manageCourses.cover_image.alt')}
          infoTooltip={t('manageCourses.cover_image.format_tooltip')}
          imageWidth={160}
          imageHeight={96}
          showFileName={true}
          refetchQueries={['AdminCourseList']}
          onUploadError={(error) => {
            // Normalize error key: lowercase and add file_upload namespace prefix
            const normalizedKey = error.toLowerCase().replaceAll('.', '_');
            const fileUploadKey = `file_upload.${normalizedKey}`;
            // Try file_upload namespace first, fall back to generic translation
            const translated = t(fileUploadKey) === fileUploadKey ? translateErrorMessage(error, t) : t(fileUploadKey);
            handleError(translated);
          }}
        />
        <InputField
          variant="material"
          type="input"
          label={t('manageCourses.cover_image.credits_label')}
          helpText={t('manageCourses.cover_image.credits_help')}
          itemId={course.id}
          value={course.coverImageCredits ?? ''}
          updateValueMutation={UPDATE_COURSE_COVER_IMAGE_CREDITS}
          transformMutationText={(text) => text.trim() || null}
          refetchQueries={['AdminCourseList']}
          maxLength={120}
        />
      {error && <ErrorMessageDialog errorMessage={error} open={!!error} onClose={resetError} />}
    </Card>
  );
};

export default TitleAndImageCard;
