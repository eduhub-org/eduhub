import { describe, expect, it } from '@jest/globals';
import {
  announcementFacts,
  buildIntroMessages,
  isAnnouncementRunHour,
  isDraftDue,
  isPostingDue,
  isReminderDue,
  renderEventAnnouncement,
} from '../eventAnnouncement.js';

const FRONTEND = 'https://edu.opencampus.sh';
const DAY = 24 * 60 * 60 * 1000;

const session = (id, start, end, extra = {}) => ({
  id,
  startDateTime: start,
  endDateTime: end,
  SessionAddresses: [],
  SessionSpeakers: [],
  ...extra,
});

const buildEvent = (overrides = {}) => ({
  id: 42,
  title: 'KI im Alltag',
  language: 'DE',
  learningGoals: 'Wie Sprachmodelle arbeiten\n\nWo sie sich irren',
  Sessions: [
    session(1, '2027-01-14T17:00:00Z', '2027-01-14T19:00:00Z', {
      SessionAddresses: [{ address: 'Wissenschaftspark, Kiel', locationOption: 'INPERSON' }],
      SessionSpeakers: [{ User: { id: 'u1', firstName: 'Ada', lastName: 'Lovelace' } }],
    }),
  ],
  ...overrides,
});

describe('renderEventAnnouncement', () => {
  it('renders every line of a German Event, in plain text and HTML', () => {
    const { body, formattedBody } = renderEventAnnouncement(buildEvent(), 'Komm vorbei!', { frontendUrl: FRONTEND });

    expect(body).toBe(
      [
        'KI im Alltag',
        '',
        'Komm vorbei!',
        '',
        '📅 Do., 14.01.2027, 18:00–20:00',
        '📍 Wissenschaftspark, Kiel',
        '🎤 Ada Lovelace',
        '',
        'Das nimmst Du mit:',
        '• Wie Sprachmodelle arbeiten',
        '• Wo sie sich irren',
        '',
        'Infos und Anmeldung: https://edu.opencampus.sh/event/42?ref=matrix-news',
      ].join('\n')
    );
    expect(formattedBody).toContain('<strong>KI im Alltag</strong>');
    expect(formattedBody).toContain('<li>Wo sie sich irren</li>');
    expect(formattedBody).toContain('<a href="https://edu.opencampus.sh/event/42?ref=matrix-news">');
  });

  it('leaves out every line whose data is missing', () => {
    const event = buildEvent({
      learningGoals: '  ',
      Sessions: [session(1, '2027-01-14T17:00:00Z', null)],
    });

    const { body, formattedBody } = renderEventAnnouncement(event, 'Komm vorbei!', { frontendUrl: FRONTEND });

    expect(body).toBe(
      [
        'KI im Alltag',
        '',
        'Komm vorbei!',
        '',
        '📅 Do., 14.01.2027, 18:00',
        '',
        'Infos und Anmeldung: https://edu.opencampus.sh/event/42?ref=matrix-news',
      ].join('\n')
    );
    expect(body).not.toMatch(/📍|🎤|Das nimmst/);
    expect(formattedBody).not.toMatch(/📍|🎤|Das nimmst/);
  });

  it('lists up to four Sessions and summarises more', () => {
    const sessions = (count) =>
      Array.from({ length: count }, (_, i) =>
        session(i + 1, new Date(Date.parse('2027-01-14T17:00:00Z') + i * 7 * DAY).toISOString(), null)
      );

    const four = renderEventAnnouncement(buildEvent({ Sessions: sessions(4) }), 'x', { frontendUrl: FRONTEND }).body;
    expect(four.match(/📅/g)).toHaveLength(4);
    expect(four).toContain('📅 Do., 04.02.2027, 18:00');

    const five = renderEventAnnouncement(buildEvent({ Sessions: sessions(5) }), 'x', { frontendUrl: FRONTEND }).body;
    expect(five.match(/📅/g)).toHaveLength(1);
    expect(five).toContain('📅 ab Do., 14.01.2027, 5 Termine');
  });

  it('writes an English Event in English, with the English page link', () => {
    const event = buildEvent({ language: 'EN', learningGoals: 'How language models work' });

    const { body } = renderEventAnnouncement(event, 'Join us!', { frontendUrl: FRONTEND });

    expect(body).toContain('📅 Thu, 14 Jan 2027, 18:00–20:00');
    expect(body).toContain('What you take away:\n• How language models work');
    expect(body).toContain('More info and registration: https://edu.opencampus.sh/en/event/42?ref=matrix-news');
  });

  it('summarises many Sessions in English', () => {
    const sessions = Array.from({ length: 6 }, (_, i) =>
      session(i + 1, new Date(Date.parse('2027-01-14T17:00:00Z') + i * DAY).toISOString(), null)
    );

    const { body } = renderEventAnnouncement(buildEvent({ language: 'EN', Sessions: sessions }), 'x', {
      frontendUrl: FRONTEND,
    });

    expect(body).toContain('📅 from Thu, 14 Jan 2027, 6 sessions');
  });

  it('names each speaker and place once across Sessions, and never a meeting link', () => {
    const ada = { User: { id: 'u1', firstName: 'Ada', lastName: 'Lovelace' } };
    const ben = { User: { id: 'u2', firstName: 'Ben', lastName: 'Byte' } };
    const event = buildEvent({
      Sessions: [
        session(1, '2027-01-14T17:00:00Z', null, {
          SessionSpeakers: [ada],
          SessionAddresses: [{ address: 'Kiel', locationOption: 'INPERSON' }],
        }),
        session(2, '2027-01-21T17:00:00Z', null, {
          SessionSpeakers: [ada, ben],
          SessionAddresses: [
            { address: 'Kiel', locationOption: 'INPERSON' },
            { locationOption: 'ONLINE', OnlineMeetingLink: { url: 'https://zoom.example/secret' } },
          ],
        }),
      ],
    });

    const { body } = renderEventAnnouncement(event, 'x', { frontendUrl: FRONTEND });

    expect(body).toContain('🎤 Ada Lovelace, Ben Byte');
    expect(body).toContain('📍 Kiel · Online');
    expect(body).not.toContain('zoom.example');
  });

  it('escapes Event data in the HTML body', () => {
    const event = buildEvent({ title: 'Tom & <Jerry>' });

    const { formattedBody } = renderEventAnnouncement(event, 'a <b>bold</b> intro', { frontendUrl: FRONTEND });

    expect(formattedBody).toContain('Tom &amp; &lt;Jerry&gt;');
    expect(formattedBody).toContain('a &lt;b&gt;bold&lt;/b&gt; intro');
  });
});

