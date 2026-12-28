import { FC, useState, useCallback } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';
import { MdClose } from 'react-icons/md';
import { useTranslations } from 'next-intl';
import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import { Button } from '../../../common/Button';
import { FormbricksSurveyEmbed } from '../../../common/FormbricksSurveyEmbed';
import { useUserId } from '../../../../hooks/user';
import { getRegistrationTypeConfig, RegistrationFormData, RegistrationResult } from './types';

/**
 * Props for the RegistrationModal component
 */
interface RegistrationModalProps {
  /** Whether the modal is currently visible/open */
  visible: boolean;
  /** Callback function to close the modal */
  closeModal: () => void;
  /** Course data containing the registration details */
  course: Course_Course_by_pk;
  /** The type of registration process for this course */
  registrationType: CourseRegistrationType_enum;
  /**
   * Async function to handle form submission. Returns a result object
   * indicating success/failure and any error messages.
   */
  onSubmit: (formData: RegistrationFormData) => Promise<RegistrationResult>;
  /** Whether a registration request is currently in progress */
  isLoading: boolean;
}

/**
 * Modal component for course registration that requires user input.
 * Handles different registration types with appropriate form fields and validation.
 *
 * Features:
 * - Dynamic form fields based on registration type configuration
 * - Motivation letter input for approval-based registrations
 * - Real-time form validation with error display
 * - Loading states with disabled form elements during submission
 * - Mobile-responsive design with full-screen modal on mobile
 * - Automatic form reset after successful submission
 * - Comprehensive error handling with user-friendly messages
 *
 * Modal titles:
 * - "Apply for Course" (approval required)
 * - "Register for Course" (direct registration)
 *
 * A paid course is joined by buying its Ticket (TicketPurchase); only its waitlist is joined here.
 *
 * @param props - The component props
 * @returns JSX element representing the registration modal
 */
