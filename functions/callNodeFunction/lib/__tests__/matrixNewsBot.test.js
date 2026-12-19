import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { newsBotConfig, sendNewsMessage, sendNewsThreadReply } from '../matrixNewsBot.js';

const realFetch = global.fetch;
const saved = { ...process.env };
const BOT = { homeserverUrl: 'https://matrix.example.org', accessToken: 'news-bot-token' };
const ROOM = '!news:example.org';

const answer = (status, payload) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => payload,
});

describe('matrixNewsBot', () => {
  beforeEach(() => {
    global.fetch = jest.fn(async () => answer(200, { event_id: '$posted' }));
  });

  afterEach(() => {
    global.fetch = realFetch;
    process.env = { ...saved };
  });

  it('sends a message with a plain and an HTML body as the News bot, idempotent by transaction ID', async () => {
    const eventId = await sendNewsMessage(BOT, {
      roomId: ROOM,
      body: 'Hallo',
      formattedBody: '<p>Hallo</p>',
      txnId: 'eduhub-event-announcement-7',
    });

    expect(eventId).toBe('$posted');
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe(
      'https://matrix.example.org/_matrix/client/v3/rooms/!news%3Aexample.org/send/m.room.message/eduhub-event-announcement-7'
    );
    expect(init.method).toBe('PUT');
    expect(init.headers.Authorization).toBe('Bearer news-bot-token');
    expect(JSON.parse(init.body)).toEqual({
      msgtype: 'm.text',
      body: 'Hallo',
      format: 'org.matrix.custom.html',
      formatted_body: '<p>Hallo</p>',
    });
  });

  it('sends a thread reply to a posted message', async () => {
    await sendNewsThreadReply(BOT, {
      roomId: ROOM,
      threadRootId: '$root',
      body: 'Neue Zeit',
      formattedBody: '<p>Neue Zeit</p>',
      txnId: 'eduhub-correction-7-1',
    });

    const [, init] = global.fetch.mock.calls[0];
    expect(JSON.parse(init.body)['m.relates_to']).toEqual({
      rel_type: 'm.thread',
      event_id: '$root',
      is_falling_back: true,
      'm.in_reply_to': { event_id: '$root' },
    });
  });

  it('throws the Matrix error, e.g. when the bot is not in the room', async () => {
    global.fetch = jest.fn(async () =>
      answer(403, { errcode: 'M_FORBIDDEN', error: 'User @news:example.org not in room' })
    );

    await expect(
      sendNewsMessage(BOT, { roomId: ROOM, body: 'x', formattedBody: 'x', txnId: 't' })
    ).rejects.toThrow('M_FORBIDDEN: User @news:example.org not in room');
  });

  describe('newsBotConfig', () => {
    it('reads the homeserver and the News bot token, never the admin token', () => {
      process.env.MATRIX_HOMESERVER_URL = ' https://matrix.example.org/ ';
      process.env.MATRIX_NEWS_BOT_ACCESS_TOKEN = ' bot ';
      process.env.MATRIX_ADMIN_ACCESS_TOKEN = 'admin';

      expect(newsBotConfig()).toEqual({ homeserverUrl: 'https://matrix.example.org', accessToken: 'bot' });
    });

    it('says which variable is missing', () => {
      process.env.MATRIX_HOMESERVER_URL = 'https://matrix.example.org';
      delete process.env.MATRIX_NEWS_BOT_ACCESS_TOKEN;
      process.env.MATRIX_ADMIN_ACCESS_TOKEN = 'admin';

      expect(() => newsBotConfig()).toThrow('MATRIX_NEWS_BOT_ACCESS_TOKEN is not set');

      process.env.MATRIX_NEWS_BOT_ACCESS_TOKEN = 'bot';
      delete process.env.MATRIX_HOMESERVER_URL;
      expect(() => newsBotConfig()).toThrow('MATRIX_HOMESERVER_URL is not set');
    });
  });
});