describe('isDraftDue', () => {
  const now = new Date('2027-01-07T08:00:00Z');

  it('is due from the Berlin day seven days before the First Session until it starts', () => {
    expect(isDraftDue('2027-01-14T08:00:00Z', now)).toBe(true);
    // 23:00 in Berlin on the 14th: still seven calendar days, though more than 7 × 24 hours.
    expect(isDraftDue('2027-01-14T22:00:00Z', now)).toBe(true);
    // 00:30 in Berlin on the 15th: eight days.
    expect(isDraftDue('2027-01-14T23:30:00Z', now)).toBe(false);
    // Caught up: created later than the 7-day mark, or a missed run.
    expect(isDraftDue('2027-01-08T08:00:00Z', now)).toBe(true);
    expect(isDraftDue('2027-01-07T08:00:00Z', now)).toBe(false);
    expect(isDraftDue(null, now)).toBe(false);
  });
});

describe('isReminderDue', () => {
  const now = new Date('2027-01-07T08:00:00Z');

  it('is due from the Berlin day six days before the First Session, the day before posting day', () => {
    // 19:00 in Berlin on the 13th: six calendar days, though more than 6 × 24 hours.
    expect(isReminderDue('2027-01-13T18:00:00Z', now)).toBe(true);
    // 00:30 in Berlin on the 14th: seven days.
    expect(isReminderDue('2027-01-13T23:30:00Z', now)).toBe(false);
    // Caught up after a missed run.
    expect(isReminderDue('2027-01-10T08:00:00Z', now)).toBe(true);
    expect(isReminderDue(null, now)).toBe(false);
  });

  it('is no longer due once the draft could not be posted (less than 24 hours left)', () => {
    expect(isReminderDue('2027-01-08T08:00:01Z', now)).toBe(true);
    expect(isReminderDue('2027-01-08T07:59:59Z', now)).toBe(false);
  });
});

