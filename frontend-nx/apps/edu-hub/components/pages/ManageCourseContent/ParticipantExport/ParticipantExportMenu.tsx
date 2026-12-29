import { Menu, MenuItem } from '@mui/material';
import { useLocale, useTranslations } from 'next-intl';
import { FC, MouseEvent, useCallback, useState } from 'react';

import { Button } from '../../../common/Button';
import { ErrorMessageDialog } from '../../../common/dialogs/ErrorMessageDialog';
import { useLazyRoleQuery } from '../../../../hooks/authedQuery';
import { MANAGED_COURSE_PARTICIPANT_EXPORT } from '../../../../queries/course';
import {
  ManagedCourseParticipantExport,
  ManagedCourseParticipantExport_Course_by_pk,
  ManagedCourseParticipantExportVariables,
} from '../../../../queries/__generated__/ManagedCourseParticipantExport';
import type { AddParticipantsSettings } from '../ApplicationsTab/AddParticipantsForm';
import { NameTagDialog, NameTagOptions } from './NameTagDialog';
import {
  type ExportParticipant,
  buildAttendanceListHtml,
  buildCsv,
  downloadFile,
  exportFileName,
  participantCsvRows,
  printHtml,
  toExportParticipants,
} from './participantExport';
import { ticketColumns } from '../../../../helpers/ticketColumns';

type ExportKind = 'csv' | 'attendance_list' | 'name_tags';

const EXPORT_KINDS: ExportKind[] = ['csv', 'attendance_list', 'name_tags'];

interface ParticipantExportMenuProps {
  courseId: number;
  /** Lets the Name Tag dialog enroll Extra People as Participants. */
  addParticipants?: AddParticipantsSettings;
}

/**
 * Exports everyone with an active enrollment (guests included) for on-site
 * use: a CSV for spreadsheets and mail merge, a printable attendance list to
 * tick off, and Name Tags as a PDF for label sheets or plain paper.
 */
