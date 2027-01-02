import { FC, MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { MdHourglassEmpty, MdCancel, MdError, MdMailOutline, MdAccessTime } from 'react-icons/md';

import { CourseEnrollmentStatus_enum, InvoiceStatus_enum } from '../../../../__generated__/globalTypes';
import { isApplicationWithPayment, joinsByTicket } from '../../../../helpers/ticket';
import { getPaymentStatusFromInvoices } from '../../../../utils/invoicePaymentStatus';
import { Course_Course_by_pk, Course_Course_by_pk_CourseLocations } from '../../../../queries/__generated__/Course';
import { CourseWithEnrollment_Course_by_pk_CourseEnrollments } from '../../../../queries/__generated__/CourseWithEnrollment';
import { Button } from '../../../common/Button';
import { useDisplayDate } from '../../../../helpers/dateTimeHelpers';
import { isInvitationExpired } from './types';
import { elementRoomUrl, isMobileDevice, matrixToRoomUrl } from '../../../../utils/matrixRoom';

/**
 * Props for the RegistrationStatus component
 */
interface RegistrationStatusProps {
  /** The user's enrollment record for this course */
  courseEnrollment: CourseWithEnrollment_Course_by_pk_CourseEnrollments;
  /** Course data containing chat links and location information */
  course: Course_Course_by_pk;
  /** Optional callback function to retry payment (opens modal with prefilled survey) */
  onRetryPayment?: () => void;
  /**
   * An invitation to a paid course is accepted by paying: opens the registration (or the course's
   * Ticket) and checkout
   * for the held place. Set only while such an invitation is open.
   */
  onPayInvitation?: () => void;
}

/**
 * Status card component for displaying enrollment status with appropriate styling and icons
 */
const StatusCard: FC<{
  status: 'success' | 'pending' | 'warning' | 'error' | 'info';
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ status, icon, children }) => {
  const statusStyles = {
    success: 'bg-green-50 border-green-200 text-green-800',
    pending: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-yellow-50 border-yellow-200 text-yellow-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-gray-50 border-gray-200 text-gray-800',
  };

  return (
    <div className={`rounded-lg border-2 p-4 w-full ${statusStyles[status]} flex items-center space-x-3`}>
      <div className="flex-shrink-0 text-xl">{icon}</div>
      <div className="font-medium">{children}</div>
    </div>
  );
};

const getSafeExternalUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
};

export const buildCourseChatLink = (course: Course_Course_by_pk & { matrixRoomId?: string | null }): string | null => {
  const elementUrl = course.matrixRoomId ? elementRoomUrl(course.matrixRoomId) : null;
  return elementUrl ?? course.chatLink ?? null;
};

/**
 * Component that displays course resource access buttons for confirmed/completed enrollments.
 * Shows direct links to course chat and online meeting when available.
 *
 * @param course - Course data containing chat and location information
 * @returns JSX element with course resource buttons
 */
const courseActionButtonClassName =
  'w-full max-w-md px-6 py-3 text-base font-semibold uppercase tracking-wide ' +
  'flex items-center justify-center min-h-[3.25rem]';

