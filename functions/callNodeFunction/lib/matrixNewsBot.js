import { matrixConfig } from './config.js';
import { fetchMatrixWithRateLimitRetry } from './matrixInvite.js';
import { parseMatrixResponse } from './matrixRoomUtils.js';

/**
 * The News bot (#2349, ADR 0014): the dedicated Matrix account that posts
 * Event Announcements, their corrections and notices into the News Channel.
 * It authenticates with its own token, never the Matrix admin token the room
 * functions use, so it can do nothing outside the rooms it was invited to.
 */

export const NEWS_BOT_TOKEN_ENV = 'MATRIX_NEWS_BOT_ACCESS_TOKEN';

/**
 * The homeserver and the News bot's token. Throws an error that names the
 * missing variable, so the caller can show it.
 * @returns {{ homeserverUrl: string, accessToken: string }}
 */
export function newsBotConfig() {
  const { homeserverUrl, newsBotAccessToken: accessToken } = matrixConfig();
  if (!accessToken) throw new Error(`${NEWS_BOT_TOKEN_ENV} is not set`);
  if (!homeserverUrl) throw new Error('MATRIX_HOMESERVER_URL is not set');
  return { homeserverUrl: homeserverUrl.replace(/\/+$/, ''), accessToken };
}

/**
 * Sends `content` as an m.room.message. The transaction ID makes a repeated
 * send with the same ID return the first event instead of posting twice
 * (Synapse remembers it for a while per access token).
 * @returns {Promise<string>} the Matrix event ID
 */
async function send({ homeserverUrl, accessToken }, { roomId, txnId, content, signal }) {
  const url = `${homeserverUrl}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${encodeURIComponent(txnId)}`;
  const response = await fetchMatrixWithRateLimitRetry(
    url,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    },
    signal
  );
  let payload;
  try {
    payload = await parseMatrixResponse(response);
  } catch (error) {
    throw new Error(error.errcode ? `${error.errcode}: ${error.message}` : error.message);
  }
  if (!payload?.event_id) throw new Error('Matrix returned no event ID');
  return payload.event_id;
}

const textContent = (body, formattedBody) => ({
  msgtype: 'm.text',
  body,
  format: 'org.matrix.custom.html',
  formatted_body: formattedBody,
});

/**
 * Posts a message with a plain and an HTML body in `roomId`.
 * @param {{ homeserverUrl: string, accessToken: string }} bot from newsBotConfig()
 * @param {{ roomId: string, body: string, formattedBody: string, txnId: string, signal?: AbortSignal }} message
 * @returns {Promise<string>} the Matrix event ID
 */
export const sendNewsMessage = (bot, { roomId, body, formattedBody, txnId, signal }) =>
  send(bot, { roomId, txnId, signal, content: textContent(body, formattedBody) });

/**
 * Posts a reply in the thread of `threadRootId`, e.g. an Announcement
 * Correction under its Event Announcement. Clients without threads show it as
 * an ordinary reply.
 * @param {{ homeserverUrl: string, accessToken: string }} bot from newsBotConfig()
 * @param {{ roomId: string, threadRootId: string, body: string, formattedBody: string, txnId: string, signal?: AbortSignal }} message
 * @returns {Promise<string>} the Matrix event ID
 */
export const sendNewsThreadReply = (bot, { roomId, threadRootId, body, formattedBody, txnId, signal }) =>
  send(bot, {
    roomId,
    txnId,
    signal,
    content: {
      ...textContent(body, formattedBody),
      'm.relates_to': {
        rel_type: 'm.thread',
        event_id: threadRootId,
        is_falling_back: true,
        'm.in_reply_to': { event_id: threadRootId },
      },
    },
  });