export const RegistrationModal: FC<RegistrationModalProps> = ({
  visible,
  closeModal,
  course,
  registrationType,
  onSubmit,
  isLoading,
}) => {
  const t = useTranslations('course');
  const userId = useUserId();
  const [motivationLetter, setMotivationLetter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formbricksSurveyCompleted, setFormbricksSurveyCompleted] = useState(false);

  const config = getRegistrationTypeConfig(registrationType);

  // Get effective Formbricks survey URL (course-level overrides program default)
  const effectiveSurveyUrl = course.formbricksEnrollmentSurveyUrl || course.Program?.defaultFormbricksEnrollmentSurveyUrl || null;
  const hasFormbricksSurvey = !!effectiveSurveyUrl;
  const useFormbricks = hasFormbricksSurvey && config.requiresInput;

  const handleFormbricksComplete = useCallback(async () => {
    // Guard against duplicate submissions
    if (isLoading || formbricksSurveyCompleted) {
      return;
    }

    setFormbricksSurveyCompleted(true);

    try {
      const result = await onSubmit({ motivationLetter: '[Formbricks Survey Completed]' });
      if (result.success) {
        closeModal();
      } else {
        setError(result.error || t('errors.registration_failed'));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('errors.registration_failed'));
    }
  }, [onSubmit, closeModal, t, isLoading, formbricksSurveyCompleted]);

  const handleSubmit = useCallback(async () => {
    // If using Formbricks and survey not completed, don't allow submit
    if (useFormbricks && !formbricksSurveyCompleted) {
      setError(t('errors.complete_survey_first'));
      return;
    }

    if (!useFormbricks && config.requiresInput && !motivationLetter.trim()) {
      setError(t('errors.motivation_letter_required'));
      return;
    }

    setError(null);

    const result = await onSubmit({
      motivationLetter: useFormbricks ? '[Formbricks Survey Completed]' : motivationLetter.trim(),
    });

    if (result.success) {
      // Close modal immediately after successful submission
      closeModal();
    } else {
      setError(result.error || t('errors.registration_failed'));
    }
  }, [config, motivationLetter, onSubmit, t, closeModal, useFormbricks, formbricksSurveyCompleted]);

  const handleClose = useCallback(() => {
    if (!isLoading) {
      closeModal();
      // Reset form state when modal closes
      setError(null);
      setMotivationLetter('');
      setFormbricksSurveyCompleted(false);
    }
  }, [isLoading, closeModal]);

  const getModalTitle = () => {
    if (config.isDirect) {
      return t('modal.title_direct');
    }
    return t('modal.title_approval');
  };

  const isSubmitDisabled =
    isLoading ||
    (useFormbricks ? !formbricksSurveyCompleted : config.requiresInput && !motivationLetter.trim());

  return (
    <Dialog
      open={visible}
      onClose={handleClose}
      maxWidth={useFormbricks ? 'lg' : 'md'}
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: { xs: 0, sm: 2 },
          minHeight: useFormbricks ? '85vh' : '480px',
          maxHeight: '95vh',
          margin: { xs: 0, sm: 2 },
          '@media (max-width: 600px)': {
            margin: 0,
            maxHeight: '100vh',
            borderRadius: 0,
            width: '100%',
            maxWidth: '100%',
          },
        },
      }}
    >
      <DialogTitle sx={{ padding: { xs: '16px', sm: '24px' } }} className="light">
        <div className="flex justify-between items-center">
          <span className="text-lg sm:text-xl font-semibold pr-4 text-label-primary">{getModalTitle()}</span>
          <button
            onClick={handleClose}
            className="p-2 rounded-full hover:bg-gray-200 transition-colors flex-shrink-0 text-label-primary"
            aria-label={t('modal.close')}
            disabled={isLoading}
          >
            <MdClose className="text-xl" />
          </button>
        </div>
      </DialogTitle>

      <DialogContent sx={{ padding: { xs: '0 16px', sm: '0 24px' }, flex: 1, display: 'flex', flexDirection: 'column' }} className="light">
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}

        {/* Formbricks Survey Embed */}
        {useFormbricks && userId && effectiveSurveyUrl && (
          <div className="flex-1 mb-4 overflow-hidden" style={{ minHeight: '700px', height: '100%' }}>
            <FormbricksSurveyEmbed
              surveyUrl={effectiveSurveyUrl}
              userId={userId}
              courseId={course.id}
              onComplete={handleFormbricksComplete}
              onError={setError}
              className="h-full w-full"
              title={config.requiresApproval ? t('formbricks.survey_title') : t('formbricks.survey_title_registration')}
            />
            {formbricksSurveyCompleted && (
              <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-md">
                <p className="text-sm text-green-700">{t('formbricks.survey_completed')}</p>
              </div>
            )}
          </div>
        )}

        {/* Traditional Motivation Letter Input */}
        {!useFormbricks && config.requiresInput && (
          <div className="mb-6">
            <label className="block text-sm font-medium text-label-primary mb-2">{t('modal.motivation_letter_label')}</label>
            <textarea
              value={motivationLetter}
              onChange={(e) => setMotivationLetter(e.target.value)}
              className="w-full p-3 border border-border-primary rounded-md focus:ring-2 focus:ring-brand focus:border-transparent text-sm sm:text-base text-label-primary bg-fill-primary"
              rows={7}
              placeholder={t('modal.motivation_letter_placeholder')}
              disabled={isLoading}
            />
          </div>
        )}
      </DialogContent>

      {/* With a survey, only once it is completed */}
      {(!useFormbricks || formbricksSurveyCompleted) && (
        <DialogActions sx={{ padding: { xs: '16px', sm: '24px' }, paddingTop: 0 }} className="light">
          <div className="flex flex-col sm:flex-row justify-end space-y-3 sm:space-y-0 sm:space-x-3 w-full">
            <Button onClick={handleClose} disabled={isLoading} className="px-6 py-3 w-full sm:w-auto order-2 sm:order-1">
              {t('modal.cancel')}
            </Button>
            <Button
              onClick={handleSubmit}
              filled
              disabled={isSubmitDisabled}
              className="px-6 py-3 min-w-[140px] font-medium w-full sm:w-auto order-1 sm:order-2"
            >
              {isLoading ? (
                <div className="flex items-center justify-center space-x-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-label-primary"></div>
                  <span>{t('modal.submitting')}</span>
                </div>
              ) : config.requiresApproval ? (
                t('modal.submit_approval')
              ) : (
                t('modal.submit_direct')
              )}
            </Button>
          </div>
        </DialogActions>
      )}
    </Dialog>
  );
};
