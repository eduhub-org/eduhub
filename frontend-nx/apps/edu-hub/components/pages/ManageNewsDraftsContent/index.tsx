import { FC, useEffect, useState } from 'react';
import Link from 'next/link';
import DOMPurify from 'dompurify';
import { useLocale, useTranslations } from 'next-intl';

import CommonPageHeader from '../../common/CommonPageHeader';
import Loading from '../../common/Loading';
import { Button } from '../../common/Button';
import { QuestionConfirmationDialog } from '../../common/dialogs/QuestionConfirmationDialog';
import NotificationSnackbar from '../../common/dialogs/NotificationSnackbar';
import { useAdminQuery } from '../../../hooks/authedQuery';
import { useAdminMutation } from '../../../hooks/authedMutation';
import { EventAnnouncementStatus_enum } from '../../../__generated__/globalTypes';
import {
  DECIDE_EVENT_ANNOUNCEMENT,
  EVENT_ANNOUNCEMENT_LIST,
  POST_EVENT_ANNOUNCEMENT_CANCELLATION,
  PREVIEW_EVENT_ANNOUNCEMENT,
} from '../../../queries/eventAnnouncements';
import {
  EventAnnouncementList,
  EventAnnouncementList_EventAnnouncement,
} from '../../../queries/__generated__/EventAnnouncementList';
import {
  PreviewEventAnnouncement,
  PreviewEventAnnouncementVariables,
} from '../../../queries/__generated__/PreviewEventAnnouncement';
import {
  DecideEventAnnouncement,
  DecideEventAnnouncementVariables,
} from '../../../queries/__generated__/DecideEventAnnouncement';
import {
  PostEventAnnouncementCancellation,
  PostEventAnnouncementCancellationVariables,
} from '../../../queries/__generated__/PostEventAnnouncementCancellation';

const TIME_ZONE = 'Europe/Berlin';
/** Nothing is posted later than this before the First Session (POSTING_FLOOR_HOURS in the functions). */
const POSTING_FLOOR_MS = 24 * 60 * 60 * 1000;
/** How long the intro editor waits after the last keystroke before the preview follows. */
const PREVIEW_DELAY_MS = 600;

type Decision = EventAnnouncementStatus_enum.APPROVED | EventAnnouncementStatus_enum.REJECTED;
const DECISION_ERRORS = [
  'EVENT_ANNOUNCEMENT_ALREADY_DECIDED',
  'EVENT_ANNOUNCEMENT_INTRO_EMPTY',
  'EVENT_ANNOUNCEMENT_ROOM_CHANGED',
];
const NOTICE_ERRORS = ['EVENT_ANNOUNCEMENT_NOTICE_ALREADY_POSTED', 'EVENT_ANNOUNCEMENT_EVENT_PUBLISHED'];
const NOTICE_FAILED = 'EVENT_ANNOUNCEMENT_NOTICE_FAILED';

const formatDateTime = (value: string, locale: string) =>
  new Date(value).toLocaleString(locale, { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' });

/** The intro the announcement is posted with: the edited one, or else the generated one. */
const currentIntro = (draft: EventAnnouncementList_EventAnnouncement) =>
  draft.editedIntro?.trim() || draft.generatedIntro;

/** Whether the intro in the editor differs from the one stored with the draft. */
const isEdited = (draft: EventAnnouncementList_EventAnnouncement, intro: string) =>
  intro.trim() !== currentIntro(draft).trim();

/** The announcement as the News Channel would show it, from the posting template. */
const AnnouncementPreview: FC<{ id: number; intro?: string }> = ({ id, intro }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const { data, loading, error } = useAdminQuery<PreviewEventAnnouncement, PreviewEventAnnouncementVariables>(
    PREVIEW_EVENT_ANNOUNCEMENT,
    // Never from the cache: approving saves an edited intro under the same
    // variables as before, and the Event's facts can change at any time.
    { variables: { eventAnnouncementId: id, intro }, fetchPolicy: 'network-only' }
  );
  const preview = data?.previewEventAnnouncement;

  if (loading) return <Loading />;
  if (error || !preview?.success || !preview.formattedBody) {
    return <p className="text-sm text-error">{t('preview_failed')}</p>;
  }
  return (
    <div
      className="prose max-w-none break-words rounded-lg border border-border-primary bg-bg-secondary p-4"
      // Rendered by the server from escaped Event data; sanitized again as a precaution.
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(preview.formattedBody) }}
    />
  );
};

/**
 * Editing, approving and rejecting an undecided draft (#2348). The first
 * decision of any Approver counts; when someone else was faster, the message
 * says so and the list is reloaded.
 */
