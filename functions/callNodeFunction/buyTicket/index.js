import Stripe from 'stripe';
import { gql } from 'graphql-request';

import {
  asksForEarlyStart,
  buyerOnlyOrder,
  lineItems,
  orderProblems,
  publishProblems,
  rightOfWithdrawalOf,
  ticketFromRow,
  tidy,
  withoutCheckouts,
} from '../ticketRules/index.js';
import {
  buildCoursePaymentDescription,
  buildCourseSource,
  buildInvoiceCreation,
  buildPaymentMethodConfig,
  buildServicePeriodField,
  getOrCreateCustomer,
  getOrCreateTaxRate,
} from '../lib/stripeTax.js';
import { checkoutAccess, MIN_SESSION_MS, placesOpenForRegistration } from '../lib/checkoutAccess.js';
import {
  classifyGuestThrottle,
  escapeLikePattern,
  findUsersByEmail,
  GUEST_THROTTLE,
  isCourseRegistrationClosed,
  isValidEmail,
  isValidName,
  normalizeEmail,
  normalizeName,
  THROTTLE_WINDOW_MS,
  TICKET_ORDER_THROTTLE,
} from '../lib/guestRegistration.js';
import { createHasuraClient } from '../lib/hasura.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';
import * as config from '../lib/config.js';

/**
 * Buying a Ticket (ADR 0015, issues #2334, #2335), called once when the buyer continues to
 * payment.
 *
 * Loads the course's Ticket with its live sold and in-checkout counts, checks the purchase with
 * the shared Ticket rules, creates the Order, the buyer's enrollment (APPLIED, terms accepted
 * now) and its add-ons, each with price and VAT at purchase, and opens a Stripe Checkout from the
 * rules' line items. The Stripe webhook confirms the
 * enrollment (direct registration) and writes the invoice (frontend lib/stripeTicketOrder.ts).
 *
 * Nothing the browser says is trusted beyond the buyer's choice: the course must be on sale and
 * its Ticket must pass the publish checks here, whatever the Ticket tab showed. The action runs
 * with the admin secret, so authorization lives here.
 *
 * An open Order holds its places until its checkout ends (Order.expiresAt). Two buyers racing for
 * the last place of the course, a tier or an add-on both create their Order and its rows, then
 * recount every place taken, their own included, and release their Order if there are too many.
 * Whoever recounts later always sees the other's rows, so a place is never sold twice; in a close
 * race both may be refused, and the place is free again at once.
 *
 * A buyer who tries again gives up their own open checkouts, so the first check leaves out the
 * places those hold; the recount counts whatever is still open then.
 *
 * Someone invited from the waitlist accepts by buying: their place is held already, so neither a
 * full course nor the deadline refuses them, and they stay INVITED until the Ticket is paid.
 *
 * The answers to the Ticket Questions (#2336) are checked by the same rules: a required one missing
 * refuses the Order. Only answers to the questions the buyer is asked are stored, on the enrollment.
 *
 * Several Tickets in one Order (#2337): the browser posts the whole Order of the rules module. Every
 * other person becomes the User with their email - an account, a guest record, or a new guest -
 * and gets an enrollment in the same Order; the buyer pays for all, with or without a place of
 * their own. Unlike the guest registration forms (free event courses only), this makes guests on
 * any course that sells Tickets: the buyer, logged in, vouches for them. The mail "{buyer} has
 * registered you" goes out once the Order is paid (sendEnrollmentEmail).
 *
 * On a course with application and payment (#2361) the same call applies and pays in one step: only
 * for the buyer, and a taken course or option doesn't refuse it, because undecided applicants are
 * the reserve and only accepted people hold places. The enrollment stays APPLIED, paid or free,
 * until the organizer decides.
 *
 * The right of withdrawal (#2358) is recorded on the Order as it applied when buying. When the course
 * may start within the withdrawal period, the buyer must have asked for that (`acceptEarlyStart`).
 *
 * With payment there is no other way in.
 */

const GET_TICKET_PURCHASE = gql`
  query GetTicketPurchase($courseId: Int!, $userId: uuid!, $now: timestamptz!) {
    Course_by_pk(id: $courseId) {
      id
      title
      published
      registrationType
      externalRegistrationLink
      applicationEnd
      maxParticipants
      activeParticipantCount
      waitlistCount
      # Places held by open Ticket checkouts: not in activeParticipantCount until they are paid. An
      # INVITED one is in there; EXPIRED is an invitation that ran out while it was being paid.
      openTicketCheckouts: CourseEnrollments_aggregate(
        where: {
          isTest: { _eq: false }
          status: { _in: [APPLIED, EXPIRED] }
          Order: { status: { _eq: OPEN }, expiresAt: { _gt: $now } }
        }
      ) {
        aggregate {
          count
        }
      }
      Program {
        type
        published
        lectureStart
        lectureEnd
        allowedReturnOrigins
        Sessions {
          startDateTime
          endDateTime
        }
        Organization {
          id
          name
          defaultVatRate
          defaultTaxExemptionNote
          invoiceFooterText
        }
      }
      Sessions {
        startDateTime
        endDateTime
      }
      Ticket {
        id
        maxPerOrder
        rightOfWithdrawal
        TicketOptions {
          id
          kind
          name
          description
          price
          capacity
          vat
          hidden
          freeConfirmed
          onlyWith
          sortOrder
          soldCount
          inCheckoutCount
          stripePriceId
        }
        TicketQuestions {
          id
          label
          type
          choices
          required
          onlyWith
          sortOrder
        }
      }
      CourseEnrollments(where: { userId: { _eq: $userId }, isTest: { _eq: false } }) {
        id
        status
        invitationExpirationDate
        Order {
          id
          status
          stripeCheckoutSessionId
        }
      }
    }
    # The buyer's own open checkouts, and the places they hold.
    ownCheckouts: Order(
      where: { userId: { _eq: $userId }, courseId: { _eq: $courseId }, status: { _eq: OPEN }, expiresAt: { _gt: $now } }
    ) {
      heldOptionIds
      CourseEnrollments_aggregate(where: { isTest: { _eq: false }, status: { _in: [APPLIED, EXPIRED] } }) {
        aggregate {
          count
        }
      }
    }
    User_by_pk(id: $userId) {
      email
      firstName
      lastName
    }
  }
`;

