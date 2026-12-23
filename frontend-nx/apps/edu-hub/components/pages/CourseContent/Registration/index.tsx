import { FC, useCallback, useState } from 'react';

import { CourseEnrollmentStatus_enum, CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import { canRetryPayment, hasPaidInvoice } from '../../../../utils/invoicePaymentStatus';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import { CourseWithEnrollment_Course_by_pk_CourseEnrollments } from '../../../../queries/__generated__/CourseWithEnrollment';
import { useIsLoggedIn } from '../../../../hooks/authentication';
import { useTranslations } from 'next-intl';
import { isApplicationWithPayment, sellsTickets } from '../../../../helpers/ticket';
import { DialogShell } from '../../../common/dialogs/DialogShell';
import { TicketPurchase } from '../TicketPurchase';

import { RegistrationButton } from './RegistrationButton';
import { RegistrationStatus } from './RegistrationStatus';
import { RegistrationModal } from './RegistrationModal';
import { RegistrationPrivacyNotice } from './RegistrationPrivacyNotice';
import { GuestRegistrationModal } from './GuestRegistrationModal';
import { ParticipationExitButton } from './ParticipationExitButton';
import { CancellationRequestButton } from './CancellationRequestButton';
import { WithdrawApplicationButton, WithdrawalOutcome } from './WithdrawApplicationButton';
import { useRegistrationHandler } from './hooks/useRegistrationHandler';
import { ParticipationExitOutcome, withdrawalRefund } from './participationExit';
import { isInvitationExpired, isRegistrationClosed, placesOpenForRegistration } from './types';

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
  const tGuest = useTranslations('guest');
  const tTicket = useTranslations('ticketPurchase');
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const [isTicketOpen, setIsTicketOpen] = useState(false);
  const openTicket = useCallback(() => setIsTicketOpen(true), []);
  const closeTicket = useCallback(() => setIsTicketOpen(false), []);
  const openGuestModal = useCallback(() => setIsGuestModalOpen(true), []);
  const closeGuestModal = useCallback(() => setIsGuestModalOpen(false), []);

  // Mirrors the backend guard in registerGuestForCourse. Both checks exist on
  // purpose: this one keeps the button off a page where it would fail, the
  // server-side one is what actually enforces it. The deadline is part of that:
  // without it the link sits directly under the "registration period ended"
  // notice and offers the way in that the notice just took away. The same goes
  // for a full course: guests cannot join the waitlist, so the server answers
  // COURSE_FULL.
  // An application with payment (#2361) has no waitlist: applying stays possible, with a notice.
  const isApplication = isApplicationWithPayment(course.registrationType);
  const placesTaken = placesOpenForRegistration(course) === 0;
  const isCourseFull = placesTaken && !isApplication;

  // A course with Ticket Tiers is joined by buying a Ticket (ADR 0015): the buying page opens
  // instead of the registration form, for visitors too (they log in there). Joining the waitlist
  // of a full course stays as it is. Courses without a Ticket keep the flow below untouched.
  const sellsTicket =
    sellsTickets(course.registrationType) &&
    !course.externalRegistrationLink &&
    (course.Ticket?.TicketOptions?.length ?? 0) > 0;
  const buysTicket = sellsTicket && !isCourseFull;
  const ticketDialog = sellsTicket ? (
    <DialogShell open={isTicketOpen} onClose={closeTicket} title={tTicket(isApplication ? 'title_application' : 'title')} maxWidth="md" fullScreenOnMobile>
      <TicketPurchase courseId={course.id} />
    </DialogShell>
  ) : null;

  // An application with payment is only made by buying a Ticket. Without one the page offers no
  // way in at all: not the application form, the waitlist or a checkout.
  const isNotOnSale = isApplication && !sellsTicket;
  const isClosed = isRegistrationClosed(course.applicationEnd);

  const canRegisterAsGuest =
    !sellsTicket &&
    !!course.guestRegistrationEnabled &&
    !isClosed &&
    !isCourseFull &&
    (course.registrationType === CourseRegistrationType_enum.DIRECT_CONFIRMATION ||
      course.registrationType === CourseRegistrationType_enum.DIRECT_WITH_INPUT);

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
            registrationType={course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT}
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
          retryEnrollmentId={registrationHandler.retryEnrollmentId}
          isCourseFull={isCourseFull && !registrationHandler.retryEnrollmentId}
        />
      </div>
    );
  }

  // If user has an enrollment, show status
  if (courseEnrollment) {
    // An invitation to a paid course - someone moved up from the waitlist - is accepted by paying
    // through the same checkout as a registration, for the place it holds.
    const canPayInvitation =
      !isApplication &&
      registrationHandler.config.requiresPayment &&
      courseEnrollment.status === CourseEnrollmentStatus_enum.INVITED &&
      !isInvitationExpired(courseEnrollment.invitationExpirationDate);
    // A paid registration that never reached the checkout (the tab was closed first) has no
    // invoice yet; it continues to the checkout the same way a failed payment is retried.
    const canResumeUnpaidRegistration =
      !isApplication &&
      (registrationHandler.config.requiresPayment || sellsTicket) &&
      courseEnrollment.status === CourseEnrollmentStatus_enum.APPLIED &&
      !hasPaidInvoice(courseEnrollment.Invoices);
    // An application whose checkout was left unpaid is taken up again while applying is possible.
    // The server says which one that is, not the invoices: a direct debit still on its way has
    // applied, and so has someone from before the course asked for payment.
    const isUnpaidApplication = isApplication && !!courseEnrollment.isUnpaidApplication;
    const canRetry = isApplication
      ? isUnpaidApplication && sellsTicket && !isClosed
      : canRetryPayment(courseEnrollment.Invoices) || canResumeUnpaidRegistration;
    const refundOnWithdrawal = withdrawalRefund(courseEnrollment, course.registrationType);
    // On a course with a Ticket an unfinished purchase is bought again on the buying page.
    const resumePayment = (enrollmentId: number) =>
      sellsTicket ? openTicket() : registrationHandler.retryPayment(enrollmentId);
    return (
      <div className="w-full">
        <RegistrationStatus 
          courseEnrollment={courseEnrollment} 
          course={course}
          onRetryPayment={canRetry ? () => resumePayment(courseEnrollment.id) : undefined}
          onPayInvitation={canPayInvitation ? () => registrationHandler.retryPayment(courseEnrollment.id) : undefined}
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
        {/* Always render modal so it can be opened for retry payment flow */}
        <RegistrationModal
          visible={registrationHandler.isModalOpen}
          closeModal={registrationHandler.closeModal}
          course={course}
          registrationType={registrationHandler.registrationType}
          onSubmit={registrationHandler.submitRegistration}
          isLoading={registrationHandler.isLoading}
          retryEnrollmentId={registrationHandler.retryEnrollmentId}
          isCourseFull={isCourseFull && !registrationHandler.retryEnrollmentId}
        />
      </div>
    );
  }

  if (isNotOnSale && !isClosed) {
    return <p className="text-label-secondary">{tTicket('not_on_sale')}</p>;
  }

  // If not logged in: for external link registration, open link directly; otherwise prompt login
  if (!isLoggedIn) {
    const isExternalWithLink =
      !isCourseFull && registrationHandler.config.isExternal && course.externalRegistrationLink;
    return (
      <div className="w-full">
        <RegistrationButton
          course={course}
          registrationType={course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT}
          isCourseFull={isCourseFull}
          placesTaken={placesTaken}
          onClick={
            buysTicket
              ? openTicket
              : isExternalWithLink
              ? registrationHandler.handleExternalRegistration
              : registrationHandler.handleLogin
          }
        />
        {ticketDialog}
        {/* Offered alongside login, never instead of it: an account is still the
            better option for anyone who has one, so guest registration is the
            second choice on the page, not the default. */}
        {canRegisterAsGuest && (
          <>
            {/* Same hue as the CTA above it, one step down in weight: filled is
                the primary way in, text is the quieter one. Both are the same
                action, so they belong to the same colour family. */}
            <button
              type="button"
              onClick={openGuestModal}
              className="mt-3 w-full text-sm text-cta-text hover:underline min-h-[44px]"
            >
              {tGuest('register_without_account')}
            </button>
            <GuestRegistrationModal
              visible={isGuestModalOpen}
              closeModal={closeGuestModal}
              course={course}
            />
          </>
        )}
      </div>
    );
  }

  // Show appropriate registration button based on registration type
  return (
    <div className="w-full">
      <RegistrationButton
        course={course}
        registrationType={course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT}
        isCourseFull={isCourseFull}
        placesTaken={placesTaken}
        onClick={buysTicket ? openTicket : registrationHandler.handleRegistration}
      />
      {!registrationHandler.config.isExternal && <RegistrationPrivacyNotice />}
      {ticketDialog}
      <RegistrationModal
        visible={registrationHandler.isModalOpen}
        closeModal={registrationHandler.closeModal}
        course={course}
        registrationType={registrationHandler.registrationType}
        onSubmit={registrationHandler.submitRegistration}
        isLoading={registrationHandler.isLoading}
        retryEnrollmentId={registrationHandler.retryEnrollmentId}
        isCourseFull={isCourseFull && !registrationHandler.retryEnrollmentId}
      />
    </div>
  );
};

export default Registration;
