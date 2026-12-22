import Stripe from 'stripe';
import { gql } from 'graphql-request';

import { buyerOnlyOrder, lineItems, orderProblems, publishProblems, ticketFromRow, tidy } from '../ticketRules/index.js';
import {
  buildCoursePaymentDescription,
  buildCourseSource,
  buildInvoiceCreation,
  buildPaymentMethodConfig,
  buildServicePeriodField,
  getOrCreateCustomer,
  getOrCreateTaxRate,
} from '../lib/stripeTax.js';
import { MIN_SESSION_MS, placesOpenForRegistration } from '../lib/checkoutAccess.js';
import { isCourseRegistrationClosed } from '../lib/guestRegistration.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';

/**
 * Buying a Ticket (ADR 0010, issues #2334, #2335), called once when the buyer continues to
 * payment.
 *
 * Loads the course's Ticket with its live sold and in-checkout counts, checks the purchase with
 * the shared Ticket rules, creates the Order, the buyer's enrollment (APPLIED, terms accepted
 * now) and its add-ons, each with price and VAT at purchase, and opens a Stripe Checkout from the
 * rules' line items. The Stripe webhook confirms the
 * enrollment and writes the invoice (frontend lib/stripeTicketOrder.ts).
 *
 * Nothing the browser says is trusted beyond the buyer's choice: the course must be on sale and
 * its Ticket must pass the publish checks here, whatever the Ticket tab showed. The action runs
 * with the admin secret, so authorization lives here.
 *
 * An open Order holds its places until its checkout ends (Order.expiresAt). Two buyers racing for
 * the last place of a tier or add-on both create their Order and its rows, then recount every place
 * taken, their own included, and release their Order if the option is over capacity. Whoever
 * recounts later always sees the other's rows, so a place is never sold twice; in a close race both
 * may be refused, and the place is free again at once.
 *
 * The answers to the Ticket Questions (#2336) are checked by the same rules: a required one missing
 * refuses the Order. Only answers to the questions the buyer is asked are stored, on the enrollment.
 *
 * Courses without a Ticket keep the Formbricks flow (createEnrollmentWithAddons,
 * createStripeCheckout).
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
      # Places held by open Ticket checkouts: not in activeParticipantCount until they are paid.
      openTicketCheckouts: CourseEnrollments_aggregate(
        where: { isTest: { _eq: false }, Order: { status: { _eq: OPEN }, expiresAt: { _gt: $now } } }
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
        Organization {
          id
          name
          defaultVatRate
          defaultTaxExemptionNote
          invoiceFooterText
        }
      }
      Ticket {
        id
        maxPerOrder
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
        Order {
          id
          status
          stripeCheckoutSessionId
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

const INSERT_TICKET_ORDER = gql`
  mutation InsertTicketOrder(
    $userId: uuid!
    $courseId: Int!
    $expiresAt: timestamptz!
    $returnUrl: String
  ) {
    insert_Order_one(
      object: { userId: $userId, courseId: $courseId, status: OPEN, expiresAt: $expiresAt, returnUrl: $returnUrl }
    ) {
      id
    }
  }
`;

// A new enrollment, or the buyer's earlier one that never got a place (APPLIED from an abandoned
// checkout, or CANCELLED): the `where` keeps every other row - above all a paid one - untouched,
// and then nothing is returned.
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
        update_columns: [
          status
          orderId
          ticketOptionId
          priceAtPurchase
          vatRateAtPurchase
          termsAcceptedAt
          ticketAnswers
          cancellationRequestedAt
          cancellationRequestReason
        ]
        where: { isTest: { _eq: false }, status: { _in: [APPLIED, CANCELLED] } }
      }
    ) {
      affected_rows
      returning {
        id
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

// Add-ons of the buyer's Ticket in this Order. A row of an earlier Order of the same enrollment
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
    }
  }
`;

const SET_TICKET_ORDER_SESSION = gql`
  mutation SetTicketOrderSession($id: Int!, $sessionId: String!) {
    update_Order_by_pk(pk_columns: { id: $id }, _set: { stripeCheckoutSessionId: $sessionId }) {
      id
    }
  }
`;

const COMPLETE_FREE_TICKET_ORDER = gql`
  mutation CompleteFreeTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: OPEN } }, _set: { status: COMPLETED }) {
      affected_rows
    }
    update_CourseEnrollment(where: { orderId: { _eq: $orderId }, status: { _eq: APPLIED } }, _set: { status: CONFIRMED }) {
      affected_rows
    }
  }
`;

const refuse = (messageKey, error) => ({ success: false, error, messageKey });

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
 * @param {import('express').Request} req
 * @param {import('winston').Logger} logger
 * @param {{ client?: { request: Function }, stripe?: any, now?: () => Date }} [deps]
 */