const CourseLinkInfos: FC<{ course: Course_Course_by_pk }> = ({ course }) => {
  const t = useTranslations('course');

  const chatLink = buildCourseChatLink(course);
  const { matrixRoomId } = course as Course_Course_by_pk & { matrixRoomId?: string | null };
  // Phones open the room through matrix.to, which hands it to an installed
  // Matrix app such as Element X. Decided on click: the server cannot tell.
  const openChatInApp = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!matrixRoomId || !isMobileDevice()) return;
    event.currentTarget.href = matrixToRoomUrl(matrixRoomId);
  };
  // The meeting link is only on the logged-in course query (CourseWithEnrollment):
  // Hasura returns it to confirmed participants, instructors and admins only.
  const onlineLocation = course.CourseLocations?.find((location) => location.locationOption === 'ONLINE') as
    | (Course_Course_by_pk_CourseLocations & { OnlineMeetingLink?: { url: string } | null })
    | undefined;
  const hasOnlineLocation = Boolean(onlineLocation);
  const onlineMeetingUrl = getSafeExternalUrl(onlineLocation?.OnlineMeetingLink?.url?.trim());
  const hasOnlineMeeting = Boolean(onlineMeetingUrl);
  const onlineMeetingUnavailableMessage = hasOnlineLocation
    ? t('general.link_will_be_provided_soon')
    : t('general.no_online_participation_available');

  // Chat is filled, the meeting outlined: `filled inverted` and plain `filled`
  // resolve to the same dark pill on a light surface, so the two needed telling
  // apart by weight rather than by colour. The chat button was brand teal, the
  // largest teal object on the public site; the shadows went with it, the design
  // system's press being a colour change and nothing else.
  return (
    <div className="flex flex-col items-center w-full gap-3">
      {chatLink && (
        <Button className={courseActionButtonClassName} as="a" href={chatLink} onClick={openChatInApp} filled>
          {t('general.to_course_chat')}
        </Button>
      )}
      {hasOnlineMeeting ? (
        <Button
          className={courseActionButtonClassName}
          as="a"
          href={onlineMeetingUrl!}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('general.to_online_meeting')}
        </Button>
      ) : (
        /* A disabled button plus an explanation below it was two blocks of
           chrome saying there is nothing to click. One line says it. */
        <p className="text-sm text-center text-label-secondary">{onlineMeetingUnavailableMessage}</p>
      )}
    </div>
  );
};

/**
 * Registration status component that displays the current enrollment status and appropriate actions
 * for users who are already enrolled in a course.
 *
 * Handles all possible enrollment statuses from the database:
 * - APPLIED: "The course application was received" - Shows applied status badge
 * - REJECTED: "The application was rejected" - Shows rejected status badge
 * - INVITED: "Invitation was sent to Student" - Shows invited status with accept button (if not expired)
 * - CONFIRMED: "The course invitation was confirmed by the student" - Shows course resource buttons
 * - ABORTED: "The course was not successfully completed" - Shows aborted status badge
 * - COMPLETED: "The course was successfully completed by receiving at least one certificate" - Shows course resource buttons
 * - CANCELLED: "User has cancelled application" - Shows cancelled status badge
 *
 * Features:
 * - Automatic invitation expiration checking for INVITED status
 * - Course resource access (chat, online meeting) for CONFIRMED and COMPLETED statuses
 * - Responsive design for mobile and desktop
 * - Localized status messages and button text
 * - Integration with course chat and video conferencing
 *
 * @param props - The component props
 * @returns JSX element representing the enrollment status and available actions
 */
