import { FC, ReactNode, useId, useState } from 'react';
import Link from 'next/link';
import Popover from '@mui/material/Popover';
import { useTranslations } from 'next-intl';
import { MdCheck, MdPriorityHigh, MdRemove } from 'react-icons/md';
import { setupStatus, type SetupPoint, type SetupTab, type TabStatus } from '@opencampus/course-setup';

import { manageCoursePath } from '../../../helpers/coursePath';
import { ProgramType } from '../../../types/enums';

/** What a point or a part of the pie stands for: done, needed to publish, or recommended. */
type State = 'done' | 'missing' | 'open';

const stateOf = ({ done, needed }: SetupPoint): State => (done ? 'done' : needed ? 'missing' : 'open');

const STROKE: Record<State, string> = {
  done: 'stroke-green-600',
  missing: 'stroke-cta-text',
  open: 'stroke-label-disabled',
};

const MARK: Record<State, { className: string; icon: ReactNode }> = {
  done: { className: 'bg-green-600 text-white', icon: <MdCheck /> },
  missing: { className: 'bg-cta-text text-white', icon: <MdPriorityHigh /> },
  open: { className: 'border border-label-secondary text-label-secondary', icon: <MdRemove /> },
};

const Mark: FC<{ state: State }> = ({ state }) => (
  <span
    className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-xs ${MARK[state].className}`}
    aria-hidden
  >
    {MARK[state].icon}
  </span>
);

/** One equal slice per setup tab, each split into its done, missing and open points. */
const SetupPie: FC<{ status: TabStatus[] }> = ({ status }) => {
  const gap = status.length > 1 ? 4 : 0;
  const slice = 100 / status.length;
  const missing = status.reduce((sum, tab) => sum + tab.missing, 0);
  const open = status.reduce((sum, tab) => sum + tab.open, 0);

  return (
    <span className="relative inline-grid h-10 w-10 shrink-0 place-items-center" aria-hidden>
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full">
        {status.flatMap((tab, index) => {
          let start = index * slice + gap / 2;
          return (['done', 'missing', 'open'] as const).map((state) => {
            const length = ((slice - gap) * tab[state]) / tab.total;
            const offset = -start;
            start += length;
            return (
              length > 0 && (
                <circle
                  key={`${tab.tab}-${state}`}
                  className={STROKE[state]}
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  strokeWidth="6"
                  pathLength="100"
                  strokeDasharray={`${length} ${100 - length}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 20 20)"
                />
              )
            );
          });
        })}
      </svg>
      <b className="relative text-[13px] leading-none">{missing > 0 ? '!' : open > 0 ? open : <MdCheck />}</b>
    </span>
  );
};

interface CourseSetupStatusProps {
  courseId: number;
  programType: string | null | undefined;
  points: SetupPoint[];
  /** Without a Ticket tab, a Ticket problem is solved by changing the registration in the row. */
  hasTicketTab: boolean;
  /** Opens the expandable row, which holds the organization settings until they have their own tab. */
  onOpenSettings: () => void;
}

/**
 * The Setup Status of a course in the list: the pie with "x of y done". A click lists all Setup
 * Points, each of which leads to where it is filled in.
 */
const CourseSetupStatus: FC<CourseSetupStatusProps> = ({
  courseId,
  programType,
  points,
  hasTicketTab,
  onOpenSettings,
}) => {
  const t = useTranslations('manageCourses.setup');
  const titleId = useId();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const isEvent = programType === ProgramType.EVENTS;
  const status = setupStatus(points);
  const missing = points.filter((point) => stateOf(point) === 'missing').length;
  const progress = t('progress', { done: points.filter((point) => point.done).length, total: points.length });

  const tabLabel = (tab: SetupTab) => t(`tabs.${isEvent && tab === 'sessions' ? 'sessions_event' : tab}`);

  const pointContent = (point: SetupPoint) => {
    const state = stateOf(point);
    return (
      <>
        <Mark state={state} />
        <span className="min-w-0 flex-1">
          {t(`points.${isEvent && point.code === 'instructor' ? 'instructor_event' : point.code}`)}
        </span>
        <span className={state === 'done' ? 'sr-only' : 'text-xs text-label-secondary'}>{t(`state.${state}`)}</span>
      </>
    );
  };
  const pointClassName =
    'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-label-primary hover:bg-bg-secondary';

  return (
    <>
      <button
        type="button"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={anchorEl !== null}
        aria-label={`${t('title')}: ${progress}${missing > 0 ? `, ${t('missing_count', { count: missing })}` : ''}`}
        className="group inline-flex min-h-11 items-center gap-2.5 rounded text-left text-sm text-label-primary"
      >
        <SetupPie status={status} />
        <span className="group-hover:underline">{progress}</span>
      </button>

      <Popover
        open={anchorEl !== null}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-labelledby': titleId,
            className: 'light w-80 max-w-full p-3',
            sx: { borderRadius: '12px', color: 'var(--eduhub-label-primary)' },
          },
        }}
      >
        <h2 id={titleId} className="px-2 pb-1 text-base font-semibold">
          {t('title')}: {progress}
        </h2>
        {status.map(({ tab }) => (
          <section key={tab} className="pt-2">
            <h3 className="px-2 pb-1 text-xs font-semibold text-label-secondary">{tabLabel(tab)}</h3>
            <ul>
              {points
                .filter((point) => point.tab === tab)
                .map((point) => (
                  <li key={point.code}>
                    {tab === 'organization' || (tab === 'ticket' && !hasTicketTab) ? (
                      <button
                        type="button"
                        className={pointClassName}
                        onClick={() => {
                          setAnchorEl(null);
                          onOpenSettings();
                        }}
                      >
                        {pointContent(point)}
                      </button>
                    ) : (
                      <Link href={`${manageCoursePath(courseId, programType)}#${tab}`} className={pointClassName}>
                        {pointContent(point)}
                      </Link>
                    )}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </Popover>
    </>
  );
};

/** Explains the colours of the pies above the list. */
export const SetupLegend: FC = () => {
  const t = useTranslations('manageCourses.setup');
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-label-secondary">
      {(['done', 'missing', 'open'] as const).map((state) => (
        <span key={state} className="inline-flex items-center gap-2">
          <span className="light inline-flex rounded-full bg-fill-primary">
            <Mark state={state} />
          </span>
          {t(`state.${state}`)}
        </span>
      ))}
      <span>{t('legend_hint')}</span>
    </p>
  );
};

export default CourseSetupStatus;