export default async function buyTicket(req, logger, { client: providedClient, stripe: providedStripe, now = () => new Date() } = {}) {
  const buyerId = req.body?.session_variables?.['x-hasura-user-id'];
  const { courseId, tierId, addonIds = [], acceptTerms, returnUrl, answers } = req.body?.input ?? {};

  if (!buyerId) return refuse('UNAUTHORIZED', 'Missing authenticated session user');
  if (!Number.isInteger(courseId) || !Number.isInteger(tierId)) return refuse('INVALID_INPUT', 'courseId and tierId are required');
  if (addonIds !== null && !(Array.isArray(addonIds) && addonIds.every(Number.isInteger))) {
    return refuse('INVALID_INPUT', 'addonIds must be a list of option ids');
  }
  // Answers to the Ticket Questions by question id; the rules check each one.
  const answersGiven = answers ?? {};
  if (typeof answersGiven !== 'object' || Array.isArray(answersGiven)) return refuse('INVALID_INPUT', 'answers must be an object');

  try {
    const client = providedClient ?? createHasuraClient();
    const { Course_by_pk: course, User_by_pk: buyer } = await client.request(GET_TICKET_PURCHASE, {
      courseId,
      userId: buyerId,
      now: now().toISOString(),
    });

    if (!course) return refuse('COURSE_NOT_FOUND', 'Course not found');
    const onSale =
      course.published &&
      course.Program?.published &&
      String(course.registrationType ?? '').startsWith('DIRECT') &&
      !course.externalRegistrationLink &&
      course.Ticket;
    if (!onSale) return refuse('NOT_ON_SALE', 'This course does not sell Tickets');

    const ticket = ticketFromRow(course.Ticket);
    if (publishProblems(ticket).length > 0) return refuse('TICKET_NOT_READY', 'The Ticket is not ready for sale');
    if (isCourseRegistrationClosed(course.applicationEnd, now())) return refuse('REGISTRATION_CLOSED', 'Registration is closed');
    const placesOpen = placesOpenForRegistration(course);
    if (placesOpen !== null && placesOpen - (course.openTicketCheckouts?.aggregate?.count ?? 0) <= 0) {
      return refuse('COURSE_FULL', 'The course is full');
    }
    if (acceptTerms !== true) return refuse('TERMS_NOT_ACCEPTED', 'The terms must be accepted');

    const [enrollment] = course.CourseEnrollments ?? [];
    if (!enrollmentAllowsPurchase(enrollment)) return refuse('ALREADY_ENROLLED', 'Already enrolled in this course');

    const order = buyerOnlyOrder(String(tierId), (addonIds ?? []).map(String), answersGiven);
    const [problem] = orderProblems(ticket, order, { selection: false });
    // Only the answers to the questions this person is asked are kept.
    const { answers: ticketAnswers } = tidy(ticket, order.people[0]);
    if (problem) return refuse(messageKeyOf(problem.code), `The Order cannot be bought: ${problem.code}`);

    const organization = course.Program?.Organization ?? null;
    const orgVatRate = organization?.defaultVatRate != null ? Number(organization.defaultVatRate) : null;
    const items = lineItems(ticket, order, orgVatRate);
    const total = items.reduce((sum, item) => sum + item.price, 0);
    const [tierItem, ...addonItems] = items;

    const frontendUrl = config.env('FRONTEND_URL')?.replace(/\/+$/, '');
    if (!frontendUrl) return refuse('FRONTEND_URL_NOT_CONFIGURED', 'Frontend URL not configured');
    let stripe = providedStripe ?? null;
    const needsStripe = total > 0 || (enrollment?.Order?.status === 'OPEN' && enrollment.Order.stripeCheckoutSessionId);
    if (needsStripe && !stripe) {
      const stripeSecretKey = config.stripeSecretKey();
      if (!stripeSecretKey) return refuse('STRIPE_NOT_CONFIGURED', 'Stripe secret key not configured');
      // A synchronous action: Hasura gives up after 30 s, so no single call may take most of that.
      stripe = new Stripe(stripeSecretKey, { timeout: 15000 });
    }

    // Trying again: the earlier checkout must end first, or paying it later would take money for
    // an Order that no longer holds the place. A completed one was paid just now (its webhook is
    // on the way); one that cannot be ended may have been.
    const earlierOrder = enrollment?.Order;
    if (earlierOrder?.status === 'OPEN') {
      if (earlierOrder.stripeCheckoutSessionId) {
        try {
          const earlier = await stripe.checkout.sessions.retrieve(earlierOrder.stripeCheckoutSessionId);
          if (earlier.status === 'complete') return refuse('ALREADY_ENROLLED', 'The earlier checkout was paid');
          if (earlier.status === 'open') await stripe.checkout.sessions.expire(earlierOrder.stripeCheckoutSessionId);
        } catch (error) {
          logger.warn('Could not end the earlier checkout of a Ticket buyer', { orderId: earlierOrder.id, error: error.message });
          return refuse('ALREADY_ENROLLED', 'The earlier checkout could not be ended');
        }
      }
      await client.request(SET_TICKET_ORDER_STATUS, { id: earlierOrder.id, status: 'EXPIRED' });
    }

    const startedAt = now();
    const expiresAt = new Date(startedAt.getTime() + MIN_SESSION_MS);
    const { insert_Order_one: createdOrder } = await client.request(INSERT_TICKET_ORDER, {
      userId: buyerId,
      courseId,
      expiresAt: expiresAt.toISOString(),
      returnUrl: allowedReturnUrl(returnUrl, course.Program?.allowedReturnOrigins),
    });
    const orderId = createdOrder.id;
    const release = () => client.request(SET_TICKET_ORDER_STATUS, { id: orderId, status: 'FAILED' });

    // From here on the Order exists: whatever fails releases its places at once rather than when
    // it expires, and ends a checkout already opened for it, which could otherwise still be paid.
    let session = null;
    try {
      const upserted = await client.request(UPSERT_TICKET_ENROLLMENT, {
        userId: buyerId,
        courseId,
        orderId,
        ticketOptionId: Number(tierItem.optionId),
        priceAtPurchase: tierItem.price,
        vatRateAtPurchase: tierItem.vatRate,
        termsAcceptedAt: startedAt.toISOString(),
        ticketAnswers,
      });
      if (!upserted.insert_CourseEnrollment?.affected_rows) {
        await release();
        return refuse('ALREADY_ENROLLED', 'Already enrolled in this course');
      }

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

      const options = [...ticket.tiers, ...ticket.addons];
      const limited = items.filter((item) => options.find((o) => o.id === item.optionId)?.capacity != null);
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
        await client.request(COMPLETE_FREE_TICKET_ORDER, { orderId });
        logger.info('Free Ticket confirmed', { orderId, courseId });
        return { success: true, checkoutUrl: `${frontendUrl}/course/${courseId}/payment-success?order=${orderId}`, orderId };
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
        success_url: `${frontendUrl}/course/${courseId}/payment-success?session_id={CHECKOUT_SESSION_ID}&order=${orderId}`,
        cancel_url: `${frontendUrl}/course/${courseId}/payment-cancelled?order=${orderId}`,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        metadata,
        payment_intent_data: {
          description: buildCoursePaymentDescription(course.Program?.type ?? null, course.title ?? null, organization?.name ?? null),
          metadata,
        },
      });
      await client.request(SET_TICKET_ORDER_SESSION, { id: orderId, sessionId: session.id });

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