describe('isPostingDue', () => {
  // 09:00 in Berlin on Thursday, 7 January 2027.
  const nine = new Date('2027-01-07T08:00:00Z');

  it('is due from 09:00 in Berlin five calendar days before the First Session', () => {
    // 19:00 in Berlin on the 12th: five calendar days, though more than 5 × 24 hours.
    expect(isPostingDue('2027-01-12T18:00:00Z', nine)).toBe(true);
    // 00:30 in Berlin on the 13th: six days.
    expect(isPostingDue('2027-01-12T23:30:00Z', nine)).toBe(false);
    expect(isPostingDue(null, nine)).toBe(false);
  });

  it('is not due on posting day before 09:00 in Berlin', () => {
    expect(isPostingDue('2027-01-12T18:00:00Z', new Date('2027-01-07T07:59:59Z'))).toBe(false);
    expect(isPostingDue('2027-01-12T18:00:00Z', new Date('2027-01-07T15:00:00Z'))).toBe(true);
  });

  it('stays due after posting day, so a missed run or a late approval is caught up', () => {
    expect(isPostingDue('2027-01-09T18:00:00Z', nine)).toBe(true);
    // Before 09:00 on a later day, the posting time has passed as well.
    expect(isPostingDue('2027-01-09T18:00:00Z', new Date('2027-01-07T06:00:00Z'))).toBe(true);
  });

  it('is never due less than 24 hours before the First Session', () => {
    expect(isPostingDue('2027-01-08T08:00:01Z', nine)).toBe(true);
    expect(isPostingDue('2027-01-08T07:59:59Z', nine)).toBe(false);
  });

  it('counts 09:00 in Berlin summer time too', () => {
    expect(isPostingDue('2027-07-12T16:00:00Z', new Date('2027-07-07T07:00:00Z'))).toBe(true);
    expect(isPostingDue('2027-07-12T16:00:00Z', new Date('2027-07-07T06:59:59Z'))).toBe(false);
  });
});

describe('announcementFacts', () => {
  it('records the First Session\'s time and resolved places, without meeting links', () => {
    const event = buildEvent({
      Sessions: [
        session(1, '2027-01-14T17:00:00Z', '2027-01-14T19:00:00Z', {
          SessionAddresses: [
            { address: 'Wissenschaftspark, Kiel', locationOption: 'INPERSON' },
            { locationOption: 'ONLINE', OnlineMeetingLink: { url: 'https://zoom.us/j/123' } },
          ],
        }),
        session(2, '2027-01-21T17:00:00Z', null, {
          SessionAddresses: [{ address: 'Somewhere else', locationOption: 'INPERSON' }],
        }),
      ],
    });

    const facts = announcementFacts(event);

    expect(facts).toEqual({
      firstSessionStart: '2027-01-14T17:00:00Z',
      firstSessionEnd: '2027-01-14T19:00:00Z',
      places: ['Wissenschaftspark, Kiel', 'Online'],
    });
    expect(JSON.stringify(facts)).not.toContain('zoom.us');
  });

  it('has no places and no end when the First Session has none', () => {
    expect(announcementFacts(buildEvent({ Sessions: [session(1, '2027-01-14T17:00:00Z', null)] }))).toEqual({
      firstSessionStart: '2027-01-14T17:00:00Z',
      firstSessionEnd: null,
      places: [],
    });
  });
});

describe('isAnnouncementRunHour', () => {
  it('is the hour that is 09:00 in Berlin, in winter and in summer time', () => {
    expect(isAnnouncementRunHour(new Date('2027-01-07T08:00:00Z'))).toBe(true);
    expect(isAnnouncementRunHour(new Date('2027-01-07T07:00:00Z'))).toBe(false);
    expect(isAnnouncementRunHour(new Date('2027-07-07T07:00:00Z'))).toBe(true);
    expect(isAnnouncementRunHour(new Date('2027-07-07T08:00:00Z'))).toBe(false);
  });
});

describe('buildIntroMessages', () => {
  const event = {
    language: 'DE',
    title: 'Not part of the input',
    tagline: 'Ein Abend über KI',
    headingDescriptionField1: 'Worum es geht',
    contentDescriptionField1: 'Sprachmodelle im Alltag',
    headingDescriptionField2: null,
    contentDescriptionField2: null,
  };

  it('gives the model only the tagline and description fields', () => {
    const [system, user] = buildIntroMessages(event);

    expect(user.content).toContain('Ein Abend über KI');
    expect(user.content).toContain('Sprachmodelle im Alltag');
    expect(user.content).not.toContain('Not part of the input');
    expect(system.content).toMatch(/2.3 sentences|two or three sentences/i);
    expect(system.content).toMatch(/never|do not/i);
  });

  it('asks for German with "Du", or English for English Events', () => {
    expect(buildIntroMessages(event)[0].content).toMatch(/German.*"Du"/);
    expect(buildIntroMessages({ ...event, language: 'EN' })[0].content).toMatch(/in English/);
  });
});
