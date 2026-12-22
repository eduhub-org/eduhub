import {
  buildEventsIcal,
  feedGeo,
  feedLocation,
  htmlToPlainText,
  IcalFeedEvent,
  IcalFeedSession,
  labelLookup,
  registrationKind,
} from './eventsIcal';
import { generateICalString } from './icalExport';

jest.mock('./filehandling', () => ({
  getPublicImageUrl: (filePath: string | null) => (filePath ? `https://cdn.example/${filePath}` : null),
}));

const NOW = new Date('2026-09-28T10:00:00Z');

const KIEL = { id: 10, locationOption: 'KIEL', defaultSessionAddress: 'Wissenschaftspark', defaultSessionAddressId: null };
const ONLINE = { id: 11, locationOption: 'ONLINE', defaultSessionAddress: '', defaultSessionAddressId: null };

const session = (id: number, start: string, end: string | null, overrides: Partial<IcalFeedSession> = {}): IcalFeedSession => ({
  id,
  title: `Session ${id}`,
  startDateTime: start,
  endDateTime: end,
  programId: null,
  SessionAddresses: [{ id: id * 100, address: '', locationAddressId: null, CourseLocation: KIEL }],
  ...overrides,
});

const event = (id: number, sessions: IcalFeedSession[], overrides: Partial<IcalFeedEvent> = {}): IcalFeedEvent => ({
  id,
  title: `Event ${id}`,
  tagline: null,
  created_at: '2026-08-01T12:00:00Z',
  CourseLocations: [KIEL],
  Sessions: sessions,
  ...overrides,
});

const OPTIONS = {
  calendarName: 'EduHub Events',
  baseUrl: 'https://edu.example',
  addressMap: new Map<number, { address: string; shortLabel?: string | null }>(),
  renderPlainText: (markdown: string) => markdown,
  now: NOW,
};

/** The calendar with folded lines joined back up, split into lines. */
const lines = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n');
const vevents = (ics: string) => ics.split('BEGIN:VEVENT').slice(1);