// The enrollments of the other people of an Order, with the Order that holds them, if any.
const GET_TICKET_PEOPLE_ENROLLMENTS = gql`
  query GetTicketPeopleEnrollments($courseId: Int!, $userIds: [uuid!]!) {
    CourseEnrollment(where: { courseId: { _eq: $courseId }, userId: { _in: $userIds }, isTest: { _eq: false } }) {
      id
      userId
      status
      Order {
        id
        status
        userId
        expiresAt
        stripeCheckoutSessionId
      }
    }
  }
`;

// The other people in this account's recent Orders, and the mail to the addresses of this Order's
// people (from anyone, as GUEST_THROTTLE.perAddressMail counts it). `mailWhere` matches any of
// those addresses, case-insensitively, since the window.
const COUNT_RECENT_TICKET_ORDER_ACTIVITY = gql`
  query CountRecentTicketOrderActivity($buyerId: uuid!, $since: timestamptz!, $mailWhere: MailLog_bool_exp!) {
    recentOthers: CourseEnrollment(
      where: { userId: { _neq: $buyerId }, Order: { userId: { _eq: $buyerId }, created_at: { _gt: $since } } }
    ) {
      User {
        email
      }
    }
    recentMail: MailLog(where: $mailWhere) {
      to
    }
  }
`;

const INSERT_TICKET_GUEST_USER = gql`
  mutation InsertTicketGuestUser($firstName: String!, $lastName: String!, $email: String!) {
    insert_User_one(object: { firstName: $firstName, lastName: $lastName, email: $email, status: GUEST }) {
      id
    }
  }
`;

const INSERT_TICKET_ORDER = gql`
  mutation InsertTicketOrder(
    $userId: uuid!
    $courseId: Int!
    $expiresAt: timestamptz!
    $returnUrl: String
    $rightOfWithdrawal: Boolean!
    $earlyStartAcceptedAt: timestamptz
  ) {
    insert_Order_one(
      object: {
        userId: $userId
        courseId: $courseId
        status: OPEN
        expiresAt: $expiresAt
        returnUrl: $returnUrl
        rightOfWithdrawal: $rightOfWithdrawal
        earlyStartAcceptedAt: $earlyStartAcceptedAt
      }
    ) {
      id
    }
  }
`;

// A new enrollment, or the buyer's earlier one that never got a place (APPLIED from an abandoned
// checkout, or CANCELLED): the `where` keeps every other row - above all a paid one, which on a
// course with application is APPLIED too - untouched, and then nothing is returned. An invited buyer's
// row (`invited`) is replaced only while it is INVITED, and keeps that status and so its place.
const UPSERT_TICKET_ENROLLMENT = gql`
  mutation UpsertTicketEnrollment(
    $userId: uuid!
    $courseId: Int!
    $orderId: Int!
    $ticketOptionId: Int!
    $priceAtPurchase: Int!
    $vatRateAtPurchase: numeric!
    $termsAcceptedAt: timestamptz!
    $ticketAnswers: jsonb!
    $updateColumns: [CourseEnrollment_update_column!]!
    $replaceable: CourseEnrollment_bool_exp!
  ) {
    insert_CourseEnrollment(
      objects: {
        userId: $userId
        courseId: $courseId
        status: APPLIED
        motivationLetter: ""
        orderId: $orderId
        ticketOptionId: $ticketOptionId
        priceAtPurchase: $priceAtPurchase
        vatRateAtPurchase: $vatRateAtPurchase
        termsAcceptedAt: $termsAcceptedAt
        ticketAnswers: $ticketAnswers
        cancellationRequestedAt: null
        cancellationRequestReason: null
      }
      on_conflict: {
        constraint: uniqueUserCourse
        update_columns: $updateColumns
        where: $replaceable
      }
    ) {
      affected_rows
      returning {
        id
      }
    }
  }
`;

