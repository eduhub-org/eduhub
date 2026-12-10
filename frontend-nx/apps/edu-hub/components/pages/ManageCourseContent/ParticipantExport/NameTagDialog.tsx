import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { FC, FormEvent, useEffect, useState } from 'react';

import { Button } from '../../../common/Button';
import DeleteButton from '../../../common/DeleteButton';
import { DialogShell } from '../../../common/dialogs/DialogShell';
import CheckboxSelector from '../../../inputs/CheckboxSelector';
import RadioSelector from '../../../inputs/RadioSelector';
import {
  browserStorage,
  clearNameTagMemory,
  NameTagMemory,
  readNameTagMemory,
  writeNameTagMemory,
} from './nameTagMemory';
import {
  isNameTagFormatId,
  NAME_TAG_FORMAT_IDS,
  NAME_TAG_FORMATS,
  NameTagExtraPerson,
  NameTagFormatId,
  NameTagInstructor,
  tagsPerPage,
} from './nameTags';

const FORMAT_STORAGE_KEY = 'eduhub.nameTags.format';
const MAX_BLANK_TAGS = 100;

const readStoredFormat = (): NameTagFormatId => {
  try {
    const stored = window.localStorage.getItem(FORMAT_STORAGE_KEY);
    return isNameTagFormatId(stored) ? stored : 'L4785';
  } catch {
    return 'L4785';
  }
};

