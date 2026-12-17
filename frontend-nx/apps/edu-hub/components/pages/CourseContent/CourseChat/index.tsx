import {
  ChangeEvent,
  FC,
  FormEvent,
  Fragment,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/router';
import { useTranslations } from 'next-intl';
import { MdCloseFullscreen, MdImage, MdOpenInFull, MdOpenInNew, MdWifiOff } from 'react-icons/md';
import { NotificationCountType, RoomEvent, RoomStateEvent } from 'matrix-js-sdk';
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk';

import Button from '../../../common/Button';
import Loading from '../../../common/Loading';
import NotificationSnackbar from '../../../common/dialogs/NotificationSnackbar';
import { QuestionConfirmationDialog } from '../../../common/dialogs/QuestionConfirmationDialog';
import { useMatrixClient } from '../../../../hooks/useMatrixClient';
import { openMatrixLoginPopup } from '../../../../lib/matrix/loginPopup';
import ChatMessage from './ChatMessage';
import {
  ImageCheck,
  ImageTooLargeError,
  shouldStripMetadata,
  UPLOADABLE_IMAGE_TYPES,
  validateImageFile,
} from './imageUpload';
import MessageActionSheet from './MessageActionSheet';
import PinnedMessages from './PinnedMessages';
import { useRoomModeration } from './useRoomModeration';
import { useRoomTimeline } from './useRoomTimeline';

/** How close to the bottom (px) still counts as "reading the newest messages". */
const STICK_TO_BOTTOM_PX = 80;

/** Instructors get this power level in a course room (see createMatrixRoom). */
const INSTRUCTOR_POWER_LEVEL = 50;

interface PendingImage {
  file: File;
  previewUrl: string;
}

const IMAGE_CHECK_MESSAGES: Record<Exclude<ImageCheck, 'ok'>, string> = {
  unsupported_type: 'image_unsupported_type',
  too_large: 'image_too_large',
  empty: 'image_empty',
};

interface SheetTarget {
  event: MatrixEvent;
  preview: string;
}

const ChatRoom: FC<{
  client: MatrixClient;
  roomId: string;
  offline: boolean;
  onUnreadChange: (count: number) => void;
  onMemberCountChange: (count: number) => void;
}> = ({ client, roomId, offline, onUnreadChange, onMemberCountChange }) => {
  const t = useTranslations('matrixChat');
  const { room, events, edits, joinFailed, canLoadOlder, loadingOlder, loadOlder, send, sendImage, resend } =
    useRoomTimeline(client, roomId);
  const { pinnedIds, canPin, canRedact, redact, togglePin } = useRoomModeration(client, room);
  const [draft, setDraft] = useState('');
  const [toRedact, setToRedact] = useState<MatrixEvent | null>(null);
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [actionFailed, setActionFailed] = useState(false);
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [sendingImage, setSendingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The last message read before this visit; "New messages" is drawn below it.
  const [readMarker, setReadMarker] = useState<string | null | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  // Whether the message list is on screen; the chat can sit below the fold.
  const listOnScreen = useRef(false);
  const heightBeforeOlder = useRef<number | null>(null);
  const ownUserId = client.getUserId();

  useEffect(() => {
    if (room && readMarker === undefined && ownUserId) setReadMarker(room.getEventReadUpTo(ownUserId) ?? null);
  }, [room, readMarker, ownUserId]);

  // New messages scroll into view while the reader is at the bottom; older
  // messages loaded above keep the current message where it is.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (heightBeforeOlder.current !== null) {
      list.scrollTop += list.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    } else if (stickToBottom.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [events]);

  // On phones the chat loads in a hidden tab, where nothing can scroll. When the
  // list gets its size (the tab opens, the window turns), keep the newest in view.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [room]);

  // Unread count as the homeserver computes it from read receipts and push rules.
  useEffect(() => {
    if (!room) return undefined;
    const update = () => onUnreadChange(room.getUnreadNotificationCount(NotificationCountType.Total));
    update();
    room.on(RoomEvent.UnreadNotifications, update);
    return () => {
      room.off(RoomEvent.UnreadNotifications, update);
    };
  }, [room, onUnreadChange]);

  // The header shows how many people are in the room.
  useEffect(() => {
    if (!room) return undefined;
    const update = () => onMemberCountChange(room.getJoinedMemberCount());
    update();
    room.currentState.on(RoomStateEvent.Members, update);
    return () => {
      room.currentState.off(RoomStateEvent.Members, update);
    };
  }, [room, onMemberCountChange]);

  // Someone reading the newest messages in a visible tab, with the chat on
  // screen, has read them: send a read receipt (m.read) for the last message,
  // which resets the unread count on the server and so on every device.
  const markRead = useCallback(() => {
    const last = events[events.length - 1];
    const lastId = last?.getId();
    if (!room || !last || !lastId || last.status || !ownUserId) return;
    if (!stickToBottom.current || !listOnScreen.current || document.visibilityState !== 'visible') return;
    if (last.getSender() === ownUserId || room.hasUserReadEvent(ownUserId, lastId)) return;
    client.sendReadReceipt(last).catch((error) => console.warn('Could not send read receipt', error));
  }, [client, room, events, ownUserId]);

  useEffect(() => {
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [markRead]);

  // Messages that arrived while the chat was scrolled out of view count as read
  // once at least half of the message list comes into view.
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;
  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      listOnScreen.current = true;
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        listOnScreen.current = entry.isIntersecting;
        if (entry.isIntersecting) markReadRef.current();
      },
      { threshold: 0.5 }
    );
    observer.observe(list);
    return () => observer.disconnect();
  }, [room]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    const wasAtBottom = stickToBottom.current;
    stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < STICK_TO_BOTTOM_PX;
    if (stickToBottom.current && !wasAtBottom) markRead();
  };

  const handleLoadOlder = () => {
    heightBeforeOlder.current = listRef.current?.scrollHeight ?? null;
    loadOlder().then((loaded) => {
      // Nothing was added above, so the next update must not shift the list.
      if (!loaded) heightBeforeOlder.current = null;
    });
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    stickToBottom.current = true;
    send(text).catch((error) => console.error('Could not send the chat message', error));
  };

  // The preview's blob URL lives as long as the preview.
  useEffect(() => {
    if (!pendingImage) return undefined;
    return () => URL.revokeObjectURL(pendingImage.previewUrl);
  }, [pendingImage]);

  const handleImagePicked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset, so picking the same file again fires a change.
    event.target.value = '';
    if (!file) return;
    const check = validateImageFile(file);
    if (check !== 'ok') {
      setImageError(t(IMAGE_CHECK_MESSAGES[check]));
      return;
    }
    setPendingImage({ file, previewUrl: URL.createObjectURL(file) });
  };

  const sendPendingImage = () => {
    if (!pendingImage || sendingImage) return;
    setSendingImage(true);
    stickToBottom.current = true;
    // Once uploaded, the preview closes: a failed send then shows on the message
    // itself ("Send again"), so the image cannot end up in the room twice.
    let uploaded = false;
    sendImage(pendingImage.file, () => {
      uploaded = true;
      setPendingImage(null);
    })
      .catch((error) => {
        console.error('Could not send the chat image', error);
        if (error instanceof ImageTooLargeError) setImageError(t('image_too_large'));
        else if (!uploaded) setImageError(t('image_send_failed'));
      })
      .finally(() => setSendingImage(false));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit();
  };

  // The server has the last word on permissions (M_FORBIDDEN); say so if it refuses.
  const reportFailure = (error: unknown) => {
    console.error('Chat moderation action failed', error);
    setActionFailed(true);
  };

  const confirmRedact = () => {
    const event = toRedact;
    setToRedact(null);
    if (event) redact(event).catch(reportFailure);
  };

  const handleTogglePin = (eventId: string) => {
    togglePin(eventId).catch(reportFailure);
  };

  const closeSheet = useCallback(() => setSheet(null), []);

  if (joinFailed) return <PanelMessage>{t('join_failed')}</PanelMessage>;
  if (!room) {
    return (
      <PanelMessage>
        <Loading />
      </PanelMessage>
    );
  }

  const senderName = (event: MatrixEvent) => {
    const sender = event.getSender() ?? '';
    return room.getMember(sender)?.name ?? sender;
  };
  const sheetEventId = sheet?.event.getId() ?? '';
  const lastIndex = events.length - 1;

  return (
    <>
      {offline && (
        <p className="flex items-center gap-2 border-b border-border-primary bg-bg-secondary px-4 py-2 text-xs text-label-secondary">
          <MdWifiOff aria-hidden="true" className="shrink-0 text-warning" />
          {t('offline')}
        </p>
      )}
      <PinnedMessages
        client={client}
        room={room}
        pinnedIds={pinnedIds}
        events={events}
        canPin={canPin}
        onUnpin={handleTogglePin}
      />
      <div
        ref={listRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
        role="log"
        aria-live="polite"
        aria-label={t('title')}
      >
        {events.length === 0 && !canLoadOlder ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
            <p className="font-semibold text-label-primary">{t('empty_title')}</p>
            <p className="text-sm text-label-secondary">{t('empty_hint')}</p>
          </div>
        ) : (
          <>
            <div className="mb-2 flex justify-center">
              {canLoadOlder ? (
                <button
                  type="button"
                  onClick={handleLoadOlder}
                  disabled={loadingOlder}
                  className="text-xs text-label-secondary underline hover:text-brand disabled:no-underline"
                >
                  {loadingOlder ? t('loading_older') : t('load_older')}
                </button>
              ) : (
                <span className="text-xs text-label-secondary">{t('no_more')}</span>
              )}
            </div>
            <ul className="flex flex-col gap-1">
              {events.map((event, index) => {
                const sender = event.getSender() ?? '';
                const eventId = event.getId();
                const next = events[index + 1];
                const showDivider =
                  !!readMarker && eventId === readMarker && index < lastIndex && next?.getSender() !== ownUserId;
                return (
                  <Fragment key={eventId ?? event.getTxnId()}>
                    <ChatMessage
                        client={client}
                        room={room}
                        event={event}
                        edits={edits}
                        senderName={senderName(event)}
                        isInstructor={room.getMember(sender)?.powerLevel === INSTRUCTOR_POWER_LEVEL}
                        isOwn={sender === ownUserId}
                        onResend={resend}
                        canRedact={canRedact(event)}
                        onRedact={setToRedact}
                        canPin={canPin}
                        isPinned={pinnedIds.includes(eventId ?? '')}
                        onTogglePin={handleTogglePin}
                      onLongPress={(target, preview) => setSheet({ event: target, preview })}
                    />
                    {showDivider && (
                      <li role="separator" className="my-2 flex items-center gap-3 px-2 text-xs font-semibold text-brand">
                        <span aria-hidden="true" className="h-px flex-1 bg-brand" />
                        {t('new_messages')}
                        <span aria-hidden="true" className="h-px flex-1 bg-brand" />
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ul>
          </>
        )}
      </div>
      {pendingImage && (
        // Wraps on narrow panels (phones): picture and text first, the buttons below.
        <div className="flex flex-wrap items-center gap-3 border-t border-border-primary px-3 pt-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL */}
          <img
            src={pendingImage.previewUrl}
            alt={t('image_preview_alt')}
            className="h-16 w-16 shrink-0 rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1 basis-40">
            <p className="truncate text-sm text-label-primary">{pendingImage.file.name}</p>
            <p className="text-xs text-label-secondary">
              {sendingImage
                ? t('image_sending')
                : t(shouldStripMetadata(pendingImage.file.type) ? 'image_metadata_hint' : 'image_gif_unchanged_hint')}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 gap-2">
            <Button className="whitespace-nowrap" onClick={() => setPendingImage(null)} disabled={sendingImage}>
              {t('image_cancel')}
            </Button>
            <Button className="whitespace-nowrap" filled onClick={sendPendingImage} disabled={sendingImage || offline}>
              {t('image_send')}
            </Button>
          </div>
        </div>
      )}
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-border-primary p-3">
        <input
          ref={fileInputRef}
          type="file"
          accept={UPLOADABLE_IMAGE_TYPES.join(',')}
          onChange={handleImagePicked}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sendingImage || offline}
          title={t('attach_image')}
          aria-label={t('attach_image')}
          className="flex h-10 w-8 shrink-0 items-center justify-center rounded-xl text-label-secondary hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
        >
          <MdImage aria-hidden="true" className="h-6 w-6" />
        </button>
        <label htmlFor="course-chat-composer" className="sr-only">
          {t('composer_label')}
        </label>
        <textarea
          id="course-chat-composer"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={t('composer_placeholder')}
          className="max-h-32 min-h-[2.5rem] flex-1 resize-none rounded-xl bg-bg-secondary px-3 py-2 text-sm text-label-primary placeholder:text-label-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        />
        <Button type="submit" filled disabled={!draft.trim()}>
          {t('send')}
        </Button>
      </form>
      {sheet && (
        <MessageActionSheet
          preview={sheet.preview}
          senderName={senderName(sheet.event)}
          showPin={canPin && !!sheetEventId && !sheet.event.status && !sheet.event.isRedacted()}
          isPinned={pinnedIds.includes(sheetEventId)}
          canRedact={canRedact(sheet.event)}
          onTogglePin={() => handleTogglePin(sheetEventId)}
          onRedact={() => setToRedact(sheet.event)}
          onClose={closeSheet}
        />
      )}
      <QuestionConfirmationDialog
        open={toRedact !== null}
        title={t('delete_title')}
        question={t('delete_question')}
        confirmationText={t('delete')}
        onClose={() => setToRedact(null)}
        onConfirm={confirmRedact}
      />
      <NotificationSnackbar
        open={imageError !== null}
        onClose={() => setImageError(null)}
        message={imageError ?? ''}
        duration={5000}
      />
      <NotificationSnackbar
        open={actionFailed}
        onClose={() => setActionFailed(false)}
        message={t('action_failed')}
        duration={5000}
      />
    </>
  );
};

/** A state of the panel that is not the timeline: centred in the panel body. */
const PanelMessage: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center text-label-secondary">
    {children}
  </div>
);

interface CourseChatProps {
  roomId: string;
  courseTitle: string;
  /** The same room in Element; the header links to it. */
  elementHref?: string | null;
  onUnreadChange?: (count: number) => void;
  /** Whether the panel is shown at full height; only with `onToggleExpanded`. */
  expanded?: boolean;
  /** Shows a button at the right of the header that grows or shrinks the panel. */
  onToggleExpanded?: () => void;
}

/**
 * The course's Matrix room as a panel that fills its container: at the bottom
 * of the course page, or beside the chat list on the chats page. Load it with
 * next/dynamic and `ssr: false`; it runs a sync loop in the browser.
 */
const CourseChat: FC<CourseChatProps> = ({
  roomId,
  courseTitle,
  elementHref,
  onUnreadChange,
  expanded = false,
  onToggleExpanded,
}) => {
  const t = useTranslations('matrixChat');
  const router = useRouter();
  const status = useMatrixClient();
  const [unread, setUnread] = useState(0);
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [loginHref, setLoginHref] = useState('/matrix/login');
  const connected = status.state === 'ready' || status.state === 'offline';

  useEffect(() => {
    setLoginHref(`/matrix/login?returnTo=${encodeURIComponent(router.asPath)}`);
  }, [router.asPath]);

  // The login opens in a popup so this page stays as it is; when the browser
  // blocks the popup, the link logs in in this tab instead.
  const connectInPopup = (event: MouseEvent<HTMLAnchorElement>) => {
    if (openMatrixLoginPopup(loginHref)) event.preventDefault();
  };

  // The count is only known while connected; before that there is nothing to show.
  const shownUnread = connected ? unread : 0;
  useEffect(() => {
    onUnreadChange?.(shownUnread);
  }, [shownUnread, onUnreadChange]);

  if (status.state === 'unavailable') return null;

  let content;
  if (connected) {
    content = (
      <ChatRoom
        client={status.client}
        roomId={roomId}
        offline={status.state === 'offline'}
        onUnreadChange={setUnread}
        onMemberCountChange={setMemberCount}
      />
    );
  } else if (status.state === 'needs-login') {
    content = (
      <PanelMessage>
        <p className="max-w-xs text-label-primary">{t('connect_intro')}</p>
        <Button as="a" href={loginHref} onClick={connectInPopup} filled>
          {t('connect_button')}
        </Button>
      </PanelMessage>
    );
  } else if (status.state === 'error') {
    content = (
      <PanelMessage>
        <p className="max-w-xs text-label-primary">{t('connect_failed')}</p>
        <Button onClick={() => window.location.reload()}>{t('try_again')}</Button>
      </PanelMessage>
    );
  } else if (status.state === 'other-tab') {
    content = (
      <PanelMessage>
        <p className="max-w-xs">{t('other_tab')}</p>
      </PanelMessage>
    );
  } else {
    content = (
      <PanelMessage>
        <Loading />
        <span>{t('connecting')}</span>
      </PanelMessage>
    );
  }

  const subtitle =
    connected && memberCount !== null ? `${courseTitle} · ${t('members', { count: memberCount })}` : courseTitle;

  return (
    <section
      aria-labelledby="course-chat-title"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border-primary bg-bg-card text-label-primary"
    >
      <header className="flex items-start gap-3 border-b border-border-primary px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 id="course-chat-title" className="flex items-center gap-2 text-base font-bold">
            {t('title')}
            {shownUnread > 0 && (
              <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white">
                {t('unread', { count: shownUnread })}
              </span>
            )}
          </h2>
          <p className="truncate text-xs text-label-secondary">{subtitle}</p>
        </div>
        {elementHref && (
          <a
            href={elementHref}
            target="_blank"
            rel="noopener noreferrer"
            title={t('open_in_element')}
            aria-label={t('open_in_element')}
            className="rounded-md p-1 text-label-secondary hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <MdOpenInNew aria-hidden="true" className="h-5 w-5" />
          </a>
        )}
        {onToggleExpanded && (
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            title={t(expanded ? 'collapse' : 'expand')}
            aria-label={t(expanded ? 'collapse' : 'expand')}
            className="rounded-md p-1 text-label-secondary hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {expanded ? (
              <MdCloseFullscreen aria-hidden="true" className="h-5 w-5" />
            ) : (
              <MdOpenInFull aria-hidden="true" className="h-5 w-5" />
            )}
          </button>
        )}
      </header>
      {content}
    </section>
  );
};

export default CourseChat;