const TICKET_ENROLLMENT_COLUMNS = [
  'orderId',
  'ticketOptionId',
  'priceAtPurchase',
  'vatRateAtPurchase',
  'termsAcceptedAt',
  'ticketAnswers',
  'cancellationRequestedAt',
  'cancellationRequestReason',
];
const REPLACES_UNPLACED = {
  updateColumns: ['status', ...TICKET_ENROLLMENT_COLUMNS],
  replaceable: {
    isTest: { _eq: false },
    _or: [
      { status: { _eq: 'CANCELLED' } },
      { status: { _eq: 'APPLIED' }, _not: { Order: { status: { _eq: 'COMPLETED' } } } },
    ],
  },
};
const REPLACES_INVITED = {
  updateColumns: TICKET_ENROLLMENT_COLUMNS,
  replaceable: { isTest: { _eq: false }, status: { _eq: 'INVITED' } },
};

// Every place of the course now taken, counted as in GetTicketPurchase, read after this Order's own
// rows are written.
const COUNT_TAKEN_COURSE_PLACES = gql`
  query CountTakenCoursePlaces($courseId: Int!, $now: timestamptz!) {
    Course_by_pk(id: $courseId) {
      maxParticipants
      activeParticipantCount
      waitlistCount
      openTicketCheckouts: CourseEnrollments_aggregate(
        where: {
          isTest: { _eq: false }
          status: { _in: [APPLIED, EXPIRED] }
          Order: { status: { _eq: OPEN }, expiresAt: { _gt: $now } }
        }
      ) {
        aggregate {
          count
        }
      }
    }
  }
`;

// Every place of each option now taken (ticket_option_sold_count and
// ticket_option_in_checkout_count), read after this Order's own rows are written.
const COUNT_TAKEN_TICKET_PLACES = gql`
  query CountTakenTicketPlaces($optionIds: [Int!]!) {
    TicketOption(where: { id: { _in: $optionIds } }) {
      id
      capacity
      soldCount
      inCheckoutCount
    }
  }
`;

// Add-ons of one person's Ticket in this Order. A row of an earlier Order of the same enrollment
// stays: it no longer counts, because the enrollment now belongs to this Order.
const INSERT_TICKET_ADDONS = gql`
  mutation InsertTicketAddons($addons: [CourseEnrollmentTicketAddon_insert_input!]!) {
    insert_CourseEnrollmentTicketAddon(objects: $addons) {
      affected_rows
    }
  }
`;

// Releases an open Order (EXPIRED when superseded, FAILED when it could not be bought).
const SET_TICKET_ORDER_STATUS = gql`
  mutation SetTicketOrderStatus($id: Int!, $status: OrderStatus_enum!) {
    update_Order(where: { id: { _eq: $id }, status: { _eq: OPEN } }, _set: { status: $status }) {
      affected_rows
      returning {
        stripeCheckoutSessionId
      }
    }
  }
`;

// Ends the buyer's other open Orders in the course that no longer hold anyone, because this Order
// took over the enrollment: two tabs may apply at the same moment, before either sees the other.
const EXPIRE_SUPERSEDED_TICKET_ORDERS = gql`
  mutation ExpireSupersededTicketOrders($userId: uuid!, $courseId: Int!, $orderId: Int!) {
    update_Order(
      where: {
        userId: { _eq: $userId }
        courseId: { _eq: $courseId }
        id: { _neq: $orderId }
        status: { _eq: OPEN }
        _not: { CourseEnrollments: {} }
      }
      _set: { status: EXPIRED }
    ) {
      returning {
        id
        stripeCheckoutSessionId
      }
    }
  }
`;

// Nothing is updated when another checkout of the buyer ended this Order meanwhile.
const SET_TICKET_ORDER_SESSION = gql`
  mutation SetTicketOrderSession($id: Int!, $sessionId: String!) {
    update_Order(where: { id: { _eq: $id }, status: { _eq: OPEN } }, _set: { stripeCheckoutSessionId: $sessionId }) {
      affected_rows
    }
  }
`;

const COMPLETE_FREE_TICKET_ORDER = gql`
  mutation CompleteFreeTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: OPEN } }, _set: { status: COMPLETED }) {
      affected_rows
    }
    update_CourseEnrollment(
      where: { orderId: { _eq: $orderId }, status: { _in: [APPLIED, INVITED] } }
      _set: { status: CONFIRMED }
    ) {
      affected_rows
    }
  }
`;

// A free tier on a course with application: applied, and still undecided.
const COMPLETE_FREE_TICKET_APPLICATION = gql`
  mutation CompleteFreeTicketApplication($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: OPEN } }, _set: { status: COMPLETED }) {
      affected_rows
    }
  }
`;

const refuse = (messageKey, error, personIndex) => ({
  success: false,
  error,
  messageKey,
  ...(personIndex === undefined ? {} : { personIndex }),
});

/** More people than any Order may hold, checked before anything else is read. */
const MAX_POSTED_PEOPLE = 100;

/**
 * The Order the browser posted, in the shape of the rules module, or null when it is none. Without
 * one, `tierId` with `addonIds` and `answers` buys one Ticket for the buyer (the call of #2334).
 * @param {unknown} posted
 * @param {unknown} tierId
 * @returns {import('../ticketRules/index.js').Order | null}
 */
