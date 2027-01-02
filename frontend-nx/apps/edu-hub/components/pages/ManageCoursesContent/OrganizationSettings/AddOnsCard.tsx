import { FC } from 'react';
import { useTranslations } from 'next-intl';

import { isKnownCourseGroupOptionTitle } from '../../../../helpers/courseGroupOptions';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { DEGREE_COURSES, DELETE_COURSE_DEGREE_TAG, INSERT_COURSE_DEGREE_TAG } from '../../../../queries/courseDegree';
import { DELETE_COURSE_GROUP_TAG, INSERT_COURSE_GROUP_TAG } from '../../../../queries/courseGroup';
import { DegreeCourses } from '../../../../queries/__generated__/DegreeCourses';
import { ProgramType } from '../../../../types/enums';
import { CourseRegistrationType_enum } from '../../../../__generated__/globalTypes';
import Card from '../../../common/Card';
import AddOn from '../AddOn';
import CertificatesSection from '../CertificatesSection';
import CourseEmailTemplatesSection from '../CourseEmailTemplatesSection';
import useSaveCourse from '../useSaveCourse';
import ChatAddOn from './ChatAddOn';
import CourseSeriesAddOn from './CourseSeriesAddOn';
import DegreeRequirementsAddOn from './DegreeRequirementsAddOn';
import FundingAddOn from './FundingAddOn';
import TagsAddOn from './TagsAddOn';
import { managesLinksOf } from '../copyableLinks';
import useOrgAdminGrants from '../useOrgAdminGrants';
import type { OrganizationSettingsProps } from '.';

type LinkTag = OrganizationSettingsProps['courseGroupOptions'][number];

