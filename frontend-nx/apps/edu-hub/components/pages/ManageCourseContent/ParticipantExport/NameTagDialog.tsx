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
  /** The Extra Person being enrolled, by position in the list. */
  const [enrolling, setEnrolling] = useState<number | null>(null);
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

  const remember = (next: NameTagMemory) => {
    setMemory(next);
    writeNameTagMemory(browserStorage(), courseId, next);
  };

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
    remember({ ...memory, instructors: { ...memory.instructors, [instructor.userId]: { roleLine, included } } });
  };

  const removePerson = (index: number) =>
    remember({ ...memory, extraPeople: memory.extraPeople.filter((_, i) => i !== index) });

  const enrollingPerson = enrolling === null ? null : memory.extraPeople[enrolling] ?? null;

  /** The Extra Person is a Participant now: off the list, with a word on what happened. */
  const finishEnrollment = (notice: string) => {
    if (enrolling === null) return;
    removePerson(enrolling);
    setEnrolling(null);
    setEnrolledNotice(notice);
    onEnrolled?.();
  };

  const handleGuestEnrolled = (result: EnrollGuestForCourse_enrollGuestForCourse) => {
    if (!enrollingPerson) return;
    finishEnrollment(tGuest(`result.${guestResultKey(result.messageKey)}`, { name: fullName(enrollingPerson) }));
  };

  const handleAccountEnrolled = (enrolled: { id: string; name: string }[]) => {
    if (!enrollingPerson) return;
    if (enrolled.length === 1) {
      finishEnrollment(t('enrolled', { name: fullName(enrollingPerson) }));
      return;
    }
    // Several accounts: which of them was this Extra Person is unclear, so the organizer decides.
    setEnrolling(null);
    setEnrolledNotice(t('enrolled_several', { count: enrolled.length, name: fullName(enrollingPerson) }));
    onEnrolled?.();
  };

  const clearMemory = () => {
    clearNameTagMemory(browserStorage(), courseId);
    setMemory(emptyNameTagMemory());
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

        <NameTagTeam team={instructors === null ? null : team} onChange={changeInstructor} />

        <NameTagExtraPeople
          people={memory.extraPeople}
          notice={enrolledNotice}
          onAdd={(person) => remember({ ...memory, extraPeople: [...memory.extraPeople, person] })}
          onRemove={removePerson}
          onEnroll={
            addParticipants
              ? (index) => {
                  setEnrolledNotice(null);
                  setEnrolling(index);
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
      {addParticipants && enrollingPerson && (
        // A dialog of its own: it renders in a portal, outside the form above.
        <DialogShell
          open
          onClose={() => setEnrolling(null)}
          title={t('enroll_title', { name: fullName(enrollingPerson) })}
        >
          <p className="mb-4 text-sm text-label-secondary">{t('enroll_hint')}</p>
          <AddParticipantsForm
            {...addParticipants}
            courseId={courseId}
            confirmedOnly
            // The Role Line belongs on the Name Tag only, not in the person's account.
            initialGuestValues={{ firstName: enrollingPerson.firstName, lastName: enrollingPerson.lastName }}
            onSubmit={handleAccountEnrolled}
            onGuestEnrolled={handleGuestEnrolled}
            className="pt-1"
          />
        </DialogShell>
      )}
    </DialogShell>
  );
};
