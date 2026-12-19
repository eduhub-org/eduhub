import { FC, useState } from 'react';
import Link from 'next/link';
import DOMPurify from 'dompurify';
import { useLocale, useTranslations } from 'next-intl';

import CommonPageHeader from '../../common/CommonPageHeader';
import Loading from '../../common/Loading';
import { useAdminQuery } from '../../../hooks/authedQuery';
import { EventAnnouncementStatus_enum } from '../../../__generated__/globalTypes';
import { EVENT_ANNOUNCEMENT_LIST, PREVIEW_EVENT_ANNOUNCEMENT } from '../../../queries/eventAnnouncements';
import {
  EventAnnouncementList,
  EventAnnouncementList_EventAnnouncement,
} from '../../../queries/__generated__/EventAnnouncementList';
import {
  PreviewEventAnnouncement,
  PreviewEventAnnouncementVariables,
} from '../../../queries/__generated__/PreviewEventAnnouncement';

const TIME_ZONE = 'Europe/Berlin';

/** The announcement as the News Channel would show it, from the posting template. */
const AnnouncementPreview: FC<{ id: number }> = ({ id }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const { data, loading, error } = useAdminQuery<PreviewEventAnnouncement, PreviewEventAnnouncementVariables>(
    PREVIEW_EVENT_ANNOUNCEMENT,
    { variables: { eventAnnouncementId: id } }
  );
  const preview = data?.previewEventAnnouncement;

  if (loading) return <Loading />;
  if (error || !preview?.success || !preview.formattedBody) {
    return <p className="text-sm text-error">{t('preview_failed')}</p>;
  }
  return (
    <div
      className="prose max-w-none break-words rounded-lg border border-border-primary bg-fill-secondary p-4"
      // Rendered by the server from escaped Event data; sanitized again as a precaution.
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(preview.formattedBody) }}
    />
  );
};

/**
 * One Event Announcement. The preview is rendered by a function call, so it is
 * only loaded while the card is open; undecided drafts start open.
 */
const DraftCard: FC<{ draft: EventAnnouncementList_EventAnnouncement }> = ({ draft }) => {
  const t = useTranslations('manageNewsDrafts.DraftCard');
  const locale = useLocale();
  const [open, setOpen] = useState(draft.status === EventAnnouncementStatus_enum.DRAFTED);
  const firstSession = new Date(draft.firstSessionStart).toLocaleString(locale, {
    timeZone: TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  });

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
        </div>
        <span className="rounded-full bg-fill-secondary px-3 py-1 text-sm font-medium">
          {t(`status.${draft.status}`)}
        </span>
      </div>
      <details
        className="mt-4"
        open={open}
        onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
      >
        <summary className="cursor-pointer text-sm font-medium">{t('preview')}</summary>
        {open && (
          <div className="mt-3">
            <AnnouncementPreview id={draft.id} />
          </div>
        )}
      </details>
    </li>
  );
};

/**
 * The News drafts page (#2347): the Event Announcements the daily run has
 * drafted, each with its Event, First Session, status and a full preview.
 * Approving and rejecting come with #2348.
 */
const ManageNewsDraftsContent: FC = () => {
  const t = useTranslations('manageNewsDrafts.NewsDrafts');
  const { data, loading, error } = useAdminQuery<EventAnnouncementList>(EVENT_ANNOUNCEMENT_LIST);
  const drafts = data?.EventAnnouncement ?? [];

  return (
    <>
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
    </>
  );
};

export default ManageNewsDraftsContent;