export const ParticipantExportMenu: FC<ParticipantExportMenuProps> = ({ courseId, addParticipants }) => {
  const t = useTranslations('manageCourse.participant_export');
  const tTicket = useTranslations('manageCourse.TicketTab');
  const locale = useLocale();

  const [anchorElement, setAnchorElement] = useState<HTMLElement | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [nameTagDialogOpen, setNameTagDialogOpen] = useState(false);
  const [buildingNameTags, setBuildingNameTags] = useState(false);
  /** The course as loaded when the Name Tag dialog opened, for its team list. */
  const [nameTagCourse, setNameTagCourse] = useState<ManagedCourseParticipantExport_Course_by_pk | null>(null);

  const [loadParticipants, { loading }] = useLazyRoleQuery<
    ManagedCourseParticipantExport,
    ManagedCourseParticipantExportVariables
  >(MANAGED_COURSE_PARTICIPANT_EXPORT, { fetchPolicy: 'network-only' });

  /** Loads the course with its Participants and instructors, or shows that it failed. */
  const fetchCourse = useCallback(async () => {
    const result = await loadParticipants({ variables: { id: courseId } });
    const course = result.data?.Course_by_pk;
    if (result.error || !course) {
      setErrorMessage(t('failed'));
      return null;
    }
    return course;
  }, [courseId, loadParticipants, t]);

  /** Loads the course with its Participants, or shows why there's nothing to export. */
  const loadCourse = useCallback(async () => {
    const course = await fetchCourse();
    if (!course) return null;
    const participants = toExportParticipants(course.CourseEnrollments);
    if (participants.length === 0) {
      setErrorMessage(t('no_participants'));
      return null;
    }
    return { course, participants };
  }, [fetchCourse, t]);

  const handleExport = useCallback(
    async (kind: ExportKind) => {
      setAnchorElement(null);
      if (kind === 'name_tags') {
        setNameTagCourse(null);
        setNameTagDialogOpen(true);
        try {
          const course = await fetchCourse();
          if (course) setNameTagCourse(course);
          else setNameTagDialogOpen(false);
        } catch {
          setNameTagDialogOpen(false);
          setErrorMessage(t('failed'));
        }
        return;
      }
      try {
        const loaded = await loadCourse();
        if (!loaded) return;
        const { course, participants } = loaded;

        if (kind === 'csv') {
          const statusLabel = (status: string) =>
            ['REGISTERED', 'CONFIRMED', 'COMPLETED'].includes(status) ? t(`statuses.${status}`) : status;
          const labels = {
            lastName: t('last_name'),
            firstName: t('first_name'),
            organization: t('organization'),
            email: t('email'),
            status: t('status'),
          };
          const ticket = ticketColumns(course.Ticket, { tier: tTicket('column_tier'), yes: tTicket('answer_yes'), unlabelled: tTicket('unlabelled_question') });
          // The buyer columns only when someone's Ticket was bought by someone else (#2337).
          const buyer = participants.some((p) => p.buyerName || p.buyerEmail)
            ? [
                { header: t('buyer'), value: (p: ExportParticipant) => p.buyerName },
                { header: t('buyer_email'), value: (p: ExportParticipant) => p.buyerEmail },
              ]
            : [];
          const csv = buildCsv(
            participantCsvRows(participants, labels, statusLabel, [...buyer, ...ticket]),
            locale === 'de' ? ';' : ','
          );
          downloadFile(csv, exportFileName(course.title, t('file_suffix'), 'csv'), 'text/csv;charset=utf-8');
          return;
        }

        const firstSessionStart = course.Sessions[0]?.startDateTime;
        const subtitle = firstSessionStart
          ? new Date(firstSessionStart).toLocaleDateString(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : '';
        printHtml(
          buildAttendanceListHtml({
            courseTitle: course.title,
            subtitle,
            participants,
            lang: locale,
            labels: {
              number: t('number'),
              lastName: t('last_name'),
              firstName: t('first_name'),
              organization: t('organization'),
              present: t('present'),
              signature: t('signature'),
              count: t('count', { count: participants.length }),
            },
          })
        );
      } catch {
        setErrorMessage(t('failed'));
      }
    },
    [fetchCourse, loadCourse, locale, t, tTicket]
  );

  /**
   * Someone was enrolled from the Name Tag dialog: load them as a Participant.
   * Until that worked there is no course to download from, so the old list
   * without them can't be printed; if it fails, the dialog closes and opening
   * it again loads afresh.
   */
  const reloadNameTagCourse = useCallback(async () => {
    setNameTagCourse(null);
    try {
      const course = await fetchCourse();
      if (!course) throw new Error('Course not found');
      setNameTagCourse(course);
    } catch {
      setNameTagDialogOpen(false);
      setErrorMessage(t('failed'));
    }
  }, [fetchCourse, t]);

  const handleNameTags = useCallback(
    async (options: NameTagOptions) => {
      setBuildingNameTags(true);
      try {
        const course = nameTagCourse;
        if (!course) return;
        // Extra People and blank tags are only on the Name Tags, never in the other exports.
        const participants = toExportParticipants(course.CourseEnrollments);
        const { instructors, extraPeople, blankCount } = options;
        const hasTags =
          participants.length > 0 ||
          instructors.some((instructor) => instructor.included) ||
          extraPeople.length > 0 ||
          blankCount > 0;
        if (!hasTags) {
          setErrorMessage(t('name_tag_dialog.empty'));
          return;
        }
        // pdf-lib is only loaded when someone actually builds Name Tags.
        const { buildNameTagsPdf, loadNameTagFonts } = await import('./nameTagsPdf');
        const pdf = await buildNameTagsPdf({
          ...options,
          courseTitle: course.title,
          participants,
          locale,
          fonts: await loadNameTagFonts(),
        });
        downloadFile(pdf, exportFileName(course.title, t('name_tag_dialog.file_suffix'), 'pdf'), 'application/pdf');
        setNameTagDialogOpen(false);
      } catch {
        setErrorMessage(t('name_tag_dialog.failed'));
      } finally {
        setBuildingNameTags(false);
      }
    },
    [nameTagCourse, locale, t]
  );

  return (
    <>
      <Button
        onClick={(event: MouseEvent<HTMLElement>) => setAnchorElement(event.currentTarget)}
        disabled={loading}
        aria-haspopup="menu"
        aria-expanded={anchorElement !== null}
        inverted
      >
        {t('button')}
      </Button>
      <Menu
        anchorEl={anchorElement}
        open={anchorElement !== null}
        onClose={() => setAnchorElement(null)}
        PaperProps={{ className: 'light' }}
      >
        {EXPORT_KINDS.map((kind) => (
          <MenuItem key={kind} onClick={() => handleExport(kind)}>
            {t(kind)}
          </MenuItem>
        ))}
        <li className="px-4 pt-2 pb-1 text-xs text-gray-500 max-w-xs" role="note">
          {t('hint')}
        </li>
      </Menu>
      <NameTagDialog
        open={nameTagDialogOpen}
        courseId={courseId}
        instructors={
          nameTagCourse?.CourseInstructors.map(({ User }) => ({
            userId: User.id,
            firstName: User.firstName,
            lastName: User.lastName,
          })) ?? null
        }
        participantUserIds={nameTagCourse?.CourseEnrollments.map(({ User }) => User.id) ?? []}
        downloading={buildingNameTags || loading}
        onClose={() => setNameTagDialogOpen(false)}
        onDownload={handleNameTags}
        addParticipants={addParticipants ?? null}
        onEnrolled={reloadNameTagCourse}
      />
      <ErrorMessageDialog open={errorMessage !== ''} errorMessage={errorMessage} onClose={() => setErrorMessage('')} />
    </>
  );
};
