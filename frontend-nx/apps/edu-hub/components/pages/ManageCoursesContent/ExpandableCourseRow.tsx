import { FC } from 'react';

import OrganizationSettings, { OrganizationSettingsProps } from './OrganizationSettings';

/** The expanded row of the course list: the organization settings of the course. */
const ExpandableCourseRow: FC<OrganizationSettingsProps> = (props) => (
  <div className="light w-full min-w-0 flex-1 bg-bg-secondary p-4 sm:p-6">
    <OrganizationSettings {...props} />
  </div>
);

export default ExpandableCourseRow;
