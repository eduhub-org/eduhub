import dynamic from 'next/dynamic';
import { FC, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { CircularProgress } from '@mui/material';

import Onboarding from './Onboarding';
import { useRoleQuery } from '../../../hooks/authedQuery';
import { useUserId } from '../../../hooks/user';
import { CourseWithEnrollment } from '../../../queries/__generated__/CourseWithEnrollment';
import { COURSE_WITH_ENROLLMENT } from '../../../queries/courseWithEnrollment';
import { CourseEnrollmentStatus_enum, CourseRegistrationType_enum } from '../../../__generated__/globalTypes';
import { useIsLoggedIn } from '../../../hooks/authentication';
import { COURSE_ANONYMOUS } from '../../../queries/course';
import { Course, CourseVariables } from '../../../queries/__generated__/Course';
import { getCourseEnrollment } from '../../../helpers/util';
import { ContentRow } from '../../common/ContentRow';
import { PageBlock } from '../../common/PageBlock';
import { CoursePageView } from './CoursePageView';
import CourseProjectsSection from '../../common/TileSlider/CourseProjectsSection';
import { RegistrationRail } from './RegistrationRail';
import { buildCourseChatLink } from './Registration/RegistrationStatus';
import { Sessions } from './Sessions';
import { CourseParticipants } from './CourseParticipants';
import { CompletedDegreeCourses } from './DegreeCourses';
import { ParticipationExitKind, ParticipationExitOutcome } from './Registration/participationExit';
import { WithdrawalOutcome } from './Registration/WithdrawApplicationButton';
import { getRegistrationTypeConfig } from './Registration/types';
import { Attendances } from './Attendances';
import { CertificateDownload } from '../../common/CertificateDownload';
import Projects from './Projects';
import {
  resolveEffectiveCourseProjectSubmissionDeadline,
  getCourseProjectSubmissionDefaultSource,
  submissionDeadlineToIsoString,
} from './Projects/projectEffectiveSubmissionDeadline';
import { useIsCourseWithEnrollment } from '../../../hooks/course';
import { joinsByTicket } from '../../../helpers/ticket';
import { ErrorMessageDialog } from '../../common/dialogs/ErrorMessageDialog';
import NotificationSnackbar from '../../common/dialogs/NotificationSnackbar';
import { useDeclareParticipantPreview } from '../../../contexts/ParticipantPreviewContext';
import { useCourseChatsAvailable } from '../../../hooks/courseChatsAvailable';

// Browser only: it reads the Matrix session from localStorage and runs a sync
// loop, and keeps matrix-js-sdk out of the server bundle.
const CourseChat = dynamic(() => import('./CourseChat'), { ssr: false });

/**
 * The course chat sits at the bottom of the page, below every other section.
 * Compact by default, showing the latest posts; expanded, it fills the screen.
 */
const CHAT_PANEL_COMPACT = 'h-[20rem]';
const CHAT_PANEL_EXPANDED = 'h-[calc(100dvh-2rem)]';

const CourseContent: FC<{ id: number }> = ({ id }) => {
  const t = useTranslations('course');
  const tCommon = useTranslations('common');
  const isLoggedIn = useIsLoggedIn();
  const userId = useUserId();
  const courseChatsAvailable = useCourseChatsAvailable();
  const [resetValues, setResetValues] = useState<boolean | null>(null);
  const [showSuccessSnackbar, setShowSuccessSnackbar] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const chatPanelRef = useRef<HTMLDivElement>(null);
  const toggleChatExpanded = useCallback(() => setChatExpanded((value) => !value), []);
  // Bring the whole grown panel into view rather than leaving most of it below the fold.
  useEffect(() => {
    if (chatExpanded) chatPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [chatExpanded]);
  const [registrationSuccessWaitlist, setRegistrationSuccessWaitlist] = useState(false);
  const [participationExitKind, setParticipationExitKind] = useState<ParticipationExitKind | null>(null);
  const [cancellationRequested, setCancellationRequested] = useState(false);
  const [withdrawal, setWithdrawal] = useState<WithdrawalOutcome | null>(null);

  // Query for authorized course data. Only with a user id: when a session expires or briefly drops
  // during a token refresh, userId turns undefined, and a query left running would go out
  // anonymous without it, which Hasura rejects.
  const {
    data: authorizedCourseData,
    refetch: refetchCourse,
    loading: getCoursesAuthorizedLoading,
    called: getCoursesAuthorizedCalled,
  } = useRoleQuery<CourseWithEnrollment>(COURSE_WITH_ENROLLMENT, {
    variables: {
      id,
      userId,
    },
    skip: !isLoggedIn || !userId,
    fetchPolicy: 'cache-and-network',
    onCompleted(data) {
      // Check if user has been invited to the course and the invitation has not expired. An
      // invitation to a paid course, or one with a Ticket, is accepted by buying instead (the
      // rail's "pay now").
      const courseEnrollment = getCourseEnrollment(data?.Course_by_pk, userId ?? '');
      const enrollmentStatus = courseEnrollment?.status;
      const registrationType = data?.Course_by_pk?.registrationType;
      if (
        enrollmentStatus === CourseEnrollmentStatus_enum.INVITED &&
        !getRegistrationTypeConfig(registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT).requiresPayment &&
        !(data?.Course_by_pk && joinsByTicket(data.Course_by_pk)) &&
        courseEnrollment?.invitationExpirationDate.setHours(0, 0, 0, 0) >= new Date().setHours(0, 0, 0, 0)
      ) {
        setResetValues(true);
      }
    },
  });

  // Query for unauthorized course data
  const {
    data: unauthorizedCourseData,
    loading: getCoursesUnauthorizedLoading,
    called: getCoursesUnauthorizedCalled,
  } = useRoleQuery<Course, CourseVariables>(COURSE_ANONYMOUS, {
    variables: {
      id,
    },
    skip: isLoggedIn,
  });

  // Extract course data from authorized or unauthorized query result
  const course = authorizedCourseData?.Course_by_pk || unauthorizedCourseData?.Course_by_pk;
  const enrollmentId = getCourseEnrollment(authorizedCourseData?.Course_by_pk, userId ?? '')?.id;

  // Get the course enrollment of the current user (necessary for admins and instructors)
  const courseEnrollment = getCourseEnrollment(course, userId ?? undefined);

  // The preview notice is page chrome, so Page renders it above the header; this
  // only says whether there is one. Declared here rather than further down
  // because the `!course` guard below returns early, and a hook may not.
  useDeclareParticipantPreview(courseEnrollment?.isTest && course ? course.id : null);

  const isCourseWithEnrollment = useIsCourseWithEnrollment(course);

  // Handle registration success
  const handleRegistrationSuccess = (info?: { waitlist: boolean }) => {
    setParticipationExitKind(null);
    setCancellationRequested(false);
    setRegistrationSuccessWaitlist(!!info?.waitlist);
    setShowSuccessSnackbar(true);
    refetchCourse();
  };

  // The user cancelled or aborted their own participation. The refetch is what
  // moves the rail on to the new status card - the snackbar only says so.
  const handleParticipationExit = ({ kind, changed }: ParticipationExitOutcome) => {
    if (changed) {
      setRegistrationSuccessWaitlist(false);
      setParticipationExitKind(kind);
      setShowSuccessSnackbar(true);
    }
    refetchCourse();
  };

  // A participant of a paid course asked the organizers to cancel. Nothing has
  // changed about the enrollment yet; the refetch brings up the "requested"
  // notice in place of the button.
  const handleCancellationRequested = (changed: boolean) => {
    if (changed) {
      setRegistrationSuccessWaitlist(false);
      setParticipationExitKind(null);
      setCancellationRequested(true);
      setShowSuccessSnackbar(true);
    }
    refetchCourse();
  };

  // An applicant withdrew their paid application, or could not. The refetch shows where it stands.
  const handleApplicationWithdrawn = (outcome: WithdrawalOutcome) => {
    setWithdrawal(outcome);
    refetchCourse();
  };

  // Get success message based on registration type (waitlist vs approval vs direct). Each of these
  // status changes also emails the participant (sendEnrollmentEmail), which the message says; the
  // direct registration message already promises the confirmation email.
  const getSuccessMessage = () => {
    if (cancellationRequested) {
      return t('CourseContent.cancellation_request_success_message');
    }
    const emailSent = tCommon('status_email.participant_sent');
    if (participationExitKind) {
      return `${
        participationExitKind === 'CANCEL'
          ? t('CourseContent.cancel_success_message')
          : t('CourseContent.abort_success_message')
      } ${emailSent}`;
    }
    if (registrationSuccessWaitlist) {
      return `${t('modal.success_message_waitlist')} ${emailSent}`;
    }
    if (!course?.registrationType) return '';

    const registrationType = course.registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT;
    const config = getRegistrationTypeConfig(registrationType);

    return config.requiresApproval ? t('modal.success_message_approval') : t('modal.success_message_direct');
  };

  // The queries are lazy and only fire from the effect above, so the first
  // render has no data and no loading flag yet. Treat "not asked yet" as
  // loading too, or the page flashes "not available" before every load.
  const isCourseLoading = isLoggedIn
    ? !getCoursesAuthorizedCalled || getCoursesAuthorizedLoading
    : !getCoursesUnauthorizedCalled || getCoursesUnauthorizedLoading;

  // Ensure course is defined before extracting its properties
  if (!course) {
    if (isCourseLoading) {
      return <CircularProgress />;
    }
    return (
      <div className="flex justify-center max-w-screen-xl mx-auto w-full pt-32">
        <div className="text-white">{t('general.course_not_available')}</div>
      </div>
    );
  }

  // Check if course is a degree course
  const isDegreeCourse = course.Program?.type === 'DEGREES';
  const isEventCourse = course.Program?.type === 'EVENTS';

  const isLoggedInParticipant =
    isLoggedIn &&
    (courseEnrollment?.status === CourseEnrollmentStatus_enum.CONFIRMED ||
      courseEnrollment?.status === CourseEnrollmentStatus_enum.COMPLETED);

  // Direct event signups (REGISTERED) take part as much as confirmed applicants,
  // so they get the participant list too - the same statuses the
  // CourseParticipant permission accepts.
  const canSeeParticipants =
    isLoggedInParticipant || (isLoggedIn && courseEnrollment?.status === CourseEnrollmentStatus_enum.REGISTERED);

  // The course chat is for the people taking part and the course's instructors,
  // once an admin has switched it on (Settings → Course chat). Not while viewing
  // as someone else: the Matrix session is the admin's own.
  const matrixRoomId = authorizedCourseData?.Course_by_pk?.matrixRoomId;
  const isCourseInstructor = !!userId && course.CourseInstructors.some((instructor) => instructor.User?.id === userId);
  const showCourseChat =
    courseChatsAvailable &&
    !!matrixRoomId &&
    (canSeeParticipants || isCourseInstructor);

  return (
    <div>
      {getCoursesAuthorizedLoading || getCoursesUnauthorizedLoading ? (
        <CircularProgress />
      ) : (
        <CoursePageView
          course={course}
          beforeBody={
            isLoggedIn &&
            resetValues &&
            enrollmentId != null && (
              <Onboarding
                course={course}
                enrollmentId={enrollmentId}
                refetchCourse={refetchCourse}
                setResetValues={setResetValues}
              />
            )
          }
          rail={
            <RegistrationRail
              course={course}
              courseEnrollment={courseEnrollment ?? undefined}
              isLoggedInParticipant={isLoggedInParticipant}
              onRegistrationSuccess={handleRegistrationSuccess}
              onParticipationExit={handleParticipationExit}
              onCancellationRequested={handleCancellationRequested}
              onApplicationWithdrawn={handleApplicationWithdrawn}
            />
          }
          sessions={
            <Sessions
              sessions={course.Sessions}
              programSessions={course.Program?.Sessions}
              programTitle={course.Program?.title}
              courseLocations={course.CourseLocations}
              isLoggedInParticipant={isLoggedInParticipant}
              isEvent={isEventCourse}
              hideSessionDescriptions={course.sourceSessionId != null}
            />
          }
          participantSections={
            <>
              {!isEventCourse &&
                isCourseWithEnrollment && // needed to assure the type of the course object
                courseEnrollment?.status === CourseEnrollmentStatus_enum.CONFIRMED &&
                (course.achievementCertificatePossible || course.attendanceCertificatePossible) && (
                  <>
                    {!isDegreeCourse && course.achievementCertificatePossible && (
                      <>
                        {courseEnrollment &&
                          (courseEnrollment.achievementCertificateURL ||
                            courseEnrollment.attendanceCertificateURL) && (
                            <PageBlock classname="min-w-0 text-label-primary">
                              <CertificateDownload
                                courseEnrollment={courseEnrollment}
                                className="mt-0"
                              />
                            </PageBlock>
                          )}
                        <Projects
                          courseId={course.id}
                          defaultProjectType={course.Program?.defaultProjectType ?? null}
                          effectiveSubmissionDeadline={submissionDeadlineToIsoString(
                            resolveEffectiveCourseProjectSubmissionDeadline(course)
                          )}
                          submissionDeadlineDefaultSource={getCourseProjectSubmissionDefaultSource(course)}
                          proposalsEnabled={Boolean(
                            course.projectProposalsEnabled ??
                              course.Program?.projectProposalsEnabledByDefault
                          )}
                        />
                      </>
                    )}
                    <ContentRow className="min-w-0 text-label-primary mx-6 xl:mx-0">
                      <div className="flex flex-col w-full min-w-0">
                      {!isDegreeCourse && (
                        <>
                          <Attendances course={course} />
                          {courseEnrollment &&
                            !course.achievementCertificatePossible &&
                            (courseEnrollment.achievementCertificateURL ||
                              courseEnrollment.attendanceCertificateURL) && (
                              <CertificateDownload courseEnrollment={courseEnrollment} />
                            )}
                        </>
                      )}
                      {isDegreeCourse && (
                        <>
                          <CompletedDegreeCourses degreeCourseId={course.id} />
                          {courseEnrollment && (
                            <CertificateDownload courseEnrollment={courseEnrollment} />
                          )}
                        </>
                      )}
                    </div>
                  </ContentRow>
                  </>
                )}
              {/* Below attendances: only asked for by someone taking part, the
                  Hasura permission returns an empty list to anyone else, so this
                  saves a pointless round trip rather than guarding it. */}
              {canSeeParticipants && (
                <div className="min-w-0 text-white mx-6 xl:mx-0">
                  <CourseParticipants courseId={course.id} currentUserId={userId} />
                </div>
              )}
            </>
          }
          afterDetails={
            <>
              <CourseProjectsSection courseId={id} />
              {showCourseChat && (
                <PageBlock>
                  <div
                    ref={chatPanelRef}
                    className={chatExpanded ? CHAT_PANEL_EXPANDED : CHAT_PANEL_COMPACT}
                  >
                    <CourseChat
                      roomId={matrixRoomId}
                      courseTitle={course.title}
                      elementHref={buildCourseChatLink(course)}
                      expanded={chatExpanded}
                      onToggleExpanded={toggleChatExpanded}
                    />
                  </div>
                </PageBlock>
              )}
            </>
          }
        />
      )}

      <NotificationSnackbar
        open={showSuccessSnackbar}
        onClose={() => {
          setShowSuccessSnackbar(false);
          setRegistrationSuccessWaitlist(false);
          setParticipationExitKind(null);
          setCancellationRequested(false);
        }}
        message={getSuccessMessage()}
        duration={4000}
      />
      <NotificationSnackbar
        open={!!withdrawal && !withdrawal.isProblem}
        onClose={() => setWithdrawal(null)}
        message={withdrawal?.message ?? ''}
        duration={8000}
      />
      <ErrorMessageDialog
        open={!!withdrawal?.isProblem}
        onClose={() => setWithdrawal(null)}
        errorMessage={withdrawal?.message ?? ''}
      />
    </div>
  );
};

export default CourseContent;
