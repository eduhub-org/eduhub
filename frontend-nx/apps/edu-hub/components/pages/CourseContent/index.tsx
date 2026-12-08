import Link from 'next/link';
import dynamic from 'next/dynamic';
import { FC, useState, useEffect, useCallback } from 'react';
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
import { DescriptionFields } from './DescriptionFields';
import { FundingOrganizations } from './FundingOrganizations';
import CourseProjectsSection from '../../common/TileSlider/CourseProjectsSection';
import { RegistrationRail } from './RegistrationRail';
import { buildCourseChatLink } from './Registration/RegistrationStatus';
import { LearningGoals } from './LearningGoals';
import { Sessions } from './Sessions';
import { CourseParticipants } from './CourseParticipants';
import { CompletedDegreeCourses, CurrentDegreeCourses } from './DegreeCourses';
import PricingSummary from '../../common/PricingSummary';
import { ParticipationExitKind, ParticipationExitOutcome } from './Registration/participationExit';
import { getRegistrationTypeConfig } from './Registration/types';
import { getBackgroundImage } from '../../../helpers/imageHandling';
import { Attendances } from './Attendances';
import { CertificateDownload } from '../../common/CertificateDownload';
import Projects from './Projects';
import {
  resolveEffectiveCourseProjectSubmissionDeadline,
  getCourseProjectSubmissionDefaultSource,
  submissionDeadlineToIsoString,
} from './Projects/projectEffectiveSubmissionDeadline';
import { useIsCourseWithEnrollment } from '../../../hooks/course';
import { coursePath } from '../../../helpers/coursePath';
import NotificationSnackbar from '../../common/dialogs/NotificationSnackbar';
import { useDeclareParticipantPreview } from '../../../contexts/ParticipantPreviewContext';
import { useViewAs } from '../../../hooks/viewAs';
import { useAppSettings } from '../../../contexts/AppSettingsContext';

// Browser only: it reads the Matrix session from localStorage and runs a sync
// loop, and keeps matrix-js-sdk out of the server bundle.
const CourseChat = dynamic(() => import('./CourseChat'), { ssr: false });

/**
 * Page rhythm. Every vertical gap on this page comes from one of these, so a gap
 * reads as a decision rather than an accident:
 *
 *   section  space-y-16 lg:space-y-24   between top-level sections
 *   block    space-y-8                  heading -> content, sibling blocks
 *   item     space-y-4                  rows within a list
 *   gutter   PageBlock (mx-6 xl:mx-0)   the one page inset, hero title included
 */
const SECTION_RHYTHM = 'flex flex-col space-y-16 lg:space-y-24';

/**
 * The two-column body, as a grid rather than a flex row.
 *
 * The rail spans both rows on the right, so it can travel the whole height of
 * the tagline and the agenda together while `sticky` keeps it in view. Grid
 * also lets the source order be tagline -> rail -> content, which is what we
 * want stacked (and for a screen reader: facts before the detail that expands
 * them) without any of the three moving on desktop.
 */
const BODY_GRID = 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-x-6 gap-y-12 lg:gap-y-8';

/**
 * Pinned beside the content on wide screens. `self-start` is what gives sticky
 * room to work - a stretched grid item is already as tall as its area and has
 * nowhere to travel. The `top` offset comes from `useRailStickyTop`.
 */
const RAIL_STICKY = 'lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-start lg:sticky';

/**
 * With the course chat, the chat takes the right-hand column from md up (a
 * fixed panel that stays in view while the course scrolls), so the course body
 * runs in one column with the registration card at its top. On phones the
 * course and the chat are two tabs.
 */
const BODY_GRID_WITH_CHAT = 'grid grid-cols-1 gap-y-12';
const CHAT_COLUMN = 'md:sticky md:top-6 md:w-[380px] lg:w-[440px] md:shrink-0';
const CHAT_PANEL_HEIGHT = 'h-[calc(100dvh-11rem)] min-h-[26rem] md:h-[calc(100vh-3rem)] md:max-h-[56rem]';

type CourseTab = 'course' | 'chat';

/** Gap kept between the pinned rail and the viewport edge (Tailwind's `6`). */
const RAIL_GAP_PX = 24;

/**
 * The sticky `top` for the rail. A card that fits the viewport pins to the top;
 * a taller one (a paid course with add-ons and several instructors, or a short
 * window) gets a negative offset, so it scrolls with the page until its bottom
 * edge is in view and pins there. An inner scroll box would clip the bottom of
 * the card instead, behind a scrollbar nobody finds.
 */
