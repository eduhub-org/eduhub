import { FC, FormEvent, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';

import { Button } from '../../common/Button';
import { ErrorMessageDialog } from '../../common/dialogs/ErrorMessageDialog';
import { useAdminQuery } from '../../../hooks/authedQuery';
import { useAdminMutation } from '../../../hooks/authedMutation';
import { ANNOUNCEMENT_SETTINGS, UPDATE_APP_SETTINGS_ANNOUNCEMENTS } from '../../../queries/appSettings';
import {
  AnnouncementSettings,
  AnnouncementSettingsVariables,
} from '../../../queries/__generated__/AnnouncementSettings';
import {
  UpdateAnnouncementSettings,
  UpdateAnnouncementSettingsVariables,
} from '../../../queries/__generated__/UpdateAnnouncementSettings';
import { parseApproverEmails, parseNewsChannelRoomId } from '../../../utils/announcementSettings';

const inputClassName = 'bg-fill-primary text-label-primary p-4 w-full block';
const labelClassName = 'text-xs uppercase tracking-widest font-medium text-label-secondary';

/**
 * Event Announcements (ADR 0014): the News Channel room, where an empty room
 * turns the feature off, and the Approvers who decide on drafts.
 */
const AnnouncementSettingsSection: FC = () => {
  const { data: sessionData } = useSession();
  const t = useTranslations('manageAppSettings.announcements');
  const tSettings = useTranslations('manageAppSettings');

  const [roomInput, setRoomInput] = useState('');
  const [emailsInput, setEmailsInput] = useState('');
  // Saving before the stored values are in the form would clear them, so
  // editing stays off until the first successful load.
  const [initialized, setInitialized] = useState(false);
  const [roomError, setRoomError] = useState(false);
  const [invalidEmails, setInvalidEmails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { data, loading, error, refetch } = useAdminQuery<AnnouncementSettings, AnnouncementSettingsVariables>(ANNOUNCEMENT_SETTINGS, {
    variables: { appName: 'edu' },
    skip: !sessionData,
  });
  const settings = data?.AppSettings_by_pk;

  useEffect(() => {
    if (settings && !initialized) {
      setRoomInput(settings.newsChannelRoomId ?? '');
      setEmailsInput(((settings.announcementApproverEmails as string[] | null) ?? []).join('\n'));
      setInitialized(true);
    }
  }, [settings, initialized]);

  const [updateSettings] = useAdminMutation<UpdateAnnouncementSettings, UpdateAnnouncementSettingsVariables>(
    UPDATE_APP_SETTINGS_ANNOUNCEMENTS,
    { refetchQueries: ['AnnouncementSettings'] }
  );

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    const room = parseNewsChannelRoomId(roomInput);
    const approvers = parseApproverEmails(emailsInput);
    setRoomError(!room.valid);
    setInvalidEmails(approvers.invalid);
    if (!room.valid || approvers.invalid.length > 0) return;

    setSaving(true);
    try {
      await updateSettings({
        variables: {
          appName: 'edu',
          newsChannelRoomId: room.roomId,
          announcementApproverEmails: approvers.emails,
        },
      });
      setRoomInput(room.roomId ?? '');
      setEmailsInput(approvers.emails.join('\n'));
      setSaved(true);
    } catch (error) {
      console.error('Failed to update announcement settings:', error);
      setErrorMessage(tSettings('errorSavingSettings'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-12">
      <label className={`${labelClassName} mb-4 block`}>{t('title')}</label>
      <p className="mb-4 max-w-2xl text-sm text-label-secondary">{t('help')}</p>
      {loading && !initialized && <p className="mb-4 text-sm text-label-secondary">{tSettings('loading')}</p>}
      {error && !initialized && (
        <p className="mb-4 text-sm text-error" role="alert">
          {tSettings('errorLoadingSettings')}{' '}
          <button type="button" className="underline" onClick={() => refetch()}>
            {tSettings('retry')}
          </button>
        </p>
      )}
      <form onSubmit={onSubmit} className="max-w-2xl">
        <label htmlFor="newsChannelRoomId" className={labelClassName}>
          {t('newsChannelRoomId')}
        </label>
        <input
          id="newsChannelRoomId"
          type="text"
          value={roomInput}
          onChange={(event) => setRoomInput(event.target.value)}
          placeholder="!abc123:opencampus.sh"
          disabled={!initialized}
          aria-invalid={roomError}
          className={inputClassName}
        />
        {roomError && (
          <p className="mt-1 text-sm text-error" role="alert">
            {t('invalidRoomId')}
          </p>
        )}
        <p className="mt-1 mb-5 text-xs text-label-secondary">{t('newsChannelRoomIdHelp')}</p>

        <label htmlFor="announcementApproverEmails" className={labelClassName}>
          {t('approverEmails')}
        </label>
        <textarea
          id="announcementApproverEmails"
          rows={4}
          value={emailsInput}
          onChange={(event) => setEmailsInput(event.target.value)}
          placeholder="name@example.org"
          disabled={!initialized}
          aria-invalid={invalidEmails.length > 0}
          className={inputClassName}
        />
        {invalidEmails.length > 0 && (
          <p className="mt-1 text-sm text-error" role="alert">
            {t('invalidEmails', { entries: invalidEmails.join(', ') })}
          </p>
        )}
        <p className="mt-1 text-xs text-label-secondary">{t('approverEmailsHelp')}</p>

        <Button
          as="button"
          type="submit"
          disabled={!initialized || saving}
          filled
          inverted
          className="mt-8 block mx-auto mb-2 disabled:opacity-50"
        >
          {saving ? tSettings('saving') : tSettings('save')}
        </Button>
        {saved && <p className="text-center text-sm text-label-secondary">{t('saved')}</p>}
      </form>
      {errorMessage && (
        <ErrorMessageDialog errorMessage={errorMessage} open={!!errorMessage} onClose={() => setErrorMessage(null)} />
      )}
    </div>
  );
};

export default AnnouncementSettingsSection;
