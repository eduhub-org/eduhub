import { useEffect, useState } from 'react';
import { ClientEvent, EventType, NotificationCountType, RoomEvent } from 'matrix-js-sdk';
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';

export interface CourseChatSummary {
  /** Whether the user has joined the room; before that the homeserver tells nothing about it. */
  joined: boolean;
  unread: number;
  /** The newest message, for the list's preview line. */
  last: { senderId: string; senderName: string; body: string | null; isImage: boolean; ts: number } | null;
}

const lastMessage = (room: Room): CourseChatSummary['last'] => {
  const events: MatrixEvent[] = room.getLiveTimeline().getEvents();
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event.getType() !== EventType.RoomMessage || event.isRedacted() || event.isRelation('m.replace')) continue;
    const content = event.getContent();
    const senderId = event.getSender() ?? '';
    return {
      senderId,
      senderName: room.getMember(senderId)?.name ?? senderId,
      body: typeof content.body === 'string' ? content.body : null,
      isImage: content.msgtype === 'm.image',
      ts: event.getTs(),
    };
  }
  return null;
};

export const summarizeRoom = (client: MatrixClient, roomId: string): CourseChatSummary => {
  const room = client.getRoom(roomId);
  if (!room || room.getMyMembership() !== 'join') return { joined: false, unread: 0, last: null };
  return {
    joined: true,
    unread: room.getUnreadNotificationCount(NotificationCountType.Total),
    last: lastMessage(room),
  };
};

/**
 * Unread count and newest message of each course room, kept current as the
 * client syncs. Pass null while no client runs.
 */
export const useCourseChatSummaries = (client: MatrixClient | null, roomIds: string[]) => {
  const [summaries, setSummaries] = useState<Map<string, CourseChatSummary>>(new Map());
  const key = roomIds.join(',');

  useEffect(() => {
    if (!client) {
      setSummaries(new Map());
      return undefined;
    }
    const ids = key ? key.split(',') : [];
    const update = () => setSummaries(new Map(ids.map((id) => [id, summarizeRoom(client, id)])));
    update();
    // Room events the client passes on; the unread count itself changes with each sync.
    client.on(ClientEvent.Sync, update);
    client.on(RoomEvent.Timeline, update);
    client.on(RoomEvent.Receipt, update);
    client.on(RoomEvent.MyMembership, update);
    client.on(RoomEvent.Redaction, update);
    return () => {
      client.off(ClientEvent.Sync, update);
      client.off(RoomEvent.Timeline, update);
      client.off(RoomEvent.Receipt, update);
      client.off(RoomEvent.MyMembership, update);
      client.off(RoomEvent.Redaction, update);
    };
  }, [client, key]);

  return summaries;
};
