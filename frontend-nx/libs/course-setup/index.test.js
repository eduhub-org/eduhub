import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setupPoints, setupStatus } from './index.js';

const TYPES = { course: 'COURSES', event: 'EVENTS', degree: 'DEGREES' };

/** Everything filled in, so each test only names what it takes away. */
const complete = {
  title: 'Data Science',
  coverImage: 'courses/1/cover.jpg',
  coverImageCredits: 'Jane Doe',
  registrationType: 'APPROVAL_WITH_INPUT',
  externalRegistrationLink: null,
  achievementCertificatePossible: false,
  learningGoals: null,
  tagline: 'Learn to work with data.',
  headingDescriptionField1: 'What to expect',
  contentDescriptionField1: 'Short inputs and your own project.',
  headingDescriptionField2: null,
  contentDescriptionField2: null,
  maxParticipants: 20,
  CourseInstructors: [{ id: 1 }],
  CourseLocations: [
    { id: 1, locationOption: 'KIEL', defaultSessionAddress: 'Kuhnkestraße 6', OnlineMeetingLink: null },
    {
      id: 2,
      locationOption: 'ONLINE',
      defaultSessionAddress: null,
      OnlineMeetingLink: { url: 'https://meet.example.org' },
    },
  ],
  Sessions: [
    {
      title: 'Kick-off',
      startDateTime: '2027-04-07T16:00:00+00:00',
      endDateTime: '2027-04-07T18:00:00+00:00',
      SessionAddresses: [
        { courseLocationId: 1, address: '', OnlineMeetingLink: null },
        { courseLocationId: 2, address: '', OnlineMeetingLink: null },
      ],
    },
  ],
  Ticket: null,
};

const tier = {
  id: 1,
  kind: 'TIER',
  name: 'Regular',
  description: '',
  price: 0,
  capacity: null,
  vat: 'org',
  hidden: false,
  onlyWith: [],
  sortOrder: 0,
};
const ticket = { maxPerOrder: 10, TicketOptions: [tier], TicketQuestions: [] };

const point = (kind, changes, code) =>
  setupPoints({ ...complete, ...changes, Program: { type: TYPES[kind] } }).find((p) => p.code === code);

/** One session at the on-site location 1 and the online location 2, with its own places. */
const session = (address, url, rest = {}) => ({
  ...complete.Sessions[0],
  SessionAddresses: [
    { courseLocationId: 1, address, OnlineMeetingLink: null },
    { courseLocationId: 2, address: '', OnlineMeetingLink: url == null ? null : { url } },
  ],
  ...rest,
});
const withoutDefaults = complete.CourseLocations.map((l) => ({
  ...l,
  defaultSessionAddress: null,
  OnlineMeetingLink: null,
}));

const external = { registrationType: 'EXTERNAL_REGISTRATION', externalRegistrationLink: 'https://example.org' };
const certificate = { achievementCertificatePossible: true, learningGoals: 'Build a model' };
const direct = { registrationType: 'DIRECT_CONFIRMATION', Ticket: ticket };
const details = (h1, c1, h2 = null, c2 = null) => ({
  headingDescriptionField1: h1,
  contentDescriptionField1: c1,
  headingDescriptionField2: h2,
  contentDescriptionField2: c2,
});