const useRailStickyTop = () => {
  const [top, setTop] = useState(RAIL_GAP_PX);
  const [rail, setRail] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!rail) return;
    const update = () => setTop(Math.min(RAIL_GAP_PX, window.innerHeight - rail.offsetHeight - RAIL_GAP_PX));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [rail]);

  return { railRef: useCallback((node: HTMLDivElement | null) => setRail(node), []), railTop: top };
};

const CourseContent: FC<{ id: number }> = ({ id }) => {
  const t = useTranslations('course');
  const tCoursePage = useTranslations('coursePage');
  const tCommon = useTranslations('common');
  const tChat = useTranslations('matrixChat');
  const isLoggedIn = useIsLoggedIn();
  const userId = useUserId();
  const { asPlainUser } = useViewAs();
  const { matrixChatEnabled } = useAppSettings();
  const [resetValues, setResetValues] = useState<boolean | null>(null);
  const [showSuccessSnackbar, setShowSuccessSnackbar] = useState(false);
  const { railRef, railTop } = useRailStickyTop();
  const [courseTab, setCourseTab] = useState<CourseTab>('course');
  const [chatUnread, setChatUnread] = useState(0);
  const [registrationSuccessWaitlist, setRegistrationSuccessWaitlist] = useState(false);
  const [participationExitKind, setParticipationExitKind] = useState<ParticipationExitKind | null>(null);
  const [cancellationRequested, setCancellationRequested] = useState(false);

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
      // invitation to a paid course is accepted by paying instead (the rail's "pay now").
      const courseEnrollment = getCourseEnrollment(data?.Course_by_pk, userId ?? '');
      const enrollmentStatus = courseEnrollment?.status;
      const registrationType = data?.Course_by_pk?.registrationType;
      if (
        enrollmentStatus === CourseEnrollmentStatus_enum.INVITED &&
        !getRegistrationTypeConfig(registrationType || CourseRegistrationType_enum.APPROVAL_WITH_INPUT).requiresPayment &&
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

  const [backgroundImage, setBackgroundImage] = useState<string>('');
  // Use useEffect to call getBackgroundImage
  useEffect(() => {
    const fetchBackgroundImage = async () => {
      const baseLink = course?.coverImage ?? null;
      const optimalImageLink = await getBackgroundImage(baseLink);
      setBackgroundImage(optimalImageLink);
    };

    fetchBackgroundImage();
  }, [course?.coverImage]);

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

  // Check if registration requires payment
  const registrationConfig = course.registrationType 
    ? getRegistrationTypeConfig(course.registrationType)
    : null;
  const requiresPayment = registrationConfig?.requiresPayment ?? false;

  // Map CourseAddonMappings to AddonItem format for PricingSummary
  const addonItems = course.CourseAddonMappings?.map((mapping) => ({
    id: mapping.id,
    description: mapping.description,
    validatedPrice: mapping.validatedPrice,
    currency: mapping.currency || course.currency || 'EUR',
  })) || [];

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
    matrixChatEnabled &&
    isLoggedIn &&
    !asPlainUser &&
    !!matrixRoomId &&
    (canSeeParticipants || isCourseInstructor);

  return (
    <div>
      {getCoursesAuthorizedLoading || getCoursesUnauthorizedLoading ? (
        <CircularProgress />
      ) : (
        <div className={SECTION_RHYTHM}>
          <div
            className="h-96 text-white flex justify-start items-end bg-cover bg-center bg-no-repeat"
              style={
                {
                  backgroundImage: `linear-gradient(51.32deg, rgba(0, 0, 0, 0.7) 17.57%, rgba(0, 0, 0, 0) 85.36%), url("${backgroundImage}")`,
                } as React.CSSProperties
              }
            >
              {/* PageBlock rather than a padding of its own: the title has to sit
                  on the same gutter as everything below it at every width. */}
              <div className="max-w-screen-xl mx-auto w-full pb-8">
                <PageBlock>
                  <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.05] break-words">
                    {course.title}
                  </h1>
                  {course.coverImageCredits && (
                    <p className="mt-3 text-xs text-white/70">
                      {tCoursePage('cover_image_credits', { credits: course.coverImageCredits })}
                    </p>
                  )}
                </PageBlock>
              </div>
            </div>
            {showCourseChat && (
              <div role="tablist" aria-label={tChat('tabs_label')} className="-mt-8 flex gap-6 border-b border-border-primary px-6 md:hidden">
                {(['course', 'chat'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`course-tab-${tab}`}
                    aria-selected={courseTab === tab}
                    aria-controls={`course-tabpanel-${tab}`}
                    onClick={() => setCourseTab(tab)}
                    className={`-mb-px inline-flex items-center gap-2 border-b-2 py-3 text-base font-semibold ${
                      courseTab === tab ? 'border-brand text-label-primary' : 'border-transparent text-label-secondary'
                    }`}
                  >
                    {tChat(tab === 'course' ? 'tab_course' : 'tab_chat')}
                    {tab === 'chat' && chatUnread > 0 && (
                      <span className="rounded-full bg-brand px-2 py-0.5 text-xs text-white">{chatUnread}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
            <div
              className={`max-w-screen-xl mx-auto w-full ${
                showCourseChat ? 'max-md:!mt-4 md:flex md:items-start md:gap-8 md:pr-6 xl:pr-0' : ''
              }`}
            >
            <div
              id="course-tabpanel-course"
              role={showCourseChat ? 'tabpanel' : undefined}
              aria-labelledby={showCourseChat ? 'course-tab-course' : undefined}
              className={`min-w-0 flex-1 ${SECTION_RHYTHM} ${
                showCourseChat && courseTab === 'chat' ? '!hidden md:!flex' : ''
              }`}
            >
              {isLoggedIn && resetValues && enrollmentId != null && (
                <Onboarding
                  course={course}
                  enrollmentId={enrollmentId}
                  refetchCourse={refetchCourse}
                  setResetValues={setResetValues}
                />
              )}
              <PageBlock>
                <div className={showCourseChat ? BODY_GRID_WITH_CHAT : BODY_GRID}>
                  <div className="flex min-w-0 flex-col text-white lg:col-start-1 lg:row-start-1">
                    <span className="text-xl sm:text-2xl leading-snug">{course.tagline}</span>
                    {/* An event opened from a session of a course points back to that course. */}
                    {course.SourceSession?.Course?.published && (
                      <span className="mt-3 text-sm sm:text-base">
                        {tCoursePage('part_of_course', { course: course.SourceSession.Course.title })}{' '}
                        <Link href={coursePath(course.SourceSession.Course.id)} className="underline font-semibold">
                          {tCoursePage('to_course')}
                        </Link>
                      </span>
                    )}
                  </div>

                  <div
                    ref={showCourseChat ? undefined : railRef}
                    className={showCourseChat ? 'max-w-xl' : RAIL_STICKY}
                    style={showCourseChat ? undefined : { top: railTop }}
                  >
                    <RegistrationRail
                      course={course}
                      courseEnrollment={courseEnrollment ?? undefined}
                      isLoggedInParticipant={isLoggedInParticipant}
                      onRegistrationSuccess={handleRegistrationSuccess}
                      onParticipationExit={handleParticipationExit}
                      onCancellationRequested={handleCancellationRequested}
                    />
                  </div>

                  <div className={`min-w-0 text-white space-y-8 ${showCourseChat ? '' : 'lg:col-start-1 lg:row-start-2'}`}>
                    <LearningGoals learningGoals={course.learningGoals} />
                    {!isDegreeCourse ? (
                      <Sessions
                        sessions={course.Sessions}
                        programSessions={course.Program?.Sessions}
                        programTitle={course.Program?.title}
                        courseLocations={course.CourseLocations}
                        isLoggedInParticipant={isLoggedInParticipant}
                        isEvent={isEventCourse}
                        hideSessionDescriptions={course.sourceSessionId != null}
                      />
                    ) : (
                      <CurrentDegreeCourses degreeCourses={course.DegreeCourses} />
                    )}
                    {!!(requiresPayment && (course.basePrice || course.basePrice === 0 || course.basePrice === null || addonItems.length > 0)) && (
                      <div>
                        <span className="text-3xl font-semibold block mb-6">{tCoursePage('pricing_section_title')}</span>
                        <PricingSummary
                          basePrice={course.basePrice || 0}
                          currency={course.currency || 'EUR'}
                          addons={addonItems}
                          showStripeStatus={false}
                          showTotal={false}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </PageBlock>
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
              <DescriptionFields course={course} />
              <FundingOrganizations courseFundingOrganizations={course.CourseFundingOrganizations ?? []} />
              <CourseProjectsSection courseId={id} />
            </div>
            {showCourseChat && (
              <div
                id="course-tabpanel-chat"
                role="tabpanel"
                aria-labelledby="course-tab-chat"
                className={`${CHAT_COLUMN} ${CHAT_PANEL_HEIGHT} mx-4 md:mx-0 ${
                  courseTab === 'chat' ? '' : 'hidden md:block'
                }`}
              >
                <CourseChat
                  roomId={matrixRoomId}
                  courseTitle={course.title}
                  elementHref={buildCourseChatLink(course)}
                  onUnreadChange={setChatUnread}
                />
              </div>
            )}
            </div>
        </div>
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
    </div>
  );
};

export default CourseContent;
