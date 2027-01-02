// @ts-check
/**
 * Setup rules (issue #2398): what a Course should have before people see it. Works out the Setup
 * Points of a Course and its Setup Status per tab of the manage page; nothing of it is stored.
 *
 * Exists once and is imported by the edu-hub frontend (alias `@opencampus/course-setup`) and by the
 * Node functions (callNodeFunction's `./courseSetup` symlink, which the function zips carry as a
 * real copy, with the Ticket rules that `./ticketRules` links to). Plain ESM JavaScript with JSDoc
 * types and no side effects, so Node runs it without a build step and TypeScript reads its types.
 *
 * Points are codes, not text: callers translate them.
 */

import { coursePublishProblems } from './ticketRules/index.js';

/**
 * A text, or only whether it is filled in, for callers that don't load texts in full. Blank text
 * counts as missing.
 * @typedef {string | boolean | null | undefined} Filled
 */

/** @typedef {{ url: string } | null | undefined} Link */

/**
 * A Course as stored, with the column and relationship names of the database. Everything the rules
 * read, so a query that lacks something fails the type check instead of showing a wrong status.
 * @typedef {object} SetupCourse
 * @property {{ type?: string | null } | null} Program
 * @property {string | null} registrationType
 * @property {string | null} externalRegistrationLink
 * @property {Filled} title
 * @property {Filled} coverImage
 * @property {Filled} coverImageCredits
 * @property {boolean | null} achievementCertificatePossible
 * @property {Filled} learningGoals
 * @property {Filled} tagline
 * @property {Filled} headingDescriptionField1
 * @property {Filled} contentDescriptionField1
 * @property {Filled} headingDescriptionField2
 * @property {Filled} contentDescriptionField2
 * @property {number | null} maxParticipants
 * @property {ReadonlyArray<unknown>} CourseInstructors
 * @property {ReadonlyArray<SetupLocation>} CourseLocations
 * @property {ReadonlyArray<SetupSession>} Sessions
 * @property {import('./ticketRules/rows.js').TicketRow | null} Ticket
 */

/**
 * @typedef {object} SetupLocation
 * @property {number} id
 * @property {string | null} locationOption null reads as ONLINE, as everywhere in the app
 * @property {string | null} defaultSessionAddress
 * @property {number | null} defaultSessionAddressId the LocationAddress chosen on the Description tab
 * @property {Link} OnlineMeetingLink
 */

/**
 * Where a Session takes place.
 * @typedef {object} SetupAddress
 * @property {number | null} courseLocationId
 * @property {string | null} address
 * @property {number | null} locationAddressId the LocationAddress chosen on the Sessions tab
 * @property {Link} OnlineMeetingLink
 */

/**
 * @typedef {object} SetupSession
 * @property {Filled} title
 * @property {string | null} startDateTime
 * @property {string | null} endDateTime
 * @property {ReadonlyArray<SetupAddress>} SessionAddresses one for each location the Session takes place at
 */

/** @typedef {'organization' | 'description' | 'sessions' | 'ticket'} SetupTab */

/**
 * @typedef {'title' | 'coverImage' | 'instructor' | 'registrationLink' | 'imageCredits'
 *   | 'learningGoals' | 'shortDescription' | 'details' | 'address' | 'onlineLink'
 *   | 'maxParticipants' | 'firstSession' | 'sessionTitles' | 'ticket'} SetupPointCode
 */

/**
 * @typedef {object} SetupPoint
 * @property {SetupTab} tab where it is filled in
 * @property {SetupPointCode} code
 * @property {boolean} done
 * @property {boolean} needed needed to publish; otherwise recommended
 */

/**
 * @typedef {object} TabStatus
 * @property {SetupTab} tab
 * @property {number} total
 * @property {number} done
 * @property {number} missing needed to publish and not done
 * @property {number} open recommended and not done
 */

/** @type {SetupTab[]} */
const TABS = ['organization', 'description', 'sessions', 'ticket'];

/** @param {Filled} value */
const isFilled = (value) => (typeof value === 'string' ? value.trim() !== '' : !!value);