export function orderFromInput(posted, tierId, addonIds = [], answers = {}) {
  if (posted == null) return Number.isInteger(tierId) ? buyerOnlyOrder(String(tierId), addonIds, answers) : null;
  if (typeof posted !== 'object' || !Array.isArray(posted.people) || posted.people.length > MAX_POSTED_PEOPLE) {
    return null;
  }
  const text = (value) => (typeof value === 'string' ? value : '');
  return {
    buyerAttends: posted.buyerAttends !== false,
    people: posted.people.map((person) => ({
      tierId: person?.tierId == null ? null : String(person.tierId),
      addonIds: Array.isArray(person?.addonIds) ? person.addonIds.map(String) : [],
      answers:
        person?.answers && typeof person.answers === 'object' && !Array.isArray(person.answers) ? person.answers : {},
      name: normalizeName(text(person?.name)),
      email: normalizeEmail(text(person?.email)),
    })),
  };
}

/** A person's one name field as the User's first and last name: the last word is the last name. */
export function splitName(name) {
  const words = normalizeName(name).split(' ');
  if (words.length < 2) return { firstName: words[0] ?? '', lastName: '' };
  return { firstName: words.slice(0, -1).join(' '), lastName: words[words.length - 1] };
}

/**
 * The User a person of the Order already is: the account with their email, else the guest record,
 * else null. Existing records are left as they are - the buyer is not their owner.
 */
async function existingPersonUserId(client, person) {
  const { account, guest } = await findUsersByEmail(client, person.email);
  return (account ?? guest)?.id ?? null;
}

/** A new guest for a person nobody knows yet: created only once every check has passed. */
async function createPersonGuest(client, logger, person) {
  try {
    const inserted = await client.request(INSERT_TICKET_GUEST_USER, { ...splitName(person.name), email: person.email });
    return inserted.insert_User_one.id;
  } catch (error) {
    // A concurrent request created the guest first (User_email_guest_key): use that row.
    const { guest: raced } = await findUsersByEmail(client, person.email);
    if (!raced) throw error;
    logger.info('Guest of a Ticket Order was created concurrently; reusing it');
    return raced.id;
  }
}

/**
 * Whether an enrollment of another person lets the buyer buy them a Ticket now: none, cancelled,
 * or applied without a live checkout of someone else (the buyer's own earlier one is ended).
 */
function otherPersonMayBeBought(enrollment, buyerId, now) {
  if (!enrollment || enrollment.status === 'CANCELLED') return true;
  if (enrollment.status !== 'APPLIED') return false;
  const order = enrollment.Order;
  if (!order) return true;
  if (order.status === 'COMPLETED') return false;
  const live = order.status === 'OPEN' && new Date(order.expiresAt) > now;
  return !live || order.userId === buyerId;
}

/** Places of the course left beside open Ticket checkouts, null without a limit; below 0 when overbooked. */
const placesLeftInCourse = (course) => {
  const placesOpen = placesOpenForRegistration(course);
  return placesOpen === null ? null : placesOpen - (course.openTicketCheckouts?.aggregate?.count ?? 0);
};

/** soldOut -> SOLD_OUT: problem codes of the rules module as message keys. */
const messageKeyOf = (code) => code.replace(/([A-Z])/g, '_$1').toUpperCase();

/**
 * The buyer's return address when its origin is one the Program registered, else null.
 * @param {unknown} url
 * @param {string[] | null | undefined} allowedOrigins
 * @returns {string | null}
 */
export function allowedReturnUrl(url, allowedOrigins) {
  if (typeof url !== 'string' || url.trim() === '') return null;
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const origins = new Set(
    (allowedOrigins ?? []).flatMap((origin) => {
      try {
        return [new URL(origin).origin];
      } catch {
        return [];
      }
    })
  );
  return origins.has(parsed.origin) ? parsed.href : null;
}

/** Whether the buyer may buy now, given their enrollment in the course (if any). */
function enrollmentAllowsPurchase(enrollment) {
  if (!enrollment) return true;
  if (enrollment.status === 'CANCELLED') return true;
  return enrollment.status === 'APPLIED' && enrollment.Order?.status !== 'COMPLETED';
}

/**
 * Why the buyer may not apply with payment, given their enrollment in the course (if any), or null.
 * APPLIED without an Order is an application from before the course asked for payment: it counts,
 * and is not replaced by a checkout.
 */
function applicationRefusal(enrollment) {
  if (enrollment?.status === 'REJECTED') return refuse('APPLICATION_DECLINED', 'The application was declined');
  const applied = enrollment?.status === 'APPLIED' && (!enrollment.Order || enrollment.Order.status === 'COMPLETED');
  if (applied) return refuse('ALREADY_APPLIED', 'Already applied to this course');
  return enrollmentAllowsPurchase(enrollment) ? null : refuse('ALREADY_ENROLLED', 'Already enrolled in this course');
}

/**
 * A Stripe line item for one of the rules' line items: the option's Stripe price while it still
 * charges exactly the stored price, otherwise the stored price itself (the price sync may lag).
 */
async function stripeLineItem(stripe, item, option, courseTitle, taxRateId, logger) {
  let priceId = null;
  if (option?.stripePriceId) {
    try {
      const price = await stripe.prices.retrieve(option.stripePriceId);
      if (price.active && price.type === 'one_time' && price.currency === 'eur' && price.unit_amount === item.price) {
        priceId = price.id;
      }
    } catch (error) {
      logger.warn('Stripe price of a Ticket option not usable, charging the stored price', {
        optionId: item.optionId,
        error: error.message,
      });
    }
  }
  const base = priceId
    ? { price: priceId, quantity: 1 }
    : {
        price_data: { currency: 'eur', product_data: { name: `${courseTitle}: ${item.name}` }, unit_amount: item.price },
        quantity: 1,
      };
  return taxRateId ? { ...base, tax_rates: [taxRateId] } : base;
}