const storeFormat = (formatId: NameTagFormatId) => {
  try {
    window.localStorage.setItem(FORMAT_STORAGE_KEY, formatId);
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
};

export interface NameTagOptions {
  formatId: NameTagFormatId;
  startPosition: number;
  instructors: NameTagInstructor[];
  extraPeople: NameTagExtraPerson[];
  blankCount: number;
}

/** A course instructor as the export query loads them. */
export interface NameTagCourseInstructor {
  userId: string;
  firstName: string;
  lastName: string;
}

interface NameTagDialogProps {
  open: boolean;
  courseId: number;
  /** Null while the course is loading. */
  instructors: NameTagCourseInstructor[] | null;
  downloading: boolean;
  onClose: () => void;
  onDownload: (options: NameTagOptions) => void;
}

const EMPTY_PERSON: NameTagExtraPerson = { firstName: '', lastName: '', roleLine: '' };

/**
 * Lets the Organizer pick the sheet format and, on label sheets, the first
 * free label, and add Name Tags for the course team, Extra People and
 * walk-ins. Team changes and Extra People are remembered in this browser per
 * course.
 */
export const NameTagDialog: FC<NameTagDialogProps> = ({
  open,
  courseId,
  instructors,
  downloading,
  onClose,
  onDownload,
}) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');
  const tCommon = useTranslations('common');

  const [formatId, setFormatId] = useState<NameTagFormatId>('L4785');
  const [startPosition, setStartPosition] = useState(1);
  const [memory, setMemory] = useState<NameTagMemory>({ extraPeople: [], instructors: {} });
  const [newPerson, setNewPerson] = useState<NameTagExtraPerson>(EMPTY_PERSON);
  const [blankCount, setBlankCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    setFormatId(readStoredFormat());
    setStartPosition(1);
    setMemory(readNameTagMemory(browserStorage(), courseId));
    setNewPerson(EMPTY_PERSON);
    setBlankCount(0);
  }, [open, courseId]);

  const format = NAME_TAG_FORMATS[formatId];
  const defaultRoleLine = t('default_role_line');

  const remember = (next: NameTagMemory) => {
    setMemory(next);
    writeNameTagMemory(browserStorage(), courseId, next);
  };

  const team: NameTagInstructor[] = (instructors ?? []).map((instructor) => ({
    ...instructor,
    roleLine: defaultRoleLine,
    included: true,
    ...memory.instructors[instructor.userId],
  }));

  const changeInstructor = (instructor: NameTagInstructor, change: Partial<NameTagInstructor>) => {
    const { roleLine, included } = { ...instructor, ...change };
    remember({ ...memory, instructors: { ...memory.instructors, [instructor.userId]: { roleLine, included } } });
  };

  const canAddPerson = `${newPerson.firstName}${newPerson.lastName}`.trim() !== '';

  const addPerson = (event: FormEvent) => {
    event.preventDefault();
    if (!canAddPerson) return;
    const trimmed = {
      firstName: newPerson.firstName.trim(),
      lastName: newPerson.lastName.trim(),
      roleLine: newPerson.roleLine.trim(),
    };
    remember({ ...memory, extraPeople: [...memory.extraPeople, trimmed] });
    setNewPerson(EMPTY_PERSON);
  };

  const removePerson = (index: number) =>
    remember({ ...memory, extraPeople: memory.extraPeople.filter((_, i) => i !== index) });

  const clearMemory = () => {
    clearNameTagMemory(browserStorage(), courseId);
    setMemory({ extraPeople: [], instructors: {} });
  };

  const hasMemory = memory.extraPeople.length > 0 || Object.keys(memory.instructors).length > 0;

  const handleDownload = () => {
    storeFormat(formatId);
    onDownload({
      formatId,
      startPosition: format.labelSheet ? startPosition : 1,
      instructors: team,
      extraPeople: memory.extraPeople,
      blankCount,
    });
  };

  return (
    <DialogShell
      open={open}
      onClose={onClose}
      title={t('title')}
      actions={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{tCommon('cancel')}</Button>
          <Button filled onClick={handleDownload} disabled={downloading || instructors === null}>
            {downloading ? t('downloading') : t('download')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        <section>
          <h3 className="mb-2 font-medium">{t('format')}</h3>
          <RadioSelector
            value={formatId}
            onValueChange={(value) => isNameTagFormatId(value) && setFormatId(value)}
            options={NAME_TAG_FORMAT_IDS.map((id) => ({
              value: id,
              label: t(`formats.${id}.label`),
              description: t(`formats.${id}.description`),
            }))}
          />
        </section>

        {format.labelSheet && (
          <section>
            <h3 className="mb-1 font-medium" id="name-tag-start-position">
              {t('start_position')}
            </h3>
            <p className="mb-2 text-sm text-gray-600">{t('start_position_hint')}</p>
            <div
              role="group"
              aria-labelledby="name-tag-start-position"
              className="grid w-40 gap-1"
              style={{ gridTemplateColumns: `repeat(${format.columns}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: tagsPerPage(format) }, (_, index) => index + 1).map((position) => {
                const selected = position === startPosition;
                const skipped = position < startPosition;
                return (
                  <button
                    key={position}
                    type="button"
                    onClick={() => setStartPosition(position)}
                    aria-pressed={selected}
                    aria-label={t('position', { position })}
                    className={`h-8 rounded border text-sm transition-colors ${
                      selected
                        ? 'border-black bg-black text-white'
                        : skipped
                          ? 'border-dashed border-gray-300 text-gray-300'
                          : 'border-gray-400 hover:bg-gray-100'
                    }`}
                  >
                    {position}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-1 font-medium">{t('team')}</h3>
          <p className="mb-2 text-sm text-gray-600">{t('team_hint')}</p>
          {instructors === null ? (
            <p className="text-sm text-gray-600">{t('loading')}</p>
          ) : team.length === 0 ? (
            <p className="text-sm text-gray-600">{t('no_instructors')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {team.map((instructor) => {
                const name = `${instructor.firstName} ${instructor.lastName}`.trim();
                return (
                  <li key={instructor.userId} className="flex flex-wrap items-center gap-2">
                    <CheckboxSelector
                      variant="material"
                      label={name}
                      ariaLabel={t('include_instructor', { name })}
                      checked={instructor.included}
                      onValueUpdated={(included: boolean) => changeInstructor(instructor, { included })}
                      suppressFeedback
                      className="min-w-[12rem] flex-1"
                    />
                    <TextField
                      size="small"
                      label={t('role_line')}
                      value={instructor.roleLine}
                      onChange={(event) => changeInstructor(instructor, { roleLine: event.target.value })}
                      disabled={!instructor.included}
                      inputProps={{ 'aria-label': t('role_line_of', { name }) }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-1 font-medium">{t('extra_people')}</h3>
          <p className="mb-2 text-sm text-gray-600">{t('extra_people_hint')}</p>
          {memory.extraPeople.length > 0 && (
            <ul className="mb-2 flex flex-col">
              {memory.extraPeople.map((person, index) => {
                const name = `${person.firstName} ${person.lastName}`.trim();
                return (
                  <li key={`${name}-${index}`} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {name}
                      {person.roleLine && <span className="text-gray-600"> · {person.roleLine}</span>}
                    </span>
                    <DeleteButton
                      handleDelete={() => removePerson(index)}
                      ariaLabel={t('remove_extra_person', { name })}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <form onSubmit={addPerson} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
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
            <Button type="submit" disabled={!canAddPerson}>
              {t('add_extra_person')}
            </Button>
          </form>
        </section>

        <section>
          <TextField
            size="small"
            type="number"
            label={t('blank_count')}
            helperText={t('blank_count_hint')}
            value={blankCount}
            onChange={(event) =>
              setBlankCount(Math.min(Math.max(Math.floor(Number(event.target.value)) || 0, 0), MAX_BLANK_TAGS))
            }
            inputProps={{ min: 0, max: MAX_BLANK_TAGS }}
          />
        </section>

        {hasMemory && (
          <div>
            <Button onClick={clearMemory}>{t('clear')}</Button>
            <p className="mt-1 text-sm text-gray-600">{t('clear_hint')}</p>
          </div>
        )}
      </div>
    </DialogShell>
  );
};
