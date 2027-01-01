import Link from 'next/link';
import { FC, ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Course_Course_by_pk } from '../../../queries/__generated__/Course';
import { coursePath } from '../../../helpers/coursePath';
import { getBackgroundImage } from '../../../helpers/imageHandling';
import { PageBlock } from '../../common/PageBlock';
import { pagePart } from './coursePageParts';
import { CurrentDegreeCourses } from './DegreeCourses';
import { DescriptionFields } from './DescriptionFields';
import { FundingOrganizations } from './FundingOrganizations';
import { LearningGoals } from './LearningGoals';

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

/** Gap kept between the pinned rail and the viewport edge (Tailwind's `6`). */
const RAIL_GAP_PX = 24;

/**
 * The sticky `top` for the rail. A card that fits the viewport pins to the top;
 * a taller one (a course with several Ticket Tiers and instructors, or a short
 * window) gets a negative offset, so it scrolls with the page until its bottom
 * edge is in view and pins there. An inner scroll box would clip the bottom of
 * the card instead, behind a scrollbar nobody finds.
 */
const useRailStickyTop = () => {
  const [top, setTop] = useState(RAIL_GAP_PX);
  const [rail, setRail] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!rail) return;
    // The window the rail is shown in: in the manage page's preview that is the preview's own.
    const view = rail.ownerDocument.defaultView ?? window;
    const update = () => setTop(Math.min(RAIL_GAP_PX, view.innerHeight - rail.offsetHeight - RAIL_GAP_PX));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    view.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      view.removeEventListener('resize', update);
    };
  }, [rail]);

  return { railRef: useCallback((node: HTMLDivElement | null) => setRail(node), []), railTop: top };
};

interface CoursePageViewProps {
  course: Course_Course_by_pk;
  /** The card with the facts and the registration. */
  rail: ReactNode;
  /** The course's sessions. Not shown for a degree, which lists its courses instead. */
  sessions: ReactNode;
  /** Above the body, e.g. accepting an invitation. */
  beforeBody?: ReactNode;
  /** Between the body and the detail texts: what only participants get. */
  participantSections?: ReactNode;
  /** Between the detail texts and the funding organizations. */
  afterDetails?: ReactNode;
}

/**
 * The course page as it looks, without loading anything about the course or the viewer: everything
 * that does is passed in. The public page (`CourseContent`) and the live preview of the manage page
 * both render this, so the two can't drift apart.
 */
export const CoursePageView: FC<CoursePageViewProps> = ({
  course,
  rail,
  sessions,
  beforeBody,
  participantSections,
  afterDetails,
}) => {
  const tCoursePage = useTranslations('coursePage');
  const { railRef, railTop } = useRailStickyTop();

  const [backgroundImage, setBackgroundImage] = useState<string>('');
  useEffect(() => {
    let current = true;
    getBackgroundImage(course.coverImage ?? null).then((link) => {
      if (current) setBackgroundImage(link);
    });
    return () => {
      current = false;
    };
  }, [course.coverImage]);

  return (
    <div className={SECTION_RHYTHM}>
      <div
        className="h-96 text-white flex justify-start items-end bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `linear-gradient(51.32deg, rgba(0, 0, 0, 0.7) 17.57%, rgba(0, 0, 0, 0) 85.36%), url("${backgroundImage}")`,
        }}
      >
        {/* PageBlock rather than a padding of its own: the title has to sit
            on the same gutter as everything below it at every width. */}
        <div className="max-w-screen-xl mx-auto w-full pb-8">
          <PageBlock>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.05] break-words">{course.title}</h1>
            {course.coverImageCredits && (
              <p className="mt-3 text-xs text-white/70">
                {tCoursePage('cover_image_credits', { credits: course.coverImageCredits })}
              </p>
            )}
          </PageBlock>
        </div>
      </div>
      <div className={`max-w-screen-xl mx-auto w-full ${SECTION_RHYTHM}`}>
        {beforeBody}
        <PageBlock>
          <div className={BODY_GRID}>
            <div
              className="flex min-w-0 flex-col text-white lg:col-start-1 lg:row-start-1"
              {...pagePart('tagline')}
            >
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

            <div ref={railRef} className={RAIL_STICKY} style={{ top: railTop }}>
              {rail}
            </div>

            <div className="min-w-0 text-white space-y-8 lg:col-start-1 lg:row-start-2">
              <LearningGoals learningGoals={course.learningGoals} />
              {course.Program?.type === 'DEGREES' ? (
                <CurrentDegreeCourses degreeCourses={course.DegreeCourses} />
              ) : (
                sessions
              )}
            </div>
          </div>
        </PageBlock>
        {participantSections}
        <DescriptionFields course={course} />
        {afterDetails}
        <FundingOrganizations courseFundingOrganizations={course.CourseFundingOrganizations ?? []} />
      </div>
    </div>
  );
};