const DecisionForm: FC<{
  draft: EventAnnouncementList_EventAnnouncement;
  intro: string;
  onIntroChange: (intro: string) => void;
}> = ({ draft, intro, onIntroChange }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const [pending, setPending] = useState<Decision | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [decide, { loading }] = useAdminMutation<DecideEventAnnouncement, DecideEventAnnouncementVariables>(
    DECIDE_EVENT_ANNOUNCEMENT,
    { refetchQueries: [EVENT_ANNOUNCEMENT_LIST] }
  );
  const edited = isEdited(draft, intro);

  const confirm = async () => {
    const decision = pending;
    if (!decision) return;
    setPending(null);
    setErrorKey(null);
    try {
      const { data } = await decide({
        variables: {
          eventAnnouncementId: draft.id,
          decision,
          // Only an edited intro is saved; otherwise the stored one is kept.
          intro: decision === EventAnnouncementStatus_enum.APPROVED && edited ? intro : null,
        },
      });
      const result = data?.decideEventAnnouncement;
      if (!result?.success) {
        const messageKey = result?.messageKey ?? '';
        setErrorKey(DECISION_ERRORS.includes(messageKey) ? messageKey : 'DECISION_FAILED');
      }
    } catch (error) {
      console.error('Deciding on the Announcement Draft failed', error);
      setErrorKey('DECISION_FAILED');
    }
  };

  return (
    <div className="mt-4 flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('intro_label')}
        <textarea
          className="min-h-[6rem] rounded-lg border border-border-primary bg-bg-secondary p-3 font-normal text-label-primary"
          value={intro}
          onChange={(event) => onIntroChange(event.target.value)}
          disabled={loading}
        />
      </label>
      <p className="text-sm text-label-secondary">{t('intro_hint')}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          filled
          disabled={loading || !intro.trim()}
          onClick={() => setPending(EventAnnouncementStatus_enum.APPROVED)}
        >
          {t('approve')}
        </Button>
        <Button disabled={loading} onClick={() => setPending(EventAnnouncementStatus_enum.REJECTED)}>
          {t('reject')}
        </Button>
      </div>
      <NotificationSnackbar
        open={errorKey !== null}
        onClose={() => setErrorKey(null)}
        message={errorKey ? t(`errors.${errorKey}`) : ''}
      />
      <QuestionConfirmationDialog
        open={pending !== null}
        title={pending ? t(`confirm.${pending}.title`) : undefined}
        question={pending ? t(`confirm.${pending}.question`, { title: draft.Course.title }) : ''}
        confirmationText={pending ? t(`confirm.${pending}.confirm`) : undefined}
        onClose={() => setPending(null)}
        onConfirm={confirm}
      />
    </div>
  );
};

/** Whether the Event or its Program is no longer published. */
const isUnpublished = (draft: EventAnnouncementList_EventAnnouncement) =>
  !draft.Course.published || !draft.Course.Program.published;

/**
 * A posted announcement whose Event was unpublished (#2350): nothing is posted
 * on its own, so an Approver can post the cancellation notice in its thread,
 * once. Afterwards the card says when it was posted.
 */
const CancellationNotice: FC<{ draft: EventAnnouncementList_EventAnnouncement }> = ({ draft }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [postNotice, { loading }] = useAdminMutation<
    PostEventAnnouncementCancellation,
    PostEventAnnouncementCancellationVariables
  >(POST_EVENT_ANNOUNCEMENT_CANCELLATION, { refetchQueries: [EVENT_ANNOUNCEMENT_LIST] });

  if (draft.cancellationNoticePostedAt) {
    return (
      <p className="text-sm text-label-secondary">
        {t('cancellation_notice_posted_at', { date: formatDateTime(draft.cancellationNoticePostedAt, locale) })}
      </p>
    );
  }
  if (!isUnpublished(draft)) return null;

  const confirm = async () => {
    setConfirming(false);
    setErrorKey(null);
    try {
      const { data } = await postNotice({ variables: { eventAnnouncementId: draft.id } });
      const result = data?.postEventAnnouncementCancellation;
      if (!result?.success) {
        const messageKey = result?.messageKey ?? '';
        // The reason (e.g. the bot is not in the room) is in the function log, not shown here.
        setErrorKey(NOTICE_ERRORS.includes(messageKey) ? messageKey : NOTICE_FAILED);
      }
    } catch (error) {
      console.error('Posting the cancellation notice failed', error);
      setErrorKey(NOTICE_FAILED);
    }
  };

  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <p className="text-sm text-error">{t('unpublished_after_posting')}</p>
      <Button disabled={loading} onClick={() => setConfirming(true)}>
        {t('post_cancellation_notice')}
      </Button>
      <NotificationSnackbar
        open={errorKey !== null}
        onClose={() => setErrorKey(null)}
        message={errorKey ? t(`errors.${errorKey}`) : ''}
      />
      <QuestionConfirmationDialog
        open={confirming}
        title={t('confirm.CANCELLATION.title')}
        question={t('confirm.CANCELLATION.question', { title: draft.Course.title })}
        confirmationText={t('confirm.CANCELLATION.confirm')}
        onClose={() => setConfirming(false)}
        onConfirm={confirm}
      />
    </div>
  );
};

