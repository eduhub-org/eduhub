import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { FC, useEffect, useState } from 'react';

import { Button } from '../../../common/Button';
import { DialogShell } from '../../../common/dialogs/DialogShell';
import RadioSelector from '../../../inputs/RadioSelector';
import { EnrollGuestForCourse_enrollGuestForCourse } from '../../../../queries/__generated__/EnrollGuestForCourse';
import { AddParticipantsForm, AddParticipantsSettings } from '../ApplicationsTab/AddParticipantsForm';
import { guestResultKey } from '../EnrollGuestForm';
import {
  browserStorage,
  clearNameTagMemory,
  emptyNameTagMemory,
  NameTagMemory,
  readNameTagFormat,
  readNameTagMemory,
  writeNameTagFormat,
  writeNameTagMemory,
} from './nameTagMemory';
import {
  fullName,
  isNameTagFormatId,
  NAME_TAG_FORMAT_IDS,
  NAME_TAG_FORMATS,
  NameTagExtraPerson,
  NameTagFormatId,
  NameTagInstructor,
} from './nameTags';
import { NameTagExtraPeople } from './NameTagExtraPeople';
import { NameTagStartPosition } from './NameTagStartPosition';
import { NameTagTeam } from './NameTagTeam';

const MAX_BLANK_TAGS = 100;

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
  /** Who takes part: an instructor among them gets their Participant Name Tag instead. */
  participantUserIds?: string[];
  downloading: boolean;
  onClose: () => void;
  onDownload: (options: NameTagOptions) => void;
  /** Lets the Organizer enroll Extra People as Participants; null offers no enrollment. */
  addParticipants?: AddParticipantsSettings | null;
  /** Called after someone was enrolled, so their Participant Name Tag can be loaded. */
  onEnrolled?: () => void;
}

/**
 * Lets the Organizer pick the sheet format and, on label sheets, the first
 * free label, and add Name Tags for the course team, Extra People and
 * walk-ins. Team changes and Extra People are remembered in this browser per
 * course. An Extra Person can be enrolled as a Participant through the
 * add-participants form; they then leave the Extra People and get their Name
 * Tag as a Participant, so nobody gets two.
 */