/**
 * Whether an Order would let this account put too many people into Orders, or mail one address
 * too often, within the throttle window (#2337, like GUEST_THROTTLE for the guest forms).
 *
 * People are counted by address and once each, so trying again with the same people is not more
 * people. The refusal is plain rather than a fake success, as a buyer must learn that nothing was
 * bought; it does not say which address or which limit, so it tells little about an address.
 */
async function ticketOrderThrottled(client, logger, { buyerId, courseId, order, ticket, now }) {
  const others = order.people.filter((_, index) => !(order.buyerAttends && index === 0));
  if (others.length === 0) return false;
  const since = new Date(now.getTime() - THROTTLE_WINDOW_MS).toISOString();
  const emails = [...new Set(others.map((person) => person.email))];
  const { recentOthers = [], recentMail = [] } = await client.request(COUNT_RECENT_TICKET_ORDER_ACTIVITY, {
    buyerId,
    since,
    mailWhere: { created_at: { _gt: since }, _or: emails.map((email) => ({ to: { _ilike: escapeLikePattern(email) } })) },
  });

  const people = new Set([...recentOthers.map((e) => normalizeEmail(e.User?.email)), ...emails]);
  // A course that allows bigger Orders still gets one full Order through.
  const peopleLimit = Math.max(TICKET_ORDER_THROTTLE.othersPerBuyer, ticket.maxPerOrder);
  const perAddressMail = Math.max(0, ...emails.map((email) => recentMail.filter((m) => normalizeEmail(m.to) === email).length));
  if (people.size <= peopleLimit && !classifyGuestThrottle({ perAddressMail })) return false;

  logger.warn(
    `Ticket Order throttled for course ${courseId} ` +
      `(people=${people.size}/${peopleLimit}, mail to one address=${perAddressMail}/${GUEST_THROTTLE.perAddressMail})`
  );
  return true;
}

/**
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any, now?: () => Date }} [deps]
 */
