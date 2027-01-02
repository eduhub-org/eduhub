import { FC } from 'react';

import { AdminCourseList_Course } from '../../../../queries/__generated__/AdminCourseList';
import AddOnsCard from './AddOnsCard';
import JoinCard from './JoinCard';
import TeamCard from './TeamCard';
import TitleAndImageCard from './TitleAndImageCard';

export interface OrganizationSettingsProps {
  course: AdminCourseList_Course;
  /** The course groups a course can be added to, and which of them are sliders on the homepage. */
  courseGroupOptions: { id: number; name: string; organizationId: number | null }[];
  sliderCourseGroupIds: number[];
}

/**
 * The settings of a course, event or degree that its organization manages. The cards save on their
 * own and know nothing about the page or the table row they are shown in.
 */
const OrganizationSettings: FC<OrganizationSettingsProps> = ({ course, courseGroupOptions, sliderCourseGroupIds }) => (
  <div className="light grid w-full grid-cols-1 items-start gap-4 sm:gap-6 md:grid-cols-2">
    <div className="w-full min-w-0 space-y-4">
      <TitleAndImageCard course={course} />
      <JoinCard course={course} />
    </div>
    <div className="w-full min-w-0 space-y-4">
      <TeamCard course={course} />
      <AddOnsCard
        course={course}
        courseGroupOptions={courseGroupOptions}
        sliderCourseGroupIds={sliderCourseGroupIds}
      />
    </div>
  </div>
);

export default OrganizationSettings;