export const RegistrationStatus: FC<RegistrationStatusProps> = ({
  courseEnrollment,
  course,
  onRetryPayment,
  onPayInvitation,
}) => {
  const t = useTranslations('course');
  const displayDate = useDisplayDate();

  const status = courseEnrollment.status;
  const paymentStatus = getPaymentStatusFromInvoices(courseEnrollment.Invoices);

  switch (status) {
    case CourseEnrollmentStatus_enum.ABORTED: {
      // The direct debit bounced (its invoice is cancelled): not the applicant's own decision.
      const isBouncedApplication =
        isApplicationWithPayment(course.registrationType) &&
        courseEnrollment.Invoices?.[0]?.status === InvoiceStatus_enum.CANCELLED;
      return (
        <StatusCard status="error" icon={<MdError />}>
          {t(isBouncedApplication ? 'status.application_payment_failed' : 'status.aborted')}
        </StatusCard>
      );
    }
    case CourseEnrollmentStatus_enum.APPLIED: {
      // Applying with payment (#2361): applied once paid - a direct debit on its way counts - and
      // before that only an unfinished checkout, also when the deadline ended the way back.
      if (isApplicationWithPayment(course.registrationType)) {
        if (!courseEnrollment.isUnpaidApplication) {
          return (
            <StatusCard status="pending" icon={<MdHourglassEmpty />}>
              {t('status.applied')}
            </StatusCard>
          );
        }
        return (
          <div className="flex flex-col space-y-4 w-full">
            <StatusCard status="warning" icon={<MdHourglassEmpty />}>
              {t(onRetryPayment ? 'status.application_unpaid' : 'status.application_unpaid_closed')}
            </StatusCard>
            {onRetryPayment && (
              <Button onClick={onRetryPayment} filled className="w-full sm:w-auto px-6 py-3">
                {t('registration.continue_application')}
              </Button>
            )}
          </div>
        );
      }
      // Check if this is a payment-pending/failed enrollment (vs approval-based)
      if (
        paymentStatus === 'PENDING' ||
        paymentStatus === 'FAILED' ||
        // Nothing paid for this registration: none yet, or an earlier one was refunded.
        ((paymentStatus === 'NONE' || paymentStatus === 'REFUNDED') && onRetryPayment !== undefined)
      ) {
        return (
          <div className="flex flex-col space-y-4 w-full">
            <StatusCard 
              status={paymentStatus === 'FAILED' ? "error" : "warning"} 
              icon={<MdHourglassEmpty />}
            >
              {paymentStatus === 'FAILED' 
                ? t('status.payment_failed')
                : t('status.payment_pending')}
            </StatusCard>
            {onRetryPayment && (
              <Button
                onClick={onRetryPayment}
                filled
                className="w-full sm:w-auto px-6 py-3"
              >
                {t('registration.retry_payment')}
              </Button>
            )}
          </div>
        );
      }
      // Approval-based APPLIED status (no payment required)
      return (
        <StatusCard status="pending" icon={<MdHourglassEmpty />}>
          {t('status.applied')}
        </StatusCard>
      );
    }
    case CourseEnrollmentStatus_enum.REJECTED: {
      return (
        <StatusCard status="error" icon={<MdCancel />}>
          {t('status.rejected')}
        </StatusCard>
      );
    }
    case CourseEnrollmentStatus_enum.CANCELLED: {
      return (
        <StatusCard status="warning" icon={<MdCancel />}>
          {t(courseEnrollment.withdrawnAt ? 'status.application_withdrawn' : 'status.cancelled')}
        </StatusCard>
      );
    }
    case CourseEnrollmentStatus_enum.INVITED: {
      // The last day ends at Berlin midnight, as for expire_invitations and the checkout.
      if (courseEnrollment.invitationExpirationDate && !isInvitationExpired(courseEnrollment.invitationExpirationDate)) {
        if (onPayInvitation) {
          return (
            <div className="flex flex-col space-y-4 w-full">
              <StatusCard status="success" icon={<MdMailOutline />}>
                {t(joinsByTicket(course) ? 'status.invited_ticket' : 'status.invited_payment', { date: displayDate(courseEnrollment.invitationExpirationDate) })}
              </StatusCard>
              <Button onClick={onPayInvitation} filled className="w-full sm:w-auto px-6 py-3">
                {t(joinsByTicket(course) ? 'registration.choose_ticket' : 'registration.pay_now')}
              </Button>
            </div>
          );
        }
        return (
          <div className="flex flex-col sm:flex-row sm:items-center space-y-4 sm:space-y-0 sm:space-x-4 w-full">
            <div className="flex-1">
              <StatusCard status="success" icon={<MdMailOutline />}>
                {t('status.invited')}
              </StatusCard>
            </div>
          </div>
        );
      } else {
        return (
          <StatusCard status="warning" icon={<MdAccessTime />}>
            {t('status.invitation_expired')}
          </StatusCard>
        );
      }
    }
    case CourseEnrollmentStatus_enum.CONFIRMED: {
      return <CourseLinkInfos course={course} />;
    }
    case CourseEnrollmentStatus_enum.COMPLETED: {
      return <CourseLinkInfos course={course} />;
    }
    case CourseEnrollmentStatus_enum.WAITLIST: {
      return (
        <StatusCard status="info" icon={<MdHourglassEmpty />}>
          {t('status.waitlist')}
        </StatusCard>
      );
    }
    default: {
      return null;
    }
  }
};

export default RegistrationStatus;