/** The advanced settings, each behind a switch. Which ones there are depends on the kind of course. */
const AddOnsCard: FC<OrganizationSettingsProps> = ({ course, courseGroupOptions, sliderCourseGroupIds }) => {
  const t = useTranslations();
  const saveCourse = useSaveCourse(course.id);

  const isEventCourse = course.Program?.type === ProgramType.EVENTS;
  // A "degree" is a course inside a DEGREES program; only such a course carries
  // completion thresholds for its degree certificate.
  const isDegreeCourse = course.Program?.type === ProgramType.DEGREES;
  const { data: degreeCoursesData } = useRoleQuery<DegreeCourses>(DEGREE_COURSES, { skip: isDegreeCourse });

  // Opt-in per event, because it opens the only unauthenticated write path in the application.
  // Mirrors the guards in functions/callNodeFunction/registerGuestForCourse: the backend rejects
  // guest registration for anything but standalone events registered directly.
  const supportsGuestRegistration =
    isEventCourse &&
    (course.registrationType === CourseRegistrationType_enum.DIRECT_CONFIRMATION ||
      course.registrationType === CourseRegistrationType_enum.DIRECT_WITH_INPUT);

  // Org Admins only get the degrees and groups they may link, in the lists and for removing.
  const { grants, loadFailed } = useOrgAdminGrants();
  const maySetDegree = ({ organizationId }: LinkTag) =>
    grants !== undefined && managesLinksOf(organizationId, grants, ProgramType.DEGREES);
  const maySetGroup = ({ organizationId }: LinkTag) =>
    grants !== undefined && managesLinksOf(organizationId, grants, course.Program?.type as ProgramType);

  const courseDegrees: LinkTag[] = course.CourseDegrees.map(({ degreeCourseId, DegreeCourse }) => ({
    id: degreeCourseId,
    // Null when the Org Admin can't see the degree, e.g. another organization's draft.
    name: DegreeCourse?.title ?? t('manageCourses.copy_left_out_dialog.hidden'),
    organizationId: DegreeCourse?.Program?.organizationId ?? null,
  }));
  const degreeOptions: LinkTag[] = (degreeCoursesData?.Course ?? []).map(({ id, title, Program }) => ({
    id,
    name: title,
    organizationId: Program?.organizationId ?? null,
  }));
  // A group tied to a program type holds its courses on its own. An old link to one changes nothing,
  // so it must not lock the add-on for an Org Admin.
  const courseGroups: LinkTag[] = course.CourseGroups.filter(
    ({ CourseGroupOption }) => grants === null || !CourseGroupOption.programType
  ).map(({ CourseGroupOption: { id, title, organizationId } }) => ({
    id,
    name: isKnownCourseGroupOptionTitle(title) ? t(`common.course_group_options.${title}`) : title ?? '—',
    organizationId,
  }));
  const namesOf = (tags: { name: string }[]) => ({ names: tags.map((tag) => tag.name).join(', ') });
  const linkProps = (links: LinkTag[], options: LinkTag[], maySet: (tag: LinkTag) => boolean) => ({
    values: links.filter(maySet),
    options: options.filter(maySet),
    lockedNames: links.filter((link) => !maySet(link)).map(({ name }) => name),
  });
  // Waits for the grants, as the tag selector keeps the tags it starts with. Left out when an Org
  // Admin has nothing to choose and nothing is chosen.
  const isOffered = (links: LinkTag[], options: LinkTag[], maySet: (tag: LinkTag) => boolean) =>
    grants !== undefined && (grants === null || links.length > 0 || options.some(maySet));

  return (
    <section aria-label={t('manageCourses.add_ons.title')}>
      <Card title={t('manageCourses.add_ons.title')} description={t('manageCourses.add_ons.help_text')}>
        {loadFailed && (
          <p role="alert" className="text-sm text-error">
            {t('manageCourses.add_ons.load_failed')}
          </p>
        )}
        {supportsGuestRegistration && (
          <AddOn
            label={t('manageCourse.guest_registration.label')}
            description={t('manageCourse.guest_registration.help_text')}
            inUse={Boolean(course.guestRegistrationEnabled)}
            onSwitchOn={() => saveCourse({ guestRegistrationEnabled: true })}
            onSwitchOff={() => saveCourse({ guestRegistrationEnabled: false })}
          />
        )}

        {/* Hidden for a degree: the flags are forced by a trigger (achievement possible, attendance
            not), a degree is not assigned to another degree and has no sessions to miss. */}
        {!isDegreeCourse && (
          <>
            <CertificatesSection
              course={course}
              isEventCourse={isEventCourse}
              onSetAttendanceCertificatePossible={(_course, isPossible) =>
                saveCourse({ attendanceCertificatePossible: isPossible })
              }
              onSetAchievementCertificatePossible={(_course, isPossible) =>
                saveCourse({ achievementCertificatePossible: isPossible })
              }
            />
            {isOffered(courseDegrees, degreeOptions, maySetDegree) && (
              <TagsAddOn
                label={t('manageCourses.course_degree_title.label')}
                description={t('manageCourses.add_ons.description.degrees')}
                placeholder={t('manageCourses.course_degree_title.placeholder')}
                discardQuestion={t('manageCourses.add_ons.discard.degrees', namesOf(courseDegrees))}
                itemId={course.id}
                {...linkProps(courseDegrees, degreeOptions, maySetDegree)}
                insertValueMutation={INSERT_COURSE_DEGREE_TAG}
                deleteValueMutation={DELETE_COURSE_DEGREE_TAG}
              />
            )}
          </>
        )}
        {isDegreeCourse && <DegreeRequirementsAddOn course={course} />}

        <ChatAddOn course={course} />
        <CourseEmailTemplatesSection course={course} />

        {isOffered(courseGroups, courseGroupOptions, maySetGroup) && (
          <TagsAddOn
            label={t('manageCourses.course_group.label')}
            description={t('manageCourses.add_ons.description.groups')}
            hint={t('manageCourses.course_group.help_text')}
            placeholder={t('manageCourses.course_group.placeholder')}
            discardQuestion={t('manageCourses.add_ons.discard.groups', namesOf(courseGroups))}
            itemId={course.id}
            {...linkProps(courseGroups, courseGroupOptions, maySetGroup)}
            markedOptionIds={sliderCourseGroupIds}
            markLabel={t('manageCourses.course_group.slider_badge')}
            insertValueMutation={INSERT_COURSE_GROUP_TAG}
            deleteValueMutation={DELETE_COURSE_GROUP_TAG}
          />
        )}
        <CourseSeriesAddOn course={course} />
        <FundingAddOn course={course} />
      </Card>
    </section>
  );
};

export default AddOnsCard;
