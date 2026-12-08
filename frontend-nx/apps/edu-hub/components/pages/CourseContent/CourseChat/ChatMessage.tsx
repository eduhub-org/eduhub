import { FC, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MdDeleteOutline, MdOutlinePushPin, MdPushPin } from 'react-icons/md';
import { EventStatus, EventType, MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';

import MatrixImage from './MatrixImage';
import ReplyQuote from './ReplyQuote';
import { displayContent, replyToEventId, stripReplyFallback } from './messageContent';
import { avatarColorClass, initials } from './senderAvatar';

interface ChatMessageProps {
  client: MatrixClient;
  room: Room;
  event: MatrixEvent;
  /** Newest edit per original message id (see useRoomTimeline). */
  edits: Map<string, MatrixEvent>;
  senderName: string;
  /** Instructors have power level 50 in a course room (see createMatrixRoom). */
  isInstructor: boolean;
  isOwn: boolean;
  onResend: (event: MatrixEvent) => void;
  /** Shown only when the signed-in user may delete this message. */
  canRedact: boolean;
  onRedact: (event: MatrixEvent) => void;
  /** Shown only when the signed-in user may change the room's pins. */
  canPin: boolean;
  isPinned: boolean;
  onTogglePin: (eventId: string) => void;
  /** Touch screens have no hover: a long press opens the actions as a sheet instead. */
  onLongPress: (event: MatrixEvent, preview: string) => void;
}

/** How long (ms) a finger has to rest on a message to open its actions. */
const LONG_PRESS_MS = 500;

const ACTION_BUTTON =
  'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-bg-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

const ChatMessage: FC<ChatMessageProps> = ({
  client,
  room,
  event,
  edits,
  senderName,
  isInstructor,
  isOwn,
  onResend,
  canRedact,
  onRedact,
  canPin,
  isPinned,
  onTogglePin,
  onLongPress,
}) => {
  const t = useTranslations('matrixChat');
  const locale = useLocale();
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string | null>(null);
  const longPressed = useRef(false);
  const date = event.getDate();
  const time = date ? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '';
  const fullDate = date ? date.toLocaleString(locale) : undefined;
  const eventId = event.getId();
  const sender = event.getSender() ?? '';

  const replyTo = replyToEventId(event);
  let body: string;
  let isPlaceholder = false;
  let edited = false;
  let imageUrl: string | null = null;
  if (event.isRedacted()) {
    body = t('deleted');
    isPlaceholder = true;
  } else if (event.getType() === EventType.RoomMessageEncrypted) {
    body = t('encrypted');
    isPlaceholder = true;
  } else {
    const shown = displayContent(event, edits);
    edited = shown.edited;
    const { content } = shown;
    if (content.msgtype === 'm.image' && typeof content.url === 'string') imageUrl = content.url;
    if (typeof content.body === 'string') {
      body = replyTo ? stripReplyFallback(content.body) : content.body;
    } else {
      body = t('unsupported');
      isPlaceholder = true;
    }
  }

  const isSending = event.status === EventStatus.SENDING || event.status === EventStatus.QUEUED;
  const notSent = event.status === EventStatus.NOT_SENT;
  const showPin = canPin && !!eventId && !event.status && !event.isRedacted();
  const hasActions = showPin || canRedact;

  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const startPress = (pointerType: string) => {
    lastPointer.current = pointerType;
    if (!hasActions || pointerType !== 'touch') return;
    cancelPress();
    longPressed.current = false;
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      onLongPress(event, imageUrl ? t('image_preview') : body);
    }, LONG_PRESS_MS);
  };

  return (
    <li
      className="group relative flex gap-3 rounded-xl px-2 py-2 hover:bg-bg-secondary focus-within:bg-bg-secondary"
      onPointerDown={(e) => startPress(e.pointerType)}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onTouchEnd={(e) => {
        // The sheet is already open under the finger: lifting it must not click
        // whatever of the sheet lies there (its backdrop, or worse, Delete).
        if (longPressed.current) e.preventDefault();
        longPressed.current = false;
      }}
      onContextMenu={(e) => {
        // A long press on a phone would otherwise also open the browser's own menu.
        if (hasActions && lastPointer.current === 'touch') e.preventDefault();
      }}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${avatarColorClass(sender)}`}
      >
        {initials(senderName)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-label-secondary">
          <span className="text-sm font-semibold text-label-primary">{isOwn ? t('you') : senderName}</span>
          {isInstructor && (
            <span className="rounded-full border border-brand px-2 py-px text-[11px] font-medium text-brand">
              {t('role_instructor')}
            </span>
          )}
          <time dateTime={date?.toISOString()} title={fullDate}>
            {time}
          </time>
          {edited && <span>({t('edited')})</span>}
          {isPinned && (
            <span className="inline-flex items-center gap-0.5 text-warning">
              <MdPushPin aria-hidden="true" />
              {t('pinned_badge')}
            </span>
          )}
        </div>
        <div
          className={`mt-1 whitespace-pre-wrap break-words text-sm text-label-primary ${
            isPlaceholder ? 'italic opacity-80' : ''
          } ${isSending ? 'opacity-60' : ''}`}
        >
          {replyTo && !event.isRedacted() && <ReplyQuote client={client} room={room} eventId={replyTo} />}
          {imageUrl ? <MatrixImage client={client} mxcUrl={imageUrl} alt={body} /> : <p>{body}</p>}
        </div>
        {isSending && <span className="mt-1 block text-xs text-label-secondary">{t('sending')}</span>}
        {notSent && (
          <span className="mt-1 block text-xs text-error">
            {t('not_sent')}{' '}
            <button type="button" className="underline" onClick={() => onResend(event)}>
              {t('retry')}
            </button>
          </span>
        )}
      </div>
      {hasActions && (
        // Shown on hover and on keyboard focus; touch screens use the long-press sheet.
        <div className="absolute right-2 top-1 flex gap-1 rounded-lg border border-border-primary bg-bg-card p-0.5 opacity-0 shadow-lg transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:hidden">
          {showPin && eventId && (
            <button type="button" className={`${ACTION_BUTTON} text-label-primary hover:text-brand`} onClick={() => onTogglePin(eventId)}>
              {isPinned ? <MdPushPin aria-hidden="true" /> : <MdOutlinePushPin aria-hidden="true" />}
              {isPinned ? t('unpin') : t('pin')}
            </button>
          )}
          {canRedact && (
            <button
              type="button"
              className={`${ACTION_BUTTON} text-error`}
              onClick={() => onRedact(event)}
            >
              <MdDeleteOutline aria-hidden="true" />
              {t('delete')}
            </button>
          )}
        </div>
      )}
    </li>
  );
};

export default ChatMessage;
