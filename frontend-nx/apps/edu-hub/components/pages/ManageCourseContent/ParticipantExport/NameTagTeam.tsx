import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { FC } from 'react';

import CheckboxSelector from '../../../inputs/CheckboxSelector';
import { fullName, NameTagInstructor } from './nameTags';

interface NameTagTeamProps {
  /** Null while the course is loading. */
  team: NameTagInstructor[] | null;
  /** Instructors among them get their Participant Name Tag instead of a team one. */
  participantUserIds: string[];
  onChange: (instructor: NameTagInstructor, change: Partial<NameTagInstructor>) => void;
}

/** The course's instructors, each with a Name Tag the Organizer can leave out or give another Role Line. */
export const NameTagTeam: FC<NameTagTeamProps> = ({ team, participantUserIds, onChange }) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');

  return (
    <section>
      <h3 className="mb-1 font-medium">{t('team')}</h3>
      <p className="mb-2 text-sm text-label-secondary">{t('team_hint')}</p>
      {team === null ? (
        <p className="text-sm text-label-secondary">{t('loading')}</p>
      ) : team.length === 0 ? (
        <p className="text-sm text-label-secondary">{t('no_instructors')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {team.map((instructor) => {
            const name = fullName(instructor);
            const takesPart = participantUserIds.includes(instructor.userId);
            return (
              <li key={instructor.userId} className="flex flex-wrap items-center gap-2">
                <CheckboxSelector
                  variant="material"
                  label={name}
                  ariaLabel={t('include_instructor', { name })}
                  checked={instructor.included && !takesPart}
                  disabled={takesPart}
                  onValueUpdated={(included: boolean) => onChange(instructor, { included })}
                  suppressFeedback
                  className="min-w-[12rem] flex-1"
                />
                <TextField
                  size="small"
                  label={t('role_line')}
                  value={instructor.roleLine}
                  onChange={(event) => onChange(instructor, { roleLine: event.target.value })}
                  disabled={!instructor.included || takesPart}
                  inputProps={{ 'aria-label': t('role_line_of', { name }) }}
                />
                {takesPart && <p className="w-full text-sm text-label-secondary">{t('team_is_participant')}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
