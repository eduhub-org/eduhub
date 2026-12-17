import { FC, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdExpandLess, MdExpandMore, MdPushPin } from 'react-icons/md';
import { EventType, RoomEvent } from 'matrix-js-sdk';
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';

interface PinnedMessage {
  id: string;
  sender: string;
  body: string | null; // null: deleted or not loadable
}

interface PinnedMessagesProps {
  client: MatrixClient;
  room: Room;
  pinnedIds: string[];
  /** The loaded timeline, so pins that are already loaded need no extra request. */
  events: MatrixEvent[];
  canPin: boolean;
  onUnpin: (eventId: string) => void;
}

const bodyOf = (content: Record<string, unknown> | undefined): string | null =>
  typeof content?.body === 'string' ? content.body : null;

/**
 * Announcements pinned by the instructors, newest pin first, above the timeline.
 * Folded into one line by default, so they never take the room of the messages;
 * a click unfolds them in full.
 */
const PinnedMessages: FC<PinnedMessagesProps> = ({ client, room, pinnedIds, events, canPin, onUnpin }) => {
  const t = useTranslations('matrixChat');
  const [messages, setMessages] = useState<PinnedMessage[]>([]);
  // Pins fetched from the server, so new messages in the timeline do not fetch them again.
  const fetched = useRef(new Map<string, PinnedMessage>());
  const [redactions, setRedactions] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  // A pin deleted after it was fetched has to be fetched again to show as
  // deleted. RoomEvent.Redaction only fires for messages in the loaded
  // timeline, so watch the redaction events themselves as they arrive.
  useEffect(() => {
    const onTimeline = (event: MatrixEvent, eventRoom: Room | undefined) => {
      if (eventRoom?.roomId !== room.roomId || event.getType() !== EventType.RoomRedaction) return;
      const redacts = event.event.redacts ?? (event.getContent().redacts as string | undefined);
      if (redacts && fetched.current.delete(redacts)) setRedactions((count) => count + 1);
    };
    room.on(RoomEvent.Timeline, onTimeline);
    return () => {
      room.off(RoomEvent.Timeline, onTimeline);
    };
  }, [room]);

  useEffect(() => {
    let cancelled = false;
    const resolve = async (id: string): Promise<PinnedMessage> => {
      const loaded = room.findEventById(id);
      if (loaded) {
        return { id, sender: loaded.getSender() ?? '', body: loaded.isRedacted() ? null : bodyOf(loaded.getContent()) };
      }
      const cached = fetched.current.get(id);
      if (cached) return cached;
      try {
        // An older announcement is usually not in the loaded timeline:
        // GET /rooms/{roomId}/event/{eventId}
        const raw = await client.fetchRoomEvent(room.roomId, id);
        const message = { id, sender: raw.sender ?? '', body: bodyOf(raw.content as Record<string, unknown>) };
        fetched.current.set(id, message);
        return message;
      } catch {
        // Not cached: offline now does not mean deleted later.
        return { id, sender: '', body: null };
      }
    };
    Promise.all([...pinnedIds].reverse().map(resolve)).then((resolved) => {
      if (!cancelled) setMessages(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [client, room, pinnedIds, events, redactions]);

  if (messages.length === 0) return null;

  const senderName = (message: PinnedMessage) => room.getMember(message.sender)?.name ?? message.sender;
  const newest = messages[0];

  return (
    // Capped relative to the chat panel, so even unfolded pins leave room for
    // the newest messages and the composer; the list scrolls within that.
    <section aria-label={t('pinned_title')} className="flex max-h-[45%] shrink-0 flex-col border-b border-border-primary">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls={listId}
        title={t(expanded ? 'pinned_hide' : 'pinned_show')}
        className="flex w-full shrink-0 items-center gap-2 px-4 py-2 text-left text-xs hover:bg-[color-mix(in_srgb,var(--eduhub-warning)_10%,transparent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
      >
        <MdPushPin aria-hidden="true" className="h-4 w-4 shrink-0 text-warning" />
        <span className="shrink-0 font-semibold text-warning">{t('pinned_count', { count: messages.length })}</span>
        {!expanded && (
          <span className={`min-w-0 flex-1 truncate text-label-secondary ${newest.body === null ? 'italic' : ''}`}>
            {newest.body ?? t('deleted')}
          </span>
        )}
        {expanded && <span className="flex-1" />}
        {expanded ? (
          <MdExpandLess aria-hidden="true" className="h-4 w-4 shrink-0 text-label-secondary" />
        ) : (
          <MdExpandMore aria-hidden="true" className="h-4 w-4 shrink-0 text-label-secondary" />
        )}
      </button>
      {expanded && (
        <ul id={listId} className="flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pb-3">
          {messages.map((message) => (
            <li
              key={message.id}
              className="flex items-start gap-3 rounded-xl border border-[color-mix(in_srgb,var(--eduhub-warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--eduhub-warning)_10%,transparent)] px-3 py-2 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-warning">{senderName(message)}</p>
                <p
                  className={`mt-0.5 whitespace-pre-wrap break-words text-label-primary ${
                    message.body === null ? 'italic opacity-80' : ''
                  }`}
                >
                  {message.body ?? t('deleted')}
                </p>
              </div>
              {canPin && (
                <button
                  type="button"
                  onClick={() => onUnpin(message.id)}
                  className="shrink-0 text-xs text-label-secondary underline hover:text-brand"
                >
                  {t('unpin')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default PinnedMessages;