describe('buildEventsIcal', () => {
  it('writes one entry per upcoming session and skips sessions that have ended', () => {
    const ics = buildEventsIcal(
      [
        event(1, [
          session(1, '2026-09-27T08:00:00Z', '2026-09-27T10:00:00Z'),
          session(2, '2026-09-28T08:00:00Z', '2026-09-28T09:00:00Z'),
          session(3, '2026-09-28T09:00:00Z', '2026-09-28T12:00:00Z'),
          session(4, '2026-10-02T08:00:00Z', null),
        ]),
        event(2, [session(5, '2026-09-01T08:00:00Z', '2026-09-01T10:00:00Z')]),
      ],
      OPTIONS
    );

    const result = lines(ics);
    expect(vevents(ics)).toHaveLength(2);
    expect(result).toContain('UID:session-3@eduhub');
    expect(result).toContain('UID:session-4@eduhub');
    expect(result).toContain('X-EDUHUB-REGISTRATION:APPLICATION');
    // A session without an end is written as starting and ending at the same time.
    expect(result).toContain('DTSTART:20261002T080000Z');
    expect(result).toContain('DTEND:20261002T080000Z');
    expect(result).toContain('SUMMARY:Event 1 – Session 3');
    expect(result).toContain('URL:https://edu.example/event/1');
    expect(result).toContain('X-WR-TIMEZONE:Europe/Berlin');
    expect(result).toContain('DTSTAMP:20260928T100000Z');
  });

  it('orders the entries by start across events', () => {
    const ics = buildEventsIcal(
      [
        event(1, [session(1, '2026-10-05T08:00:00Z', '2026-10-05T10:00:00Z')]),
        event(2, [session(2, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z')]),
      ],
      OPTIONS
    );
    expect(lines(ics).filter((line) => line.startsWith('UID:'))).toEqual(['UID:session-2@eduhub', 'UID:session-1@eduhub']);
  });

  it('uses the event title alone for a single session', () => {
    const ics = buildEventsIcal([event(1, [session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z')])], OPTIONS);
    expect(lines(ics)).toContain('SUMMARY:Event 1');
  });

  it('describes the event with its tagline, description fields and link', () => {
    const ics = buildEventsIcal(
      [
        event(1, [session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z')], {
          tagline: 'Talks, workshops',
          headingDescriptionField1: 'Worum geht es?',
          contentDescriptionField1: 'Alles über KI',
          headingDescriptionField2: 'Nur eine Überschrift',
          contentDescriptionField2: null,
        }),
      ],
      OPTIONS
    );
    expect(lines(ics)).toContain(
      'DESCRIPTION:Talks\\, workshops\\n\\nWorum geht es?\\nAlles über KI\\n\\nhttps://edu.example/event/1'
    );
  });

  it('adds the cover image, categories and last change', () => {
    const ics = buildEventsIcal(
      [
        event(1, [session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z')], {
          coverImage: 'public/cover.jpg',
          updated_at: '2026-09-20T07:00:00Z',
        }),
      ],
      { ...OPTIONS, categories: ['Bildung'] }
    );
    const result = lines(ics);
    expect(result).toContain('ATTACH;FMTTYPE=image/jpeg:https://cdn.example/public/cover.jpg');
    expect(result).toContain('CATEGORIES:Bildung');
    expect(result).toContain('LAST-MODIFIED:20260920T070000Z');
  });

  it('resolves the address through the LocationAddress map and never leaks an online meeting link', () => {
    const ics = buildEventsIcal(
      [
        event(
          1,
          [
            session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z', {
              SessionAddresses: [
                { id: 1, address: '', locationAddressId: 7, CourseLocation: KIEL },
                { id: 2, address: 'https://zoom.us/j/123', locationAddressId: null, CourseLocation: ONLINE },
              ],
            }),
          ],
          { CourseLocations: [KIEL, ONLINE] }
        ),
      ],
      { ...OPTIONS, addressMap: new Map([[7, { address: 'Christian-Albrechts-Platz 4, 24118 Kiel' }]]) }
    );
    expect(lines(ics)).toContain('LOCATION:Christian-Albrechts-Platz 4\\, 24118 Kiel – Online');
    expect(ics).not.toContain('zoom');
  });

  it('puts the short label of the LocationAddress before the address', () => {
    const ics = buildEventsIcal(
      [
        event(1, [
          session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z', {
            SessionAddresses: [{ id: 1, address: '', locationAddressId: 7, CourseLocation: KIEL }],
          }),
        ]),
      ],
      { ...OPTIONS, addressMap: new Map([[7, { address: 'Kuhnkestr. 6', shortLabel: 'Coworking' }]]) }
    );
    expect(lines(ics)).toContain('LOCATION:Coworking (Kuhnkestr. 6\\, Kiel)');
  });

  it('finds the short label of a free-text address by address or alias', () => {
    const labelByAddress = labelLookup([
      { shortLabel: 'Coworking', address: 'Kuhnkestr. 6', aliases: ['Kuhnkestraße 6'], locationOption: 'KIEL' },
      { shortLabel: 'Generic Address', address: 'Somewhere 1', aliases: null, locationOption: 'KIEL' },
    ]);
    const freeText = (id: number, address: string) =>
      session(id, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z', {
        SessionAddresses: [{ id, address, locationAddressId: null, CourseLocation: KIEL }],
      });
    const ics = buildEventsIcal(
      [event(1, [freeText(1, ' kuhnkestr.  6 ')]), event(2, [freeText(2, 'Kuhnkestraße 6')]), event(3, [freeText(3, 'Somewhere 1')])],
      { ...OPTIONS, labelByAddress }
    );
    const result = lines(ics);
    expect(result).toContain('LOCATION:Coworking (kuhnkestr.  6\\, Kiel)');
    expect(result).toContain('LOCATION:Coworking (Kuhnkestraße 6\\, Kiel)');
    expect(result).toContain('LOCATION:Somewhere 1\\, Kiel');
  });

  it('merges the sessions of one event on the same day into a single entry', () => {
    const ics = buildEventsIcal(
      [
        event(1, [
          session(1, '2026-10-01T12:00:00Z', '2026-10-01T13:30:00Z', { title: 'Podiumsdiskussion' }),
          session(2, '2026-10-01T13:30:00Z', '2026-10-01T15:00:00Z', { title: 'Austausch' }),
          session(3, '2026-10-02T12:00:00Z', '2026-10-02T13:00:00Z', { title: 'Workshop' }),
        ]),
      ],
      OPTIONS
    );
    const entries = vevents(ics).map(lines);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(
      expect.arrayContaining([
        'UID:session-1@eduhub',
        'SUMMARY:Event 1',
        'DTSTART:20261001T120000Z',
        'DTEND:20261001T150000Z',
        'DESCRIPTION:14:00–15:30 Podiumsdiskussion\\n15:30–17:00 Austausch\\n\\nhttps://edu.example/event/1',
      ])
    );
    expect(entries[1]).toEqual(expect.arrayContaining(['UID:session-3@eduhub', 'SUMMARY:Event 1 – Workshop']));
  });

  it('keeps sessions separated by a break as separate entries', () => {
    const ics = buildEventsIcal(
      [
        event(1, [
          session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z'),
          session(2, '2026-10-01T11:00:00Z', '2026-10-01T12:00:00Z'),
        ]),
      ],
      OPTIONS
    );
    expect(vevents(ics)).toHaveLength(2);
  });

  it('flags how people get into the event', () => {
    const ics = buildEventsIcal(
      [event(1, [session(1, '2026-10-01T08:00:00Z', '2026-10-01T10:00:00Z')], { registrationType: 'DIRECT_CONFIRMATION' })],
      OPTIONS
    );
    expect(lines(ics)).toContain('X-EDUHUB-REGISTRATION:REGISTRATION');
  });
});

describe('registrationKind', () => {
  it.each([
    ['DIRECT_CONFIRMATION', 'REGISTRATION'],
    ['DIRECT_WITH_INPUT', 'REGISTRATION'],
    ['EXTERNAL_REGISTRATION', 'REGISTRATION'],
    ['DIRECT_CONFIRMATION_AND_PAYMENT', 'PAID'],
    ['DIRECT_WITH_INPUT_AND_PAYMENT', 'PAID'],
    ['APPROVAL_WITH_INPUT_AND_PAYMENT', 'PAID'],
    ['APPROVAL_WITH_INPUT', 'APPLICATION'],
    [null, 'APPLICATION'],
  ])('maps %s to %s', (registrationType, kind) => {
    expect(registrationKind(registrationType)).toBe(kind);
  });
});

describe('feedLocation', () => {
  const location = (locationOption: string | null, displayAddress: string) => ({ key: 'k', locationOption, displayAddress });

  it('appends the city when the address does not name it', () => {
    expect(feedLocation([location('KIEL', 'Raum 2.12')])).toBe('Raum 2.12, Kiel');
    expect(feedLocation([location('KIEL', 'Werftbahnstraße 8, Kiel')])).toBe('Werftbahnstraße 8, Kiel');
  });

  it('falls back to the city when there is no address or the address is a link', () => {
    expect(feedLocation([location('HEIDE', '')])).toBe('Heide');
    expect(feedLocation([location('KIEL', 'www.example.com/room')])).toBe('Kiel');
  });

  it('puts a short label first unless it just repeats the address', () => {
    expect(feedLocation([{ ...location('KIEL', 'Kuhnkestr. 6'), label: 'Coworking' }])).toBe('Coworking (Kuhnkestr. 6, Kiel)');
    expect(feedLocation([{ ...location('KIEL', 'Kuhnkestr. 6'), label: 'Kuhnkestr. 6' }])).toBe('Kuhnkestr. 6, Kiel');
    expect(feedLocation([{ ...location('KIEL', 'Kuhnkestr. 6'), label: 'Generic Address' }])).toBe('Kuhnkestr. 6, Kiel');
    expect(feedLocation([{ ...location('ONLINE', 'https://meet.example'), label: 'Zoom' }])).toBe('Online');
  });

  it('writes online places as just "Online" and drops duplicates and empty options', () => {
    expect(feedLocation([location('ONLINE', 'https://meet.example/abc'), location('ONLINE', 'x')])).toBe('Online');
    expect(feedLocation([location(null, 'Somewhere')])).toBeUndefined();
  });
});

describe('feedGeo', () => {
  const kiel = { latitude: 54.3233, longitude: 10.1228 };
  const place = (key: string, locationOption: string, coordinates?: typeof kiel) => ({
    key,
    locationOption,
    displayAddress: 'Legienstr. 40',
    coordinates,
  });

  it('uses the coordinates of the single in-person place', () => {
    expect(feedGeo([place('cl-1', 'KIEL', kiel), place('cl-2', 'ONLINE')])).toEqual(kiel);
    expect(feedGeo([place('cl-1', 'KIEL', kiel), place('cl-1', 'KIEL', kiel)])).toEqual(kiel);
  });

  it('writes no point for several places or missing coordinates', () => {
    expect(feedGeo([place('cl-1', 'KIEL', kiel), place('cl-2', 'HEIDE', { latitude: 54.19, longitude: 9.09 })])).toBeUndefined();
    expect(feedGeo([place('cl-1', 'KIEL')])).toBeUndefined();
    expect(feedGeo([place('cl-1', 'ONLINE', kiel)])).toBeUndefined();
  });

  it('is written as GEO', () => {
    const ics = generateICalString(
      [{ uid: 'u', title: 'T', startDateTime: '2026-11-03T17:00:00Z', endDateTime: '2026-11-03T19:00:00Z', geo: kiel }],
      'Cal'
    );
    expect(ics).toContain('GEO:54.3233;10.1228');
  });
});

describe('htmlToPlainText', () => {
  it('turns rendered Markdown into readable text', () => {
    const html =
      '<p>Hallo &amp; willkommen</p>\n<ul>\n<li>Eins</li>\n<li><strong>Zwei</strong></li>\n</ul>\n<p>Mehr auf <a href="https://example.org">der Seite</a>.</p>';
    expect(htmlToPlainText(html)).toBe('Hallo & willkommen\n\n• Eins\n• Zwei\n\nMehr auf der Seite (https://example.org).');
  });

  it('keeps the space between inline elements', () => {
    expect(htmlToPlainText('<p><strong>Neu</strong> <em>hier</em></p>')).toBe('Neu hier');
  });

  it('turns a hard line break into a single newline', () => {
    expect(htmlToPlainText('<p>Zeile mit<br/>\nUmbruch</p>')).toBe('Zeile mit\nUmbruch');
  });

  it('decodes numeric entities', () => {
    expect(htmlToPlainText('<p>&#39;Hi&#x27;</p>')).toBe("'Hi'");
  });
});

describe('generateICalString options', () => {
  it('leaves the calendar untouched when no options are given', () => {
    const ics = generateICalString(
      [{ uid: 'u', title: 'T', startDateTime: '2026-10-01T08:00:00Z', endDateTime: '2026-10-01T09:00:00Z' }],
      'C'
    );
    expect(ics).not.toContain('X-WR-TIMEZONE');
    expect(ics).not.toContain('REFRESH-INTERVAL');
    expect(ics).not.toContain('CATEGORIES');
    expect(ics).not.toContain('ATTACH');
  });

  it('writes the refresh interval for subscribers', () => {
    const ics = generateICalString([], 'C', { refreshInterval: 'PT6H' });
    expect(lines(ics)).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT6H');
    expect(lines(ics)).toContain('X-PUBLISHED-TTL:PT6H');
  });
});
