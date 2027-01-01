import { FC, memo, useMemo } from 'react';

import { mergeSessions } from '../../../../helpers/programSessions';
import { Course_Course_by_pk } from '../../../../queries/__generated__/Course';
import CourseProjectsSection from '../../../common/TileSlider/CourseProjectsSection';
import { CoursePageView } from '../../CourseContent/CoursePageView';
import { RegistrationOffer } from '../../CourseContent/Registration/RegistrationOffer';
import { RegistrationRailView } from '../../CourseContent/RegistrationRail';
import { useSessionAddressMap } from '../../CourseContent/sessionLocations';
import { SessionsView } from '../../CourseContent/Sessions';

const doNothing = () => undefined;

/**
 * The public page of a course as a visitor without an account sees it, fed with a course that may not
 * be saved yet. Made of the page's own components; nothing that registers, applies or buys is among
 * them, so its buttons have nothing to do.
 */
export const CoursePagePreview: FC<{ course: Course_Course_by_pk }> = memo(({ course }) => {
  const sessions = useMemo(
    () => mergeSessions(course.Sessions, course.Program?.Sessions),
    [course.Sessions, course.Program?.Sessions]
  );
  const addressMap = useSessionAddressMap(sessions);

  return (
    <CoursePageView
      course={course}
      rail={
        <RegistrationRailView
          course={course}
          registration={
            <RegistrationOffer
              course={course}
              isLoggedIn={false}
              onRegister={doNothing}
              onRegisterAsGuest={doNothing}
            />
          }
          onExportICal={course.title && sessions.length > 0 ? doNothing : null}
          onShare={doNothing}
        />
      }
      sessions={
        <SessionsView
          sessions={course.Sessions}
          programSessions={course.Program?.Sessions}
          programTitle={course.Program?.title}
          courseLocations={course.CourseLocations}
          isLoggedInParticipant={false}
          canSeeOnlineLink={false}
          addressMap={addressMap}
          isEvent={course.Program?.type === 'EVENTS'}
          hideSessionDescriptions={course.sourceSessionId != null}
        />
      }
      afterDetails={<CourseProjectsSection courseId={course.id} />}
    />
  );
});
CoursePagePreview.displayName = 'CoursePagePreview';