export default async function buyTicket(req, logger, { client: providedClient, stripe: providedStripe, now = () => new Date() } = {}) {
  const buyerId = req.body?.session_variables?.['x-hasura-user-id'];
  const { courseId, tierId, addonIds = [], acceptTerms, acceptEarlyStart, returnUrl, answers, order: postedOrder, locale } = req.body?.input ?? {};

  if (!buyerId) return refuse('UNAUTHORIZED', 'Missing authenticated session user');
  if (addonIds !== null && !(Array.isArray(addonIds) && addonIds.every(Number.isInteger))) {
    return refuse('INVALID_INPUT', 'addonIds must be a list of option ids');
  }
  // Answers to the Ticket Questions by question id; the rules check each one.
  const answersGiven = answers ?? {};
  if (typeof answersGiven !== 'object' || Array.isArray(answersGiven)) return refuse('INVALID_INPUT', 'answers must be an object');
  // The whole Order (#2337), or the buyer's own Ticket from tierId, addonIds and answers.
  const order = orderFromInput(postedOrder, tierId, (addonIds ?? []).map(String), answersGiven);
  if (!Number.isInteger(courseId) || !order) return refuse('INVALID_INPUT', 'courseId and an Order or tierId are required');

  try {
    const client = providedClient ?? createHasuraClient();
    const { Course_by_pk: course, User_by_pk: buyer, ownCheckouts = [] } = await client.request(GET_TICKET_PURCHASE, {
      courseId,
      userId: buyerId,
      now: now().toISOString(),
    });

    if (!course) return refuse('COURSE_NOT_FOUND', 'Course not found');
    // People apply with payment and are chosen afterwards, or register directly.
    const selection = course.registrationType === APPLICATION_WITH_PAYMENT;
    const onSale =
      course.published &&
      course.Program?.published &&
      (selection || String(course.registrationType ?? '').startsWith('DIRECT')) &&
      !course.externalRegistrationLink &&
      course.Ticket;
    if (!onSale) return refuse('NOT_ON_SALE', 'This course does not sell Tickets');

    const ticket = withoutCheckouts(
      ticketFromRow(course.Ticket),
      ownCheckouts.flatMap((o) => o.heldOptionIds ?? [])
    );
    const isEvent = course.Program.type === 'EVENTS';
    if (publishProblems(ticket, { isEvent }).length > 0) return refuse('TICKET_NOT_READY', 'The Ticket is not ready for sale');

    // The buyer's own enrollment matters only when they take a place.
    const [enrollment] = order.buyerAttends ? course.CourseEnrollments ?? [] : [];
    const invited = !selection && enrollment?.status === 'INVITED';
    if (invited) {
      const { invitationExpirationDate } = enrollment;
      const access = checkoutAccess({ status: 'INVITED', invitationExpirationDate, placesOpen: null, now: now() });
      if (!access.allowed) return refuse(access.messageKey, 'The invitation has expired');
    }
    // An invited buyer holds their place already; everyone else in the Order needs a new one.
    const newPlaces = invited ? order.people.length - 1 : Math.max(1, order.people.length);
    if (newPlaces > 0 && isCourseRegistrationClosed(course.applicationEnd, now())) {
      return refuse('REGISTRATION_CLOSED', 'Registration is closed');
    }
    // Applying stays possible on a full course.
    const placesLeft = selection ? null : placesLeftInCourse(course);
    const ownPlaces = ownCheckouts.reduce((sum, o) => sum + (o.CourseEnrollments_aggregate?.aggregate?.count ?? 0), 0);
    if (newPlaces > 0 && placesLeft !== null && placesLeft + ownPlaces < newPlaces) {
      return refuse('COURSE_FULL', 'The course is full');
    }
    if (acceptTerms !== true) return refuse('TERMS_NOT_ACCEPTED', 'The terms must be accepted');

    const refusal = selection ? applicationRefusal(enrollment) : null;
    if (refusal) return refusal;
    if (!selection && !invited && !enrollmentAllowsPurchase(enrollment)) return refuse('ALREADY_ENROLLED', 'Already enrolled in this course');

    const [problem] = orderProblems(ticket, order, { selection });
    if (problem) {
      return refuse(messageKeyOf(problem.code), `The Order cannot be bought: ${problem.code}`, problem.personIndex);
    }
    // The rules accept any a@b.c; the guest forms ask a little more of an address and a name.
    const badPersonIndex = order.people.findIndex(
      (person, index) => !(order.buyerAttends && index === 0) && (!isValidName(person.name) || !isValidEmail(person.email))
    );
    if (badPersonIndex >= 0) {
      const person = order.people[badPersonIndex];
      return refuse(isValidName(person.name) ? 'EMAIL_INVALID' : 'NAME_INVALID', 'A person is not valid', badPersonIndex);
    }

    const organization = course.Program?.Organization ?? null;
    const orgVatRate = organization?.defaultVatRate != null ? Number(organization.defaultVatRate) : null;
    const items = lineItems(ticket, order, orgVatRate);
    const total = items.reduce((sum, item) => sum + item.price, 0);
    // Only a contract for money can be withdrawn from.
    const rightOfWithdrawal = total > 0 && rightOfWithdrawalOf(ticket, { isEvent }) === true;
    const sessions = [...(course.Sessions ?? []), ...(course.Program.Sessions ?? [])];
    const needsEarlyStart = rightOfWithdrawal && asksForEarlyStart({ selection, sessions, now: now() });
    if (needsEarlyStart && acceptEarlyStart !== true) {
      return refuse('EARLY_START_NOT_ACCEPTED', 'The course may start within the withdrawal period');
    }

    // Not too many people, nor mail to one address, in an hour, before anyone is looked up or made a
    // guest. Paid tiers too: their guests are created before payment.
    const throttled = await ticketOrderThrottled(client, logger, { buyerId, courseId, order, ticket, now: now() });
    if (throttled) return refuse('TOO_MANY_PEOPLE_RECENTLY', 'Too many people put into Orders, or mailed, lately');

    // Who each Ticket is for: the buyer, or the User with the person's email.
    const participantIds = [];
    for (const [index, person] of order.people.entries()) {
      if (order.buyerAttends && index === 0) {
        participantIds.push(buyerId);
        continue;
      }
      const userId = await existingPersonUserId(client, person);
      if (order.buyerAttends && userId === buyerId) {
        return refuse('DUPLICATE_EMAIL', "Another person has the buyer's email", index);
      }
      participantIds.push(userId);
    }
    const othersIds = participantIds.filter((id) => id !== null && id !== buyerId);
    const { CourseEnrollment: othersEnrollments = [] } = othersIds.length
      ? await client.request(GET_TICKET_PEOPLE_ENROLLMENTS, { courseId, userIds: othersIds })
      : {};
    // The buyer's own earlier checkouts still holding one of these people end before this one opens.
    const earlierOrders = new Map();
    for (const [index, userId] of participantIds.entries()) {
      if ((order.buyerAttends && index === 0) || userId === null) continue;
      // A buyer who takes no place may still name themself as one of the people.
      const personEnrollment =
        userId === buyerId ? course.CourseEnrollments?.[0] : othersEnrollments.find((e) => e.userId === userId);
      const mayBeBought =
        userId === buyerId ? enrollmentAllowsPurchase(personEnrollment) : otherPersonMayBeBought(personEnrollment, buyerId, now());
      if (!mayBeBought) return refuse('ALREADY_ENROLLED', 'A person of the Order is already in the course', index);
      const held = personEnrollment?.Order;
      if (held?.status === 'OPEN' && (userId === buyerId || held.userId === buyerId)) earlierOrders.set(held.id, held);
    }

    const frontendUrl = config.env('FRONTEND_URL')?.replace(/\/+$/, '');
    if (!frontendUrl) return refuse('FRONTEND_URL_NOT_CONFIGURED', 'Frontend URL not configured');
    // German pages have no prefix (i18n.defaultLocale in the frontend's next.config.js).
    const courseUrl = `${frontendUrl}${locale === 'en' ? '/en' : ''}/course/${courseId}`;
    let stripe = providedStripe ?? null;
    const earlierOrder = enrollment?.Order;
    if (earlierOrder?.status === 'OPEN') earlierOrders.set(earlierOrder.id, earlierOrder);
    const needsStripe = total > 0 || [...earlierOrders.values()].some((o) => o.stripeCheckoutSessionId);
    if (needsStripe && !stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
      // A synchronous action: Hasura gives up after 30 s, so no single call may take most of that.
      stripe = new Stripe(stripeSecretKey, { timeout: 15000 });
    }

    const alreadyIn = selection ? 'ALREADY_APPLIED' : 'ALREADY_ENROLLED';
    // Trying again: the earlier checkout must end first, or paying it later would take money for
    // an Order that no longer holds the place. A completed one was paid just now (its webhook is
    // on the way); one that cannot be ended may have been.
    for (const earlierOrder of earlierOrders.values()) {
      if (earlierOrder.stripeCheckoutSessionId) {
        try {
          const earlier = await stripe.checkout.sessions.retrieve(earlierOrder.stripeCheckoutSessionId);
          if (earlier.status === 'complete') return refuse(alreadyIn, 'The earlier checkout was paid');
          if (earlier.status === 'open') await stripe.checkout.sessions.expire(earlierOrder.stripeCheckoutSessionId);
        } catch (error) {
          logger.warn('Could not end the earlier checkout of a Ticket buyer', { orderId: earlierOrder.id, error: error.message });
          return refuse(alreadyIn, 'The earlier checkout could not be ended');
        }
      }
      const { update_Order: ended } = await client.request(SET_TICKET_ORDER_STATUS, { id: earlierOrder.id, status: 'EXPIRED' });
      // Its checkout may have been opened since it was read above.
      const openedSince = ended?.returning?.[0]?.stripeCheckoutSessionId;
      if (openedSince && openedSince !== earlierOrder.stripeCheckoutSessionId) {
        try {
          if (!stripe) stripe = new Stripe(config.stripeSecretKey(), { timeout: 15000 });
          await stripe.checkout.sessions.expire(openedSince);
        } catch (error) {
          logger.warn('Could not end the earlier checkout of a Ticket buyer', { orderId: earlierOrder.id, error: error.message });
          return refuse(alreadyIn, 'The earlier checkout could not be ended');
        }
      }
    }

    // Everyone checked: only now do people nobody knows yet become guests.
    for (const [index, userId] of participantIds.entries()) {
      if (userId === null) participantIds[index] = await createPersonGuest(client, logger, order.people[index]);
    }

    const startedAt = now();
    const expiresAt = new Date(startedAt.getTime() + MIN_SESSION_MS);
    const { insert_Order_one: createdOrder } = await client.request(INSERT_TICKET_ORDER, {
      userId: buyerId,
      courseId,
      expiresAt: expiresAt.toISOString(),
      returnUrl: allowedReturnUrl(returnUrl, course.Program?.allowedReturnOrigins),
      rightOfWithdrawal,
      earlyStartAcceptedAt: needsEarlyStart ? startedAt.toISOString() : null,
    });
    const orderId = createdOrder.id;
    const release = () => client.request(SET_TICKET_ORDER_STATUS, { id: orderId, status: 'FAILED' });

    // From here on the Order exists: whatever fails releases its places at once rather than when
    // it expires, and ends a checkout already opened for it, which could otherwise still be paid.
    let session = null;
    try {
      // One enrollment per person, each with their own tier, add-ons and answers.
      for (const [personIndex, userId] of participantIds.entries()) {
        const personItems = items.filter((item) => item.personIndex === personIndex);
        const tierItem = personItems.find((item) => item.kind === 'tier');
        // Only the answers to the questions this person is asked are kept.
        const { answers: ticketAnswers } = tidy(ticket, order.people[personIndex]);
        const upserted = await client.request(UPSERT_TICKET_ENROLLMENT, {
          userId,
          courseId,
          orderId,
          ticketOptionId: Number(tierItem.optionId),
          priceAtPurchase: tierItem.price,
          vatRateAtPurchase: tierItem.vatRate,
          termsAcceptedAt: startedAt.toISOString(),
          ticketAnswers,
          ...(invited && personIndex === 0 ? REPLACES_INVITED : REPLACES_UNPLACED),
        });
        if (!upserted.insert_CourseEnrollment?.affected_rows) {
          await release();
          return refuse(alreadyIn, 'Already enrolled in this course', order.people.length > 1 ? personIndex : undefined);
        }

        const addonItems = personItems.filter((item) => item.kind === 'addon');
        if (addonItems.length > 0) {
          await client.request(INSERT_TICKET_ADDONS, {
            addons: addonItems.map((item) => ({
              courseEnrollmentId: upserted.insert_CourseEnrollment.returning[0].id,
              orderId,
              ticketOptionId: Number(item.optionId),
              priceAtPurchase: item.price,
              vatRateAtPurchase: item.vatRate,
            })),
          });
        }
      }

      if (selection) {
        const { update_Order: superseded } = await client.request(EXPIRE_SUPERSEDED_TICKET_ORDERS, { userId: buyerId, courseId, orderId });
        for (const { id, stripeCheckoutSessionId } of superseded.returning) {
          if (!stripeCheckoutSessionId) continue;
          if (!stripe) stripe = new Stripe(config.stripeSecretKey(), { timeout: 15000 });
          // Paid all the same: the webhook refunds an Order that holds nobody.
          await stripe.checkout.sessions.expire(stripeCheckoutSessionId).catch((error) =>
            logger.warn('Could not end a superseded Ticket checkout', { orderId: id, error: error.message })
          );
        }
      }

      if (!selection && newPlaces > 0 && course.maxParticipants != null) {
        const { Course_by_pk: counted } = await client.request(COUNT_TAKEN_COURSE_PLACES, { courseId, now: now().toISOString() });
        if (placesLeftInCourse(counted) < 0) {
          logger.info('Course filled up by a concurrent checkout', { orderId, courseId });
          await release();
          return refuse('COURSE_FULL', 'The course filled up meanwhile');
        }
      }

      const options = [...ticket.tiers, ...ticket.addons];
      // Applications are taken beyond the capacity: only accepted people count towards it.
      const limited = selection ? [] : items.filter((item) => options.find((o) => o.id === item.optionId)?.capacity != null);
      if (limited.length > 0) {
        const { TicketOption: counted } = await client.request(COUNT_TAKEN_TICKET_PLACES, {
          optionIds: [...new Set(limited.map((item) => Number(item.optionId)))],
        });
        const soldOut = counted.find((o) => o.capacity !== null && o.soldCount + o.inCheckoutCount > o.capacity);
        if (soldOut) {
          logger.info('Ticket option sold out to a concurrent checkout', { orderId, optionId: soldOut.id });
          await release();
          return refuse('SOLD_OUT', 'An option was sold out meanwhile');
        }
      }

      if (total === 0) {
        const completed = await client.request(selection ? COMPLETE_FREE_TICKET_APPLICATION : COMPLETE_FREE_TICKET_ORDER, { orderId });
        if (selection && !completed.update_Order.affected_rows) return refuse('CHECKOUT_CREATION_ERROR', 'Another checkout ended this Order');
        logger.info(selection ? 'Free Ticket application received' : 'Free Ticket confirmed', { orderId, courseId });
        return { success: true, checkoutUrl: `${courseUrl}/payment-success?order=${orderId}`, orderId };
      }

      const optionsById = new Map((course.Ticket.TicketOptions ?? []).map((o) => [String(o.id), o]));
      const taxRates = new Map();
      for (const rate of new Set(items.map((i) => i.vatRate))) {
        taxRates.set(rate, rate > 0 ? await getOrCreateTaxRate(stripe, rate, true, logger) : null);
      }
      const stripeItems = [];
      for (const item of items) {
        stripeItems.push(
          await stripeLineItem(stripe, item, optionsById.get(item.optionId), course.title, taxRates.get(item.vatRate), logger)
        );
      }

      const customerId = buyer?.email?.includes('@') ? await getOrCreateCustomer(stripe, buyer.email.trim()) : null;
      const source = buildCourseSource(course.Program?.type ?? null);
      const servicePeriod = course.Program?.lectureStart
        ? buildServicePeriodField(course.Program.lectureStart, course.Program.lectureEnd)
        : buildServicePeriodField(startedAt);
      const metadata = {
        orderId: String(orderId),
        courseId: String(courseId),
        courseName: course.title ?? '',
        source,
        organizationId: organization?.id != null ? String(organization.id) : '',
        organizationName: organization?.name ?? '',
      };

      session = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: stripeItems,
        ...buildPaymentMethodConfig(customerId),
        invoice_creation: buildInvoiceCreation(organization, {
          customFields: [servicePeriod],
          metadata: { orderId: String(orderId), courseId: String(courseId), source },
        }),
        success_url: `${courseUrl}/payment-success?session_id={CHECKOUT_SESSION_ID}&order=${orderId}`,
        cancel_url: `${courseUrl}/payment-cancelled?order=${orderId}`,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        metadata,
        payment_intent_data: {
          description: buildCoursePaymentDescription(course.Program?.type ?? null, course.title ?? null, organization?.name ?? null),
          metadata,
        },
      });
      const { update_Order: stored } = await client.request(SET_TICKET_ORDER_SESSION, { id: orderId, sessionId: session.id });
      if (!stored.affected_rows) throw new Error('Another checkout of the buyer ended this Order');

      logger.info('Ticket checkout opened', { orderId, courseId, sessionId: session.id, total });
      return { success: true, checkoutUrl: session.url, orderId };
    } catch (error) {
      logger.error('Could not open the Ticket checkout', { orderId, error: error.message });
      if (session) {
        await stripe.checkout.sessions.expire(session.id).catch((expireError) =>
          logger.error('Could not end the checkout of a failed Ticket Order', { orderId, error: expireError.message })
        );
      }
      await release().catch((releaseError) =>
        logger.error('Could not release a failed Ticket Order', { orderId, error: releaseError.message })
      );
      return refuse('CHECKOUT_CREATION_ERROR', 'The checkout could not be opened');
    }
  } catch (error) {
    logger.error('Error buying a Ticket', { error: error.message, stack: error.stack });
    return refuse('CHECKOUT_CREATION_ERROR', 'The Ticket could not be bought');
  }
}
