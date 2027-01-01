import { FC, useCallback, useState } from 'react';

import { CourseEnrollmentStatus_enum } from '../../../../__generated__/globalTypes';
import { canRetryPayment, hasPaidInvoice } from '../../../../utils/invoicePaymentStatus';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import { CourseWithEnrollment_Course_by_pk_CourseEnrollments } from '../../../../queries/__generated__/CourseWithEnrollment';
import { useIsLoggedIn } from '../../../../hooks/authentication';
import { useTranslations } from 'next-intl';
import { DialogShell } from '../../../common/dialogs/DialogShell';
import { TicketPurchase } from '../TicketPurchase';

import { RegistrationButton } from './RegistrationButton';
import { RegistrationOffer, registrationOffer } from './RegistrationOffer';
import { RegistrationStatus } from './RegistrationStatus';
import { RegistrationModal } from './RegistrationModal';
import { RegistrationPrivacyNotice } from './RegistrationPrivacyNotice';
import { GuestRegistrationModal } from './GuestRegistrationModal';
import { ParticipationExitButton } from './ParticipationExitButton';
import { CancellationRequestButton } from './CancellationRequestButton';
import { WithdrawApplicationButton, WithdrawalOutcome } from './WithdrawApplicationButton';
import { useRegistrationHandler } from './hooks/useRegistrationHandler';
import { ParticipationExitOutcome, withdrawalRefund } from './participationExit';
import { isInvitationExpired } from './types';

/**
 * Props for the Registration component
 */
interface RegistrationProps {
  /** Course data containing registration details, deadlines, and configuration */
  course: Course_Course_by_pk;
  /**
   * Optional enrollment data for the current user. If provided, shows enrollment status.
   * If undefined, shows registration options for non-enrolled users.
   */
  courseEnrollment?: CourseWithEnrollment_Course_by_pk_CourseEnrollments;
  /**
   * Optional callback after successful enrollment creation.
   * `waitlist` is true when the user was placed on the course waitlist (course full).
   */
  onRegistrationSuccess?: (info?: { waitlist: boolean }) => void;
  /** Called after the user cancelled or aborted their own participation. */
  onParticipationExit?: (outcome: ParticipationExitOutcome) => void;
  /** Called after a participant of a paid course asked the organizers to cancel. */
  onCancellationRequested?: (changed: boolean) => void;
  /** Called after an applicant tried to withdraw their paid application, with what to tell them. */
  onApplicationWithdrawn?: (outcome: WithdrawalOutcome) => void;
}

/**
 * Main Registration component that handles the complete course registration flow.
 *
 * This component automatically determines what to display based on:
 * - User authentication status (logged in vs. not logged in)
 * - User enrollment status (enrolled vs. not enrolled)
 * - Course registration type (approval, direct, external, etc.)
 *
 * Features:
 * - Automatic status detection and appropriate UI rendering
 * - Support for all registration types defined in the backend
 * - Comprehensive error handling and user feedback
 * - Mobile-responsive design
 * - Integration with course chat and online meeting links for enrolled users
 *
 * @param props - The component props
 * @returns JSX element representing the registration interface
 */