/**
 * One Event Announcement. The preview is rendered by a function call, so it is
 * only loaded while the card is open; undecided drafts start open. While an
 * Approver edits the intro, the preview follows shortly after they stop typing.
 */
const DraftCard: FC<{ draft: EventAnnouncementList_EventAnnouncement }> = ({ draft }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const locale = useLocale();
  const undecided = draft.status === EventAnnouncementStatus_enum.DRAFTED;
  const [open, setOpen] = useState(undecided);
  const [intro, setIntro] = useState(currentIntro(draft));
  const [previewIntro, setPreviewIntro] = useState(intro);
  useEffect(() => {
    const timer = setTimeout(() => setPreviewIntro(intro), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [intro]);
  const firstSession = formatDateTime(draft.firstSessionStart, locale);
  // The start the draft was made for; close enough to tell whether posting can still happen.
  const pastFloor = Date.now() >= new Date(draft.firstSessionStart).getTime() - POSTING_FLOOR_MS;
  const decider = [draft.DecidedByUser?.firstName, draft.DecidedByUser?.lastName].filter(Boolean).join(' ');

  return (
    <li className="rounded-xl bg-fill-primary p-6 text-label-primary">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            <Link href={`/manage/event/${draft.Course.id}`} className="hover:underline">
              {draft.Course.title}
            </Link>
          </h2>
          <p className="text-sm text-label-secondary">{t('first_session', { date: firstSession })}</p>
          {draft.decidedAt && (
            <p className="text-sm text-label-secondary">
              {decider
                ? t('decided_by', { name: decider, date: formatDateTime(draft.decidedAt, locale) })
                : t('decided_at', { date: formatDateTime(draft.decidedAt, locale) })}
            </p>
          )}
          {draft.status === EventAnnouncementStatus_enum.APPROVED && (
            <p className="text-sm text-label-secondary">
              {t(pastFloor ? 'not_posted_too_late' : 'waiting_for_posting')}
            </p>
          )}
          {draft.status === EventAnnouncementStatus_enum.POSTED && draft.postedAt && (
            <p className="text-sm text-label-secondary">
              {t('posted_at', { date: formatDateTime(draft.postedAt, locale) })}
            </p>
          )}
          {draft.status === EventAnnouncementStatus_enum.POSTED && <CancellationNotice draft={draft} />}
          {draft.status === EventAnnouncementStatus_enum.FAILED && (
            <p className="text-sm text-error">
              {t('post_failed', { error: draft.postError ?? '' })}
              {pastFloor ? ` ${t('not_posted_too_late')}` : ` ${t('post_retry')}`}
            </p>
          )}
        </div>
        <span className="rounded-full bg-bg-secondary px-3 py-1 text-sm font-medium">
          {t(`status.${draft.status}`)}
        </span>
      </div>
      {undecided && <DecisionForm draft={draft} intro={intro} onIntroChange={setIntro} />}
      <details
        className="mt-4"
        open={open}
        onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
      >
        <summary className="cursor-pointer text-sm font-medium">{t('preview')}</summary>
        {open && (
          <div className="mt-3">
            <AnnouncementPreview
              id={draft.id}
              intro={undecided && isEdited(draft, previewIntro) ? previewIntro : undefined}
            />
          </div>
        )}
      </details>
    </li>
  );
};

/**
 * The News drafts page (#2347): the Event Announcements the daily run has
 * drafted, each with its Event, First Session, status, decision and a full
 * preview. Undecided drafts can be edited, approved or rejected (#2348). Shows
 * when an announcement was posted, or why posting failed (#2349), and offers a
 * cancellation notice once a posted Event is unpublished (#2350).
 */
const ManageNewsDraftsContent: FC = () => {
  const t = useTranslations('manageNewsDrafts.NewsDrafts');
  const { data, loading, error } = useAdminQuery<EventAnnouncementList>(EVENT_ANNOUNCEMENT_LIST);
  const drafts = data?.EventAnnouncement ?? [];

  return (
    <div className="px-3 md:px-16">
      <CommonPageHeader headline={t('title')} />
      <p className="mb-6 max-w-3xl">{t('intro')}</p>
      {loading && <Loading />}
      {error && <p className="text-error">{t('load_failed')}</p>}
      {!loading && !error && drafts.length === 0 && <p>{t('none')}</p>}
      <ul className="light flex flex-col gap-6">
        {drafts.map((draft) => (
          <DraftCard key={draft.id} draft={draft} />
        ))}
      </ul>
    </div>
  );
};

export default ManageNewsDraftsContent;