// The table of Setup Points in #2398. `applies` is what makes a conditional point appear; each
// entry of `missing` leaves it open, each of `done` fulfils it.
const TABLE = [
  {
    code: 'title',
    tab: 'organization',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    missing: [{ title: '' }, { title: '  \n ' }, { title: null }],
  },
  {
    code: 'coverImage',
    tab: 'organization',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    missing: [{ coverImage: null }, { coverImage: ' ' }],
  },
  {
    code: 'instructor',
    tab: 'organization',
    course: 'needed',
    event: 'needed',
    degree: null,
    missing: [{ CourseInstructors: [] }],
  },
  {
    code: 'registrationLink',
    tab: 'organization',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    applies: external,
    missing: [{ externalRegistrationLink: null }, { externalRegistrationLink: '  ' }],
    // A link left over from an earlier external registration doesn't matter.
    absent: [
      { registrationType: 'APPROVAL_WITH_INPUT', externalRegistrationLink: null },
      { registrationType: 'APPROVAL_WITH_INPUT' },
    ],
  },
  {
    code: 'imageCredits',
    tab: 'organization',
    course: 'recommended',
    event: 'recommended',
    degree: 'recommended',
    missing: [{ coverImageCredits: null }, { coverImageCredits: ' ' }],
    absent: [{ coverImage: null }, { coverImage: '', coverImageCredits: 'Jane Doe' }],
  },
  {
    code: 'learningGoals',
    tab: 'organization',
    course: 'recommended',
    event: null,
    degree: null,
    applies: certificate,
    missing: [{ learningGoals: null }, { learningGoals: '\n' }],
    absent: [{ achievementCertificatePossible: false }],
  },
  {
    code: 'shortDescription',
    tab: 'description',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    missing: [{ tagline: null }, { tagline: ' \t' }, { tagline: false }],
    done: [{ tagline: 'x' }, { tagline: true }],
  },
  {
    code: 'details',
    tab: 'description',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    missing: [
      details(null, null),
      details('Heading', null),
      details('Heading', ' \n'),
      details(' ', 'Text'),
      // One block has only the heading, the other only the text.
      details('Heading', '', '', 'Text'),
      details('Heading', false),
    ],
    done: [details('Heading', 'Text'), details('', '', 'Heading', 'Text'), details('Heading', true)],
  },
  {
    code: 'address',
    tab: 'description',
    course: 'recommended',
    event: 'needed',
    degree: null,
    missing: [
      { CourseLocations: withoutDefaults },
      { CourseLocations: withoutDefaults, Sessions: [] },
      { CourseLocations: withoutDefaults, Sessions: [session('Legienstraße 40'), session(' ')] },
      // A second on-site location without an address.
      {
        CourseLocations: [...complete.CourseLocations, { id: 3, locationOption: 'HEIDE', defaultSessionAddress: ' ' }],
      },
      // The address of another location doesn't count.
      {
        CourseLocations: withoutDefaults,
        Sessions: [session('', null, { SessionAddresses: [{ courseLocationId: 2, address: 'Legienstraße 40' }] })],
      },
    ],
    done: [
      { Sessions: [] },
      // The address picker stores only which LocationAddress was chosen.
      { CourseLocations: withoutDefaults.map((l) => ({ ...l, defaultSessionAddressId: 7 })), Sessions: [] },
      { CourseLocations: withoutDefaults, Sessions: [session('Legienstraße 40'), session('Kuhnkestraße 6')] },
      {
        CourseLocations: withoutDefaults,
        Sessions: [
          session('', null, { SessionAddresses: [{ courseLocationId: 1, address: '', locationAddressId: 7 }] }),
        ],
      },
      // The second Session doesn't take place at the on-site location.
      {
        CourseLocations: withoutDefaults,
        Sessions: [session('Legienstraße 40'), session('', null, { SessionAddresses: [] })],
      },
    ],
    absent: [{ CourseLocations: [complete.CourseLocations[1]] }, { CourseLocations: [] }],
  },
  {
    code: 'onlineLink',
    tab: 'description',
    course: 'recommended',
    event: 'recommended',
    degree: null,
    missing: [
      { CourseLocations: withoutDefaults },
      { CourseLocations: withoutDefaults, Sessions: [session('', 'https://meet.example.org/1'), session('', ' ')] },
    ],
    done: [
      {
        CourseLocations: withoutDefaults,
        Sessions: [session('', 'https://a.example.org'), session('', 'https://b.example.org')],
      },
    ],
    absent: [{ CourseLocations: [complete.CourseLocations[0]] }],
  },
  {
    code: 'maxParticipants',
    tab: 'description',
    course: 'recommended',
    event: 'recommended',
    degree: 'recommended',
    missing: [{ maxParticipants: null }, { maxParticipants: 0 }],
  },
  {
    code: 'firstSession',
    tab: 'sessions',
    course: 'needed',
    event: 'needed',
    degree: null,
    missing: [{ Sessions: [] }, { Sessions: [session('', null, { startDateTime: null })] }],
  },
  {
    code: 'sessionTitles',
    tab: 'sessions',
    course: 'recommended',
    event: 'recommended',
    degree: null,
    missing: [{ Sessions: [] }, { Sessions: [session(''), session('', null, { title: ' ' })] }],
    done: [{ Sessions: [session(''), session('', null, { title: 'Wrap-up' })] }],
  },
  {
    code: 'ticket',
    tab: 'ticket',
    course: 'needed',
    event: 'needed',
    degree: 'needed',
    applies: direct,
    missing: [
      { Ticket: { ...ticket, TicketOptions: [] } },
      { Ticket: { ...ticket, TicketOptions: [{ ...tier, name: ' ' }] } },
      // With payment there is no other way in, so the Ticket can't be left out.
      { registrationType: 'DIRECT_CONFIRMATION_AND_PAYMENT', Ticket: null },
      { registrationType: 'APPROVAL_WITH_INPUT_AND_PAYMENT', Ticket: null },
    ],
    absent: [{ Ticket: null }, { registrationType: 'APPROVAL_WITH_INPUT' }, external],
  },
];

