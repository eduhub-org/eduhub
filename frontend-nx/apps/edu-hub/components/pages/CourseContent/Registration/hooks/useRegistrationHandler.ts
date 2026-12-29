import { useCallback, useState } from 'react';
import { signIn } from 'next-auth/react';

import { CourseRegistrationType_enum, CourseEnrollmentStatus_enum } from '../../../../../__generated__/globalTypes';
import { Course_Course_by_pk } from '../../../../../queries/__generated__/Course';
import { useAuthedMutation } from '../../../../../hooks/authedMutation';
import { useUserId } from '../../../../../hooks/user';
import { REGISTER_OWN_ENROLLMENT } from '../../../../../queries/insertEnrollment';
import {
  RegisterOwnEnrollment,
  RegisterOwnEnrollmentVariables,
} from '../../../../../queries/__generated__/RegisterOwnEnrollment';
import { trackEvent } from '../../../../../lib/plausible';
import { getRegistrationTypeConfig, RegistrationFormData, RegistrationResult } from '../types';

/**
 * Props for the useRegistrationHandler hook
 */
interface UseRegistrationHandlerProps {
  /** Course data containing registration configuration and details */
  course: Course_Course_by_pk;
  /** Whether active participants reached the course capacity */
  isCourseFull: boolean;
  /** Optional callback after successful enrollment creation; `waitlist` when the course was full */
  onSuccess?: (info?: { waitlist: boolean }) => void;
}

/**
 * Custom hook that encapsulates all registration logic and state management.
 * Handles different registration types, modal state, form submissions, and integrates
 * with GraphQL mutations for course enrollment.
 * 
 * Features:
 * - Automatic registration type detection and configuration
 * - Modal state management for input forms
 * - Loading state management during async operations
 * - Authentication handling (login redirect for unauthenticated users)
 * - External registration link handling
 * - Direct registration without approval
 * - Approval-based registration with motivation letters
 * - Comprehensive error handling with detailed error messages
 * - Success callbacks for UI updates
 * 
 * Registration flow handling:
 * 1. External: Opens external registration link in new tab
 * 2. Direct without input: Immediately creates confirmed enrollment
 * 3. Direct with input: Opens modal, then creates confirmed enrollment
 * 4. Approval with input: Opens modal, then creates applied enrollment
 * 5. Payment: only by buying the Ticket (TicketPurchase), which does not use this hook. The waitlist
 *    of a full paid course is joined here.
 * 
 * @param props - The hook configuration
 * @returns Object containing registration handlers, state, and configuration
 */
export const useRegistrationHandler = ({
  course,
  isCourseFull,
  onSuccess,
}: UseRegistrationHandlerProps) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const userId = useUserId();

  const [updateEnrollmentMutation] = useAuthedMutation<RegisterOwnEnrollment, RegisterOwnEnrollmentVariables>(
    REGISTER_OWN_ENROLLMENT
  );

  const registrationType = course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT;
  const config = getRegistrationTypeConfig(registrationType);

  const handleLogin = useCallback(() => {
    return signIn('keycloak');
  }, []);

  const handleExternalRegistration = useCallback(() => {
    if (course.externalRegistrationLink) {
      window.open(course.externalRegistrationLink, '_blank');
    }
  }, [course.externalRegistrationLink]);

  const handleDirectRegistration = useCallback(
    async (formData?: RegistrationFormData): Promise<RegistrationResult> => {
      if (!userId) {
        return { success: false, error: 'User not authenticated' };
      }

      setIsLoading(true);
      try {
        // Determine the correct status based on registration type
        let status: CourseEnrollmentStatus_enum;
        if (isCourseFull) {
          status = CourseEnrollmentStatus_enum.WAITLIST;
        } else if (config.isDirect) {
          status = CourseEnrollmentStatus_enum.CONFIRMED;
        } else {
          status = CourseEnrollmentStatus_enum.APPLIED;
        }

        const result = await updateEnrollmentMutation({
          variables: {
            courseId: course.id,
            userId,
            motivationLetter: formData?.motivationLetter || '',
            status,
          },
        });

        if (result.data?.insert_CourseEnrollment?.affected_rows && result.data.insert_CourseEnrollment.affected_rows > 0) {
          trackEvent('Registration: Completed', {
            courseId: course.id,
            status: status.toLowerCase(),
          });
          onSuccess?.({ waitlist: status === CourseEnrollmentStatus_enum.WAITLIST });
          return {
            success: true,
            enrollmentId: result.data.insert_CourseEnrollment.returning?.[0]?.id,
          };
        }

        return { success: false, error: 'Failed to create enrollment' };
      } catch (error) {
        console.error('Registration error:', error);
        return { success: false, error: 'Registration failed' };
      } finally {
        setIsLoading(false);
      }
    },
    [course.id, updateEnrollmentMutation, userId, onSuccess, config.isDirect, isCourseFull]
  );

  const handleRegistration = useCallback(() => {
    // Check if user is authenticated before proceeding with any registration logic
    if (!userId) {
      handleLogin();
      return;
    }

    trackEvent('Registration: Started', { courseId: course.id, registrationType });

    if (isCourseFull) {
      // Waitlist: only open the modal when there is an application form (survey or motivation letter).
      if (config.requiresInput) {
        setIsModalOpen(true);
        return;
      }
      handleDirectRegistration();
      return;
    }

    if (config.isExternal) {
      handleExternalRegistration();
      return;
    }

    if (config.requiresInput) {
      // Open modal for input
      setIsModalOpen(true);
      return;
    }

    // Direct registration without input
    if (config.isDirect) {
      handleDirectRegistration();
    }
  }, [userId, handleLogin, config, handleExternalRegistration, handleDirectRegistration, isCourseFull, course.id, registrationType]);

  const handleCloseModal = useCallback(() => setIsModalOpen(false), []);

  return {
    isModalOpen,
    closeModal: handleCloseModal,
    isLoading,
    registrationType,
    config,
    handleLogin,
    handleRegistration,
    handleExternalRegistration,
    submitRegistration: handleDirectRegistration,
  };
}; 