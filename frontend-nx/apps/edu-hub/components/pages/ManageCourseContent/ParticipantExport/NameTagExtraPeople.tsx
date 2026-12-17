import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { FC, FormEvent, useState } from 'react';

import { Button } from '../../../common/Button';
import DeleteButton from '../../../common/DeleteButton';
import { fullName, NameTagExtraPerson } from './nameTags';

const EMPTY_PERSON: NameTagExtraPerson = { firstName: '', lastName: '', roleLine: '' };

interface NameTagExtraPeopleProps {
  people: NameTagExtraPerson[];
  /** What happened to the last Extra Person enrolled, if anything. */
  notice: string | null;
  onAdd: (person: NameTagExtraPerson) => void;
  onRemove: (index: number) => void;
  /** Null offers no enrollment. */
  onEnroll: ((index: number) => void) | null;
}

/** The Extra People list and the form to add one; each can be removed or, where allowed, enrolled. */
export const NameTagExtraPeople: FC<NameTagExtraPeopleProps> = ({ people, notice, onAdd, onRemove, onEnroll }) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');
  const [newPerson, setNewPerson] = useState<NameTagExtraPerson>(EMPTY_PERSON);

  const canAdd = fullName(newPerson) !== '';

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    onAdd({
      firstName: newPerson.firstName.trim(),
      lastName: newPerson.lastName.trim(),
      roleLine: newPerson.roleLine.trim(),
    });
    setNewPerson(EMPTY_PERSON);
  };

  return (
    <section>
      <h3 className="mb-1 font-medium" id="name-tag-extra-people">
        {t('extra_people')}
      </h3>
      <p className="mb-2 text-sm text-label-secondary">{t('extra_people_hint')}</p>
      {notice && (
        <p className="mb-2 text-sm text-label-primary" role="status">
          {notice}
        </p>
      )}
      {people.length > 0 && (
        <ul className="mb-2 flex flex-col" aria-labelledby="name-tag-extra-people">
          {people.map((person, index) => {
            const name = fullName(person);
            return (
              <li key={`${name}-${index}`} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {name}
                  {person.roleLine && <span className="text-label-secondary"> · {person.roleLine}</span>}
                </span>
                <span className="flex items-center gap-1">
                  {onEnroll && (
                    <Button onClick={() => onEnroll(index)} aria-label={t('enroll_extra_person', { name })}>
                      {t('enroll')}
                    </Button>
                  )}
                  <DeleteButton handleDelete={() => onRemove(index)} ariaLabel={t('remove_extra_person', { name })} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <TextField
          size="small"
          label={t('first_name')}
          value={newPerson.firstName}
          onChange={(event) => setNewPerson({ ...newPerson, firstName: event.target.value })}
        />
        <TextField
          size="small"
          label={t('last_name')}
          value={newPerson.lastName}
          onChange={(event) => setNewPerson({ ...newPerson, lastName: event.target.value })}
        />
        <TextField
          size="small"
          label={t('extra_role_line')}
          value={newPerson.roleLine}
          onChange={(event) => setNewPerson({ ...newPerson, roleLine: event.target.value })}
        />
        <Button type="submit" disabled={!canAdd}>
          {t('add_extra_person')}
        </Button>
      </form>
    </section>
  );
};