for (const { code, tab, applies = {}, missing, done = [], absent = [], ...levels } of TABLE) {
  describe(code, () => {
    for (const kind of Object.keys(TYPES)) {
      const level = levels[kind];
      if (level === null) {
        test(`${kind}: never asked for`, () => {
          for (const changes of [{}, ...missing])
            assert.equal(point(kind, { ...applies, ...changes }, code), undefined);
        });
        continue;
      }
      const needed = level === 'needed';
      test(`${kind}: ${level}, done when filled in`, () => {
        for (const changes of [{}, ...done]) {
          assert.deepEqual(point(kind, { ...applies, ...changes }, code), { tab, code, done: true, needed });
        }
      });
      test(`${kind}: ${level}, open when missing`, () => {
        for (const changes of missing) {
          assert.deepEqual(
            point(kind, { ...applies, ...changes }, code),
            { tab, code, done: false, needed },
            JSON.stringify(changes)
          );
        }
      });
      if (absent.length > 0) {
        test(`${kind}: left out when it does not apply`, () => {
          for (const changes of absent) {
            assert.equal(point(kind, { ...applies, ...changes }, code), undefined, JSON.stringify(changes));
          }
        });
      }
    }
  });
}

test('the Ticket of an event needs the choice about withdrawal that a course does not', () => {
  const paid = { ...direct, Ticket: { ...ticket, TicketOptions: [{ ...tier, price: 1000 }] } };
  assert.equal(point('event', paid, 'ticket').done, false);
  assert.equal(point('course', paid, 'ticket').done, true);
});

test('a program type that is not known counts as a course', () => {
  const codes = (Program) => setupPoints({ ...complete, Program }).map((p) => p.code);
  assert.deepEqual(codes(null), codes({ type: 'COURSES' }));
});

describe('setupStatus', () => {
  test('counts done, missing and open points per tab, in the order of the tabs', () => {
    const points = setupPoints({
      ...complete,
      ...direct,
      coverImage: null,
      maxParticipants: null,
      Sessions: [],
      Program: { type: 'COURSES' },
    });
    assert.deepEqual(setupStatus(points), [
      { tab: 'organization', total: 2 + 1, done: 2, missing: 1, open: 0 },
      { tab: 'description', total: 5, done: 4, missing: 0, open: 1 },
      { tab: 'sessions', total: 2, done: 0, missing: 1, open: 1 },
      { tab: 'ticket', total: 1, done: 1, missing: 0, open: 0 },
    ]);
  });

  test('leaves out tabs without points: a degree has no Sessions', () => {
    const points = setupPoints({ ...complete, Program: { type: 'DEGREES' } });
    assert.deepEqual(
      setupStatus(points).map((s) => s.tab),
      ['organization', 'description']
    );
  });
});
