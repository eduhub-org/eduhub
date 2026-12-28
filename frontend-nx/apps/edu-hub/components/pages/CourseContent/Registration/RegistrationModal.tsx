import { FC, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';
import { MdClose } from 'react-icons/md';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import { Button } from '../../../common/Button';
import { FormbricksSurveyEmbed } from '../../../common/FormbricksSurveyEmbed';
import { SURVEY_COMPLETED } from '../../../../helpers/formbricks';
import { useUserId } from '../../../../hooks/user';
import { useRoleMutation } from '../../../../hooks/authedMutation';
import { applicationSurveyUrl, getRegistrationTypeConfig, RegistrationFormData, RegistrationResult } from './types';
import { CREATE_PAID_ENROLLMENT } from '../../../../queries/insertEnrollment';
import { CreatePaidEnrollment, CreatePaidEnrollmentVariables } from '../../../../queries/__generated__/CreatePaidEnrollment';

type ModalStep = 'questionnaire' | 'summary';

/**
 * Props for the RegistrationModal component
 */
interface RegistrationModalProps {
  /** Whether the modal is currently visible/open */
  visible: boolean;
  /** Callback function to close the modal */
  closeModal: () => void;
  /** Course data containing title, basePrice, and other registration details */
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
  /** The enrollment being paid for: a retry, or an invitation whose place is held */
  retryEnrollmentId?: number | null;
  /**
   * When the course is at capacity, registration must go to the waitlist: skip payment enrollment
   * creation, summary step, and payment-only validation; submit uses the same handler as normal
   * but the parent resolves to WAITLIST.
   */
  isCourseFull?: boolean;
}

/**
 * Modal component for course registration that requires user input.
 * Handles different registration types with appropriate form fields and validation.
 *
 * Features:
 * - Formbricks questionnaire for applications to free courses
 * - Dynamic form fields based on registration type configuration
 * - Motivation letter input for approval-based registrations
 * - Price summary for payment registrations without a Ticket (Tickets are bought in TicketPurchase)
 * - Terms acceptance checkbox for payment-required registrations
 * - Real-time form validation with error display
 * - Loading states with disabled form elements during submission
 * - Mobile-responsive design with full-screen modal on mobile
 * - Automatic form reset after successful submission
 * - Comprehensive error handling with user-friendly messages
 *
 * Modal titles:
 * - "Apply for Course" (approval required)
 * - "Register for Course" (direct registration)
 * - "Register and Pay for Course" (payment required)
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
  retryEnrollmentId,
  isCourseFull = false,
}) => {
  const t = useTranslations('course');
  const router = useRouter();
  const locale = router?.locale || 'de';
  const userId = useUserId();
  const [motivationLetter, setMotivationLetter] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formbricksSurveyCompleted, setFormbricksSurveyCompleted] = useState(false);
  const [enrollmentId, setEnrollmentId] = useState<number | null>(null);
  const [isCreatingEnrollment, setIsCreatingEnrollment] = useState(false);
  const creatingEnrollmentRef = useRef(false);

  const config = getRegistrationTypeConfig(registrationType);
  
  const [createPaidEnrollment] = useRoleMutation<CreatePaidEnrollment, CreatePaidEnrollmentVariables>(
    CREATE_PAID_ENROLLMENT
  );

  const surveyUrl = applicationSurveyUrl(registrationType, course);

  // Paying shows the price; a full course only takes people on its waitlist, without payment.
  const currentStep: ModalStep = config.requiresPayment && !isCourseFull ? 'summary' : 'questionnaire';

  // The checkout needs an enrollment: create it here (an existing row keeps its status), or use the
  // one being paid for - a retry, or an invitation whose place is held.
  useEffect(() => {
    if (!visible || isCourseFull || !config.requiresPayment || enrollmentId != null || !userId) {
      return;
    }
    if (retryEnrollmentId) {
      setEnrollmentId(retryEnrollmentId);
      return;
    }
    if (creatingEnrollmentRef.current) return;
    creatingEnrollmentRef.current = true;
    setIsCreatingEnrollment(true);
    createPaidEnrollment({ variables: { courseId: course.id, userId, motivationLetter: '' } })
      .then((result) => {
        const created = result.data?.createPaidEnrollment;
        if (created?.success && created.enrollmentId) {
          setEnrollmentId(created.enrollmentId);
        } else {
          setError(created?.error || t('errors.registration_failed'));
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('errors.registration_failed'));
      })
      .finally(() => {
        creatingEnrollmentRef.current = false;
        setIsCreatingEnrollment(false);
      });
  }, [
    visible,
    isCourseFull,
    config.requiresPayment,
    enrollmentId,
    userId,
    retryEnrollmentId,
    course.id,
    createPaidEnrollment,
    t,
  ]);

  // Format price helper
  const formatPrice = useCallback((priceInCents: number, currency: string): string => {
    const price = priceInCents / 100;
    const formatter = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${formatter.format(price)} ${currency}`;
  }, [locale]);

  // Calculate pricing
  const basePrice = course.basePrice || 0;
  const currency = course.currency || 'EUR';

  const handleFormbricksComplete = useCallback(async () => {
    // Guard against duplicate submissions
    if (isLoading || formbricksSurveyCompleted) {
      return;
    }

    setFormbricksSurveyCompleted(true);
    try {
      const result = await onSubmit({ motivationLetter: SURVEY_COMPLETED, acceptTerms: false });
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
    if (currentStep === 'questionnaire') {
      if (surveyUrl && !formbricksSurveyCompleted) {
        setError(t('errors.complete_survey_first'));
        return;
      }
      if (!surveyUrl && config.requiresInput && !motivationLetter.trim()) {
        setError(t('errors.motivation_letter_required'));
        return;
      }
    } else {
      if (!acceptTerms) {
        setError(t('errors.terms_required'));
        return;
      }
      if (basePrice <= 0) {
        setError(t('errors.no_items_to_charge'));
        return;
      }
    }

    setError(null);

    const result = await onSubmit({
      motivationLetter: surveyUrl
        ? SURVEY_COMPLETED
        : motivationLetter.trim(),
      acceptTerms: isCourseFull ? false : acceptTerms,
      enrollmentId: !isCourseFull && config.requiresPayment ? (enrollmentId ?? undefined) : undefined,
    });

    if (result.success) {
      // Close modal immediately after successful submission
      closeModal();
    } else {
      setError(result.error || t('errors.registration_failed'));
    }
  }, [
    config,
    motivationLetter,
    acceptTerms,
    onSubmit,
    t,
    closeModal,
    surveyUrl,
    formbricksSurveyCompleted,
    currentStep,
    basePrice,
    enrollmentId,
    isCourseFull,
  ]);

  const handleClose = useCallback(() => {
    if (!isLoading) {
      closeModal();
      // Reset form state when modal closes
      setError(null);
      setMotivationLetter('');
      setAcceptTerms(false);
      setFormbricksSurveyCompleted(false);
      setEnrollmentId(null);
      setIsCreatingEnrollment(false);
    }
  }, [isLoading, closeModal]);

  const getModalTitle = () => {
    if (config.requiresPayment) {
      return t('modal.title_with_payment');
    }
    if (config.isDirect) {
      return t('modal.title_direct');
    }
    return t('modal.title_approval');
  };

  const isSubmitDisabled = useMemo(() => {
    if (isLoading || isCreatingEnrollment) return true;
    if (currentStep === 'summary') return !acceptTerms;
    if (surveyUrl) return !formbricksSurveyCompleted;
    return config.requiresInput && !motivationLetter.trim();
  }, [
    isLoading,
    isCreatingEnrollment,
    currentStep,
    acceptTerms,
    surveyUrl,
    formbricksSurveyCompleted,
    config.requiresInput,
    motivationLetter,
  ]);

  const renderQuestionnaireStep = () => (
    <>
      {/* Formbricks Survey Embed */}
      {surveyUrl && userId && (
        <div className="flex-1 mb-4 overflow-hidden" style={{ minHeight: '700px', height: '100%' }}>
          <FormbricksSurveyEmbed
            surveyUrl={surveyUrl}
            userId={userId}
            courseId={course.id}
            onComplete={handleFormbricksComplete}
            onError={setError}
            className="h-full w-full"
          />
          {formbricksSurveyCompleted && (
            <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-md">
              <p className="text-sm text-green-700">{t('formbricks.survey_completed')}</p>
            </div>
          )}
        </div>
      )}

      {/* Traditional Motivation Letter Input */}
      {!surveyUrl && config.requiresInput && (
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
    </>
  );

  const renderSummaryStep = () => {
    if (isCreatingEnrollment) {
      return (
        <div className="flex flex-col items-center justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mb-4"></div>
          <p className="text-sm text-label-secondary">{t('modal.loading_payment')}</p>
        </div>
      );
    }

    return (
      <>
        {/* Description */}
        <div className="mb-6">
          <p className="text-sm text-label-primary leading-relaxed">
            {t('modal.summary_description', { title: course.title })}
          </p>
        </div>

        {/* Pricing Summary */}
        <div className="mb-6">
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="space-y-3">
              {/* Base Price - only show if > 0 */}
              {basePrice > 0 && (
                <div className="flex justify-between items-center py-2 border-b border-gray-100">
                  <span className="text-sm text-gray-800">{t('modal.base_price')}</span>
                  <span className="text-sm font-medium text-gray-900">
                    {formatPrice(basePrice, currency)}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-gray-200">
                <span className="text-sm font-semibold text-gray-900">{t('modal.total')}</span>
                <span className="text-base font-bold text-gray-900">
                  {formatPrice(basePrice, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Terms Checkbox */}
        <div className="mb-6">
          <label className="flex items-start space-x-3 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-1 h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded flex-shrink-0"
              disabled={isLoading}
            />
            <span className="text-sm text-label-primary leading-relaxed">
              {t.rich('modal.accept_terms', {
                terms: (chunks) => (
                  <Link
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </span>
          </label>
        </div>
      </>
    );
  };

  return (
    <Dialog
      open={visible}
      onClose={handleClose}
      maxWidth={surveyUrl ? 'lg' : 'md'}
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: { xs: 0, sm: 2 },
          minHeight: surveyUrl ? '85vh' : '480px',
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

        {currentStep === 'questionnaire' && renderQuestionnaireStep()}
        {currentStep === 'summary' && renderSummaryStep()}
      </DialogContent>

      {/* Submit button - show for summary step or non-payment flows; waitlist shows actions on questionnaire after survey or with motivation text */}
      {(currentStep === 'summary' ||
        (!config.requiresPayment && (!surveyUrl || formbricksSurveyCompleted)) ||
        (isCourseFull &&
          currentStep === 'questionnaire' &&
          config.requiresInput &&
          motivationLetter.trim().length > 0)) && (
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
              ) : config.requiresPayment && !isCourseFull ? (
                t('modal.proceed_to_payment')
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