export const NameTagDialog: FC<NameTagDialogProps> = ({
  open,
  courseId,
  instructors,
  participantUserIds = [],
  downloading,
  onClose,
  onDownload,
  addParticipants = null,
  onEnrolled,
}) => {
  const t = useTranslations('manageCourse.participant_export.name_tag_dialog');
  const tGuest = useTranslations('manageCourse.enroll_guest');
  const tCommon = useTranslations('common');

  const [formatId, setFormatId] = useState<NameTagFormatId>('L4785');
  const [startPosition, setStartPosition] = useState(1);
  const [memory, setMemory] = useState<NameTagMemory>(emptyNameTagMemory);
  const [blankCount, setBlankCount] = useState(0);
  /** The Extra Person being enrolled. */
  const [enrolling, setEnrolling] = useState<NameTagExtraPerson | null>(null);
  const [enrolledNotice, setEnrolledNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormatId(readNameTagFormat(browserStorage()));
    setStartPosition(1);
    setMemory(readNameTagMemory(browserStorage(), courseId));
    setBlankCount(0);
    setEnrolling(null);
    setEnrolledNotice(null);
  }, [open, courseId]);

  const format = NAME_TAG_FORMATS[formatId];

  const pickFormat = (id: NameTagFormatId) => {
    setFormatId(id);
    writeNameTagFormat(browserStorage(), id);
  };
  const defaultRoleLine = t('default_role_line');

  /**
   * Changes the remembered entries, always from the latest ones: an enrollment
   * can finish after the Organizer changed or cleared the list meanwhile.
   */
  const remember = (change: (current: NameTagMemory) => NameTagMemory) =>
    setMemory((current) => {
      const next = change(current);
      writeNameTagMemory(browserStorage(), courseId, next);
      return next;
    });

  const team: NameTagInstructor[] = (instructors ?? []).map((instructor) => {
    const remembered = memory.instructors[instructor.userId] as NameTagMemory['instructors'][string] | undefined;
    return {
      ...instructor,
      roleLine: remembered?.roleLine ?? defaultRoleLine,
      included: remembered?.included ?? true,
    };
  });

  const changeInstructor = (instructor: NameTagInstructor, change: Partial<NameTagInstructor>) => {
    const { roleLine, included } = { ...instructor, ...change };
    remember((current) => ({
      ...current,
      instructors: { ...current.instructors, [instructor.userId]: { roleLine, included } },
    }));
  };

  const removePerson = (person: NameTagExtraPerson) =>
    remember((current) => ({ ...current, extraPeople: current.extraPeople.filter((p) => p !== person) }));

  /**
   * An enrollment for this Extra Person finished: they leave the list if they
   * are still on it, and the form closes if it is still theirs.
   */
  const finishEnrollment = (person: NameTagExtraPerson, notice: string, enrolled = true) => {
    if (enrolled) removePerson(person);
    setEnrolling((current) => (current === person ? null : current));
    setEnrolledNotice(notice);
    onEnrolled?.();
  };

  const handleGuestEnrolled = (person: NameTagExtraPerson) => (result: EnrollGuestForCourse_enrollGuestForCourse) =>
    finishEnrollment(person, tGuest(`result.${guestResultKey(result.messageKey)}`, { name: fullName(person) }));

  const handleAccountEnrolled = (person: NameTagExtraPerson) => (enrolled: { id: string; name: string }[]) =>
    enrolled.length === 1
      ? finishEnrollment(person, t('enrolled', { name: fullName(person) }))
      : // Several accounts: which of them was this Extra Person is unclear, so the organizer decides.
        finishEnrollment(person, t('enrolled_several', { count: enrolled.length, name: fullName(person) }), false);

  const clearMemory = () => {
    clearNameTagMemory(browserStorage(), courseId);
    setMemory(emptyNameTagMemory());
    setEnrolling(null);
  };

  const hasMemory = memory.extraPeople.length > 0 || Object.keys(memory.instructors).length > 0;

  const handleDownload = () => {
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
            onValueChange={(value) => isNameTagFormatId(value) && pickFormat(value)}
            options={NAME_TAG_FORMAT_IDS.map((id) => ({
              value: id,
              label: t(`formats.${id}.label`),
              description: t(`formats.${id}.description`),
            }))}
          />
        </section>

        {format.labelSheet && (
          <NameTagStartPosition format={format} startPosition={startPosition} onChange={setStartPosition} />
        )}

        <NameTagTeam
          team={instructors === null ? null : team}
          participantUserIds={participantUserIds}
          onChange={changeInstructor}
        />

        <NameTagExtraPeople
          people={memory.extraPeople}
          notice={enrolledNotice}
          onAdd={(person) => remember((current) => ({ ...current, extraPeople: [...current.extraPeople, person] }))}
          onRemove={(index) => removePerson(memory.extraPeople[index])}
          onEnroll={
            addParticipants
              ? (index) => {
                  setEnrolledNotice(null);
                  setEnrolling(memory.extraPeople[index] ?? null);
                }
              : null
          }
        />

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
            <p className="mt-1 text-sm text-label-secondary">{t('clear_hint')}</p>
          </div>
        )}
      </div>
      {addParticipants && enrolling && (
        // A dialog of its own: it renders in a portal, outside the form above.
        <DialogShell
          open
          onClose={() => setEnrolling(null)}
          title={t('enroll_title', { name: fullName(enrolling) })}
        >
          <p className="mb-4 text-sm text-label-secondary">{t('enroll_hint')}</p>
          <AddParticipantsForm
            {...addParticipants}
            courseId={courseId}
            confirmedOnly
            // The Role Line belongs on the Name Tag only, not in the person's account.
            initialGuestValues={{ firstName: enrolling.firstName, lastName: enrolling.lastName }}
            onSubmit={handleAccountEnrolled(enrolling)}
            onGuestEnrolled={handleGuestEnrolled(enrolling)}
            className="pt-1"
          />
        </DialogShell>
      )}
    </DialogShell>
  );
};