/**
 * Whether every location has its place (address or link): a default of its own, or one in each
 * Session that takes place there.
 * @param {SetupLocation[]} locations
 * @param {SetupCourse['Sessions']} sessions
 * @param {(location: SetupLocation) => boolean} hasDefault
 * @param {(address: SetupAddress) => boolean} hasOwn
 */
const allPlacesKnown = (locations, sessions, hasDefault, hasOwn) =>
  locations.every((location) => {
    if (hasDefault(location)) return true;
    const own = sessions.flatMap((s) => s.SessionAddresses.filter((a) => a.courseLocationId === location.id));
    return own.length > 0 && own.every((a) => hasOwn(a));
  });

/**
 * The Setup Points that apply to the Course, in the order of the tabs.
 * @param {SetupCourse} course
 * @returns {SetupPoint[]}
 */
export function setupPoints(course) {
  const programType = course.Program?.type;
  const isEvent = programType === 'EVENTS';
  const isDegree = programType === 'DEGREES';
  const { Sessions: sessions, CourseLocations: locations } = course;
  const online = locations.filter((l) => (l.locationOption ?? 'ONLINE') === 'ONLINE');
  const onSite = locations.filter((l) => !online.includes(l));
  const ticketProblems = coursePublishProblems({
    registrationType: course.registrationType,
    programType,
    ticket: course.Ticket,
  });

  /** @type {SetupPoint[]} */
  const points = [];
  /**
   * @param {SetupTab} tab
   * @param {SetupPointCode} code
   * @param {boolean} done
   * @param {boolean} [needed]
   */
  const add = (tab, code, done, needed = true) => points.push({ tab, code, done, needed });

  add('organization', 'title', isFilled(course.title));
  add('organization', 'coverImage', isFilled(course.coverImage));
  if (!isDegree) add('organization', 'instructor', course.CourseInstructors.length > 0);
  if (course.registrationType === 'EXTERNAL_REGISTRATION') {
    add('organization', 'registrationLink', isFilled(course.externalRegistrationLink));
  }
  if (isFilled(course.coverImage)) add('organization', 'imageCredits', isFilled(course.coverImageCredits), false);
  if (!isEvent && !isDegree && course.achievementCertificatePossible) {
    add('organization', 'learningGoals', isFilled(course.learningGoals), false);
  }

  add('description', 'shortDescription', isFilled(course.tagline));
  add(
    'description',
    'details',
    (isFilled(course.headingDescriptionField1) && isFilled(course.contentDescriptionField1)) ||
      (isFilled(course.headingDescriptionField2) && isFilled(course.contentDescriptionField2))
  );
  if (!isDegree && onSite.length > 0) {
    const done = allPlacesKnown(
      onSite,
      sessions,
      (l) => l.defaultSessionAddressId != null || isFilled(l.defaultSessionAddress),
      (a) => a.locationAddressId != null || isFilled(a.address)
    );
    add('description', 'address', done, isEvent);
  }
  if (!isDegree && online.length > 0) {
    const done = allPlacesKnown(
      online,
      sessions,
      (l) => isFilled(l.OnlineMeetingLink?.url),
      (a) => isFilled(a.OnlineMeetingLink?.url)
    );
    add('description', 'onlineLink', done, false);
  }
  add('description', 'maxParticipants', (course.maxParticipants ?? 0) > 0, false);

  if (!isDegree) {
    add(
      'sessions',
      'firstSession',
      sessions.some((s) => s.startDateTime && s.endDateTime)
    );
    add('sessions', 'sessionTitles', sessions.length > 0 && sessions.every((s) => isFilled(s.title)), false);
  }

  if (ticketProblems) add('ticket', 'ticket', ticketProblems.length === 0);

  return points;
}

/**
 * The Setup Status: how many points are done, per tab that has any, in the order of the tabs.
 * @param {ReadonlyArray<SetupPoint>} points
 * @returns {TabStatus[]}
 */
export const setupStatus = (points) =>
  TABS.map((tab) => {
    const ofTab = points.filter((p) => p.tab === tab);
    return {
      tab,
      total: ofTab.length,
      done: ofTab.filter((p) => p.done).length,
      missing: ofTab.filter((p) => !p.done && p.needed).length,
      open: ofTab.filter((p) => !p.done && !p.needed).length,
    };
  }).filter((status) => status.total > 0);