export const Registration: FC<RegistrationProps> = ({
  course,
  courseEnrollment,
  onRegistrationSuccess,
  onParticipationExit,
  onCancellationRequested,
  onApplicationWithdrawn,
}) => {
  const isLoggedIn = useIsLoggedIn();
  const tTicket = useTranslations('course.TicketPurchase');
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const [isTicketOpen, setIsTicketOpen] = useState(false);
  const openTicket = useCallback(() => setIsTicketOpen(true), []);
  const closeTicket = useCallback(() => setIsTicketOpen(false), []);
  const openGuestModal = useCallback(() => setIsGuestModalOpen(true), []);
  const closeGuestModal = useCallback(() => setIsGuestModalOpen(false), []);

  const {
    registrationType,
    isApplication,
    placesTaken,
    isCourseFull,
    sellsTicket,
    buysTicket,
    isNotOnSale,
    isClosed,
    canRegisterAsGuest,
  } = registrationOffer(course);

  const ticketDialog = sellsTicket ? (
    <DialogShell open={isTicketOpen} onClose={closeTicket} title={tTicket(isApplication ? 'title_application' : 'title')} maxWidth="md" fullScreenOnMobile>
      <TicketPurchase courseId={course.id} />
    </DialogShell>
  ) : null;

  const registrationHandler = useRegistrationHandler({
    course,
    isCourseFull,
    onSuccess: onRegistrationSuccess,
  });

  // A cancellation is not the end of the road: while registration is open the
  // participant can come back through the ordinary flow, which reuses this row.
  // REJECTED and ABORTED stay final - the organizer's verdict, or a course
  // already under way. The server enforces the same rule
  // (course_enrollment_guard_participant_changes).
  const canRegisterAgain =
    courseEnrollment?.status === CourseEnrollmentStatus_enum.CANCELLED &&
    !isNotOnSale &&
    !isClosed;

  if (courseEnrollment && canRegisterAgain) {
    return (
      <div className="w-full">
        <RegistrationStatus courseEnrollment={courseEnrollment} course={course} />
        <div className="mt-4">
          <RegistrationButton
            course={course}
            registrationType={registrationType}
            isCourseFull={isCourseFull}
            placesTaken={placesTaken}
            onClick={buysTicket ? openTicket : registrationHandler.handleRegistration}
          />
          {!registrationHandler.config.isExternal && <RegistrationPrivacyNotice />}
        </div>
        {ticketDialog}
        <RegistrationModal
          visible={registrationHandler.isModalOpen}
          closeModal={registrationHandler.closeModal}
          course={course}
          registrationType={registrationHandler.registrationType}
          onSubmit={registrationHandler.submitRegistration}
          isLoading={registrationHandler.isLoading}
        />
      </div>
    );
  }

  // If user has an enrollment, show status
  if (courseEnrollment) {
    // An invitation to a paid course - someone moved up from the waitlist - is accepted by paying
    // for the place it holds: by buying a Ticket, free tiers included.
    const canPayInvitation =
      !isApplication &&
      sellsTicket &&
      courseEnrollment.status === CourseEnrollmentStatus_enum.INVITED &&
      !isInvitationExpired(courseEnrollment.invitationExpirationDate);
    // A paid registration that never reached the checkout (the tab was closed first) has no
    // invoice yet; it continues to the checkout the same way a failed payment is retried.
    const canResumeUnpaidRegistration =
      !isApplication &&
      sellsTicket &&
      courseEnrollment.status === CourseEnrollmentStatus_enum.APPLIED &&
      !hasPaidInvoice(courseEnrollment.Invoices);
    // An application whose checkout was left unpaid is taken up again while applying is possible.
    // The server says which one that is, not the invoices: a direct debit still on its way has
    // applied, and so has someone from before the course asked for payment.
    const isUnpaidApplication = isApplication && !!courseEnrollment.isUnpaidApplication;
    const canRetry = isApplication
      ? isUnpaidApplication && sellsTicket && !isClosed
      : (sellsTicket && canRetryPayment(courseEnrollment.Invoices)) || canResumeUnpaidRegistration;
    const refundOnWithdrawal = withdrawalRefund(courseEnrollment, course.registrationType);
    return (
      <div className="w-full">
        <RegistrationStatus 
          courseEnrollment={courseEnrollment} 
          course={course}
          onRetryPayment={canRetry ? openTicket : undefined}
          onPayInvitation={canPayInvitation ? openTicket : undefined}
        />
        {refundOnWithdrawal !== null ? (
          <WithdrawApplicationButton
            enrollmentId={courseEnrollment.id}
            courseTitle={course.title ?? ''}
            refund={refundOnWithdrawal}
            onWithdrawn={onApplicationWithdrawn}
          />
        ) : (
          <>
            {/* Nothing to withdraw yet when the application was not paid for. */}
            {!isUnpaidApplication && (
              <ParticipationExitButton
                courseEnrollment={courseEnrollment}
                courseTitle={course.title ?? ''}
                sessions={course.Sessions ?? null}
                onExit={onParticipationExit}
              />
            )}
            <CancellationRequestButton
              courseEnrollment={courseEnrollment}
              sessions={course.Sessions ?? null}
              onRequested={onCancellationRequested}
            />
          </>
        )}
        {ticketDialog}
        <RegistrationModal
          visible={registrationHandler.isModalOpen}
          closeModal={registrationHandler.closeModal}
          course={course}
          registrationType={registrationHandler.registrationType}
          onSubmit={registrationHandler.submitRegistration}
          isLoading={registrationHandler.isLoading}
        />
      </div>
    );
  }

  // If not logged in: for external link registration, open link directly; otherwise prompt login
  const isExternalWithLink =
    !isCourseFull && registrationHandler.config.isExternal && course.externalRegistrationLink;
  const registerLoggedOut = isExternalWithLink
    ? registrationHandler.handleExternalRegistration
    : registrationHandler.handleLogin;
  const register = isLoggedIn ? registrationHandler.handleRegistration : registerLoggedOut;

  return (
    <RegistrationOffer
      course={course}
      isLoggedIn={isLoggedIn}
      onRegister={buysTicket ? openTicket : register}
      onRegisterAsGuest={openGuestModal}
    >
      {ticketDialog}
      {isLoggedIn && (
        <RegistrationModal
          visible={registrationHandler.isModalOpen}
          closeModal={registrationHandler.closeModal}
          course={course}
          registrationType={registrationHandler.registrationType}
          onSubmit={registrationHandler.submitRegistration}
          isLoading={registrationHandler.isLoading}
        />
      )}
      {!isLoggedIn && canRegisterAsGuest && (
        <GuestRegistrationModal visible={isGuestModalOpen} closeModal={closeGuestModal} course={course} />
      )}
    </RegistrationOffer>
  );
};

export default Registration;
