import Stripe from 'stripe';

import {
  getOrCreateTaxRate,
  buildInvoiceCreation,
  buildPaymentMethodConfig,
  getOrCreateCustomer,
  buildCoursePaymentDescription,
  buildCourseSource,
  buildServicePeriodField,
} from '../lib/stripeTax.js';
import { MIN_SESSION_MS, checkoutAccess, placesOpenForRegistration } from '../lib/checkoutAccess.js';
import { createHasuraClient } from '../lib/hasura.js';
import * as config from '../lib/config.js';
import { APPLICATION_WITH_PAYMENT } from '../lib/registrationTypes.js';

const GET_COURSE = `
  query GetCourseForCheckout($courseId: Int!) {
    Course_by_pk(id: $courseId) {
      id
      title
      registrationType
      sellsTickets
      basePrice
      currency
      stripeProductId
      stripePriceId
      maxParticipants
      activeParticipantCount
      waitlistCount
      Program {
        type
        lectureStart
        lectureEnd
        Organization {
          id
          name
          defaultVatRate
          defaultTaxExemptionNote
          invoiceFooterText
        }
      }
    }
  }
`;

const GET_ENROLLMENT_USER = `
  query GetEnrollmentUser($enrollmentId: Int!) {
    CourseEnrollment_by_pk(id: $enrollmentId) {
      courseId
      userId
      status
      invitationExpirationDate
      User {
        email
      }
    }
  }
`;

/**
 * Creates a Stripe Checkout Session for the base price of a course without a Ticket.
 * Builds success and cancel URLs server-side from FRONTEND_URL for security.
 *
 * @param {Object} req - Request object containing body with courseId, enrollmentId, locale
 * @param {Object} logger - Winston logger instance
 * @param {{ client?: { request: Function } }} [deps]
 * @returns {Object} Checkout session URL
 */
export default async function createStripeCheckout(req, logger, { client: providedClient } = {}) {
  logger.info("########## Create Stripe Checkout ##########");
  logger.debug(`Request body: ${JSON.stringify(req.body)}`);

  try {
    const sessionUserId = req.body?.session_variables?.['x-hasura-user-id'];
    const {
      courseId,
      enrollmentId,
      locale,
    } = req.body.input || req.body;

    if (!courseId) {
      return {
        success: false,
        error: 'Course ID is required',
        messageKey: 'MISSING_COURSE_ID'
      };
    }

    if (!enrollmentId) {
      return {
        success: false,
        error: 'Enrollment ID is required',
        messageKey: 'MISSING_ENROLLMENT_ID'
      };
    }

    if (!sessionUserId) {
      return {
        success: false,
        error: 'Missing authenticated session user',
        messageKey: 'UNAUTHORIZED'
      };
    }

    // Build URLs server-side from trusted FRONTEND_URL
    const frontendUrl = config.env('FRONTEND_URL');
    if (!frontendUrl) {
      logger.error('FRONTEND_URL environment variable not configured');
      return {
        success: false,
        error: 'Frontend URL not configured',
        messageKey: 'FRONTEND_URL_NOT_CONFIGURED'
      };
    }

    // Build success and cancel URLs server-side
    // German pages have no prefix (i18n.defaultLocale in the frontend's next.config.js).
    const courseUrl = `${frontendUrl}${locale === 'en' ? '/en' : ''}/course/${courseId}`;
    const successUrl = `${courseUrl}/payment-success?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${courseUrl}/payment-cancelled`;

    const stripeSecretKey = config.stripeSecretKey();
    if (!stripeSecretKey) {
      logger.error('Stripe secret key missing');
      return {
        success: false,
        error: 'Stripe secret key not configured',
        messageKey: 'STRIPE_NOT_CONFIGURED'
      };
    }

    const stripe = new Stripe(stripeSecretKey);

    const client = providedClient ?? createHasuraClient();

    const courseData = await client.request(GET_COURSE, { courseId });
    const course = courseData.Course_by_pk;

    if (!course) {
      return {
        success: false,
        error: 'Course not found',
        messageKey: 'COURSE_NOT_FOUND'
      };
    }

    // Its price is the Ticket's, never the base price. An invitation is accepted through buyTicket too.
    if (course.sellsTickets || course.registrationType === APPLICATION_WITH_PAYMENT) {
      return {
        success: false,
        error: 'This course is joined by buying a Ticket',
        messageKey: 'TICKET_REQUIRED'
      };
    }

    // Fetch enrollment once to verify ownership and get user email if needed.
    // The Stripe customer is always the enrolled user's: a client-supplied
    // email would select (and let Checkout update) someone else's customer
    // record, so none is accepted.
    let emailToUse = null;
    let access;
    try {
      const enrollmentData = await client.request(GET_ENROLLMENT_USER, { enrollmentId });
      const enrollment = enrollmentData.CourseEnrollment_by_pk;
      if (!enrollment) {
        return {
          success: false,
          error: 'Enrollment not found',
          messageKey: 'ENROLLMENT_NOT_FOUND'
        };
      }

      if (String(enrollment.userId) !== String(sessionUserId)) {
        return {
          success: false,
          error: 'Enrollment does not belong to authenticated user',
          messageKey: 'UNAUTHORIZED'
        };
      }

      if (Number(enrollment.courseId) !== Number(courseId)) {
        return {
          success: false,
          error: 'Enrollment course mismatch',
          messageKey: 'INVALID_ENROLLMENT'
        };
      }

      access = checkoutAccess({
        status: enrollment.status,
        invitationExpirationDate: enrollment.invitationExpirationDate,
        placesOpen: placesOpenForRegistration(course),
      });
      if (!access.allowed) {
        logger.info('Checkout refused', { enrollmentId, status: enrollment.status, messageKey: access.messageKey });
        return {
          success: false,
          error: 'This enrollment cannot be paid for now',
          messageKey: access.messageKey,
        };
      }

      emailToUse = enrollment?.User?.email || null;
    } catch (error) {
      logger.warn('Could not verify enrollment ownership', { error: error.message });
      return {
        success: false,
        error: 'Unable to verify enrollment ownership',
        messageKey: 'UNAUTHORIZED'
      };
    }

    // Build line items array
    const lineItems = [];

    // Add base course price if it exists
    if (course.basePrice && course.basePrice > 0) {
      if (course.stripePriceId) {
        // Verify the Stripe Price ID is valid and has correct amount
        try {
          const stripePrice = await stripe.prices.retrieve(course.stripePriceId);
          
          // Check if the Stripe price is active, one-time, matches currency, and amount matches our basePrice (in cents)
          // If any check fails, fall back to dynamic pricing
          const expectedCurrency = (course.currency || 'eur').toLowerCase();
          if (
            stripePrice.active === true &&
            stripePrice.type === 'one_time' &&
            stripePrice.currency?.toLowerCase() === expectedCurrency &&
            stripePrice.unit_amount &&
            stripePrice.unit_amount > 0 &&
            stripePrice.unit_amount === course.basePrice
          ) {
            // Use existing Stripe Price ID
            lineItems.push({
              price: course.stripePriceId,
              quantity: 1
            });
            logger.debug('Using existing Stripe Price ID', {
              stripePriceId: course.stripePriceId,
              amount: stripePrice.unit_amount
            });
          } else {
            // Price ID exists but validation failed (not active, wrong type, currency mismatch, or amount mismatch), use dynamic pricing
            logger.warn('Stripe Price ID validation failed, using dynamic pricing', {
              stripePriceId: course.stripePriceId,
              stripeActive: stripePrice.active,
              stripeType: stripePrice.type,
              stripeCurrency: stripePrice.currency,
              stripeAmount: stripePrice.unit_amount,
              expectedCurrency: expectedCurrency,
              expectedAmount: course.basePrice
            });
            lineItems.push({
              price_data: {
                currency: (course.currency || 'eur').toLowerCase(),
                product_data: {
                  name: course.title || 'Course Enrollment'
                },
                unit_amount: course.basePrice
              },
              quantity: 1
            });
          }
        } catch (error) {
          // Stripe Price ID doesn't exist or is invalid, fall back to dynamic pricing
          logger.warn('Stripe Price ID not found or invalid, using dynamic pricing', {
            stripePriceId: course.stripePriceId,
            error: error.message
          });
          lineItems.push({
            price_data: {
              currency: (course.currency || 'eur').toLowerCase(),
              product_data: {
                name: course.title || 'Course Enrollment'
              },
              unit_amount: course.basePrice
            },
            quantity: 1
          });
        }
      } else {
        // Create dynamic price (no Stripe Price ID exists)
        lineItems.push({
          price_data: {
            currency: (course.currency || 'eur').toLowerCase(),
            product_data: {
              name: course.title || 'Course Enrollment'
            },
            unit_amount: course.basePrice
          },
          quantity: 1
        });
        logger.debug('Using dynamic pricing', {
          basePrice: course.basePrice,
          currency: course.currency || 'eur'
        });
      }
    }

    // Log line items for debugging
    logger.debug('Line items prepared', {
      lineItemCount: lineItems.length,
      courseBasePrice: course.basePrice,
      courseStripePriceId: course.stripePriceId,
      lineItems: lineItems.map(item => ({
        hasPrice: !!item.price,
        hasPriceData: !!item.price_data,
        unitAmount: item.price_data?.unit_amount
      }))
    });

    if (lineItems.length === 0) {
      logger.error('No items to charge - cannot create Stripe checkout', {
        courseId,
        enrollmentId,
        courseBasePrice: course.basePrice,
      });

      return {
        success: false,
        error: 'No items to charge. The course has no base price.',
        messageKey: 'NO_ITEMS_TO_CHARGE'
      };
    }

    // German VAT (production-readiness review 2026-07-11): course prices
    // are consumer-facing GROSS prices, so the selling organization's
    // defaultVatRate is applied as an INCLUSIVE tax rate. 0/null means
    // tax-exempt; the exemption note lands on the invoice footer below.
    const organization = course.Program?.Organization || null;
    const vatRate = organization?.defaultVatRate != null ? Number(organization.defaultVatRate) : null;
    if (vatRate && vatRate > 0) {
      const taxRateId = await getOrCreateTaxRate(stripe, vatRate, true, logger);
      if (taxRateId) {
        for (const item of lineItems) {
          item.tax_rates = [taxRateId];
        }
      }
    } else if (!organization?.defaultTaxExemptionNote) {
      logger.warn('Organization has no defaultVatRate and no defaultTaxExemptionNote — invoice will carry neither VAT nor an exemption note', {
        organizationId: organization?.id,
        courseId,
      });
    }

    // A named customer keeps repeat purchases and their invoices on one
    // record; without an email Stripe creates one during checkout instead.
    let stripeCustomerId = null;
    if (emailToUse && emailToUse.trim() !== '' && emailToUse.includes('@')) {
      stripeCustomerId = await getOrCreateCustomer(stripe, emailToUse.trim());
    }

    const source = buildCourseSource(course.Program?.type || null);
    // Time of supply: the program's lecture period, else the purchase day.
    const servicePeriod = course.Program?.lectureStart
      ? buildServicePeriodField(course.Program.lectureStart, course.Program.lectureEnd)
      : buildServicePeriodField(new Date());

    // Create Stripe Checkout Session
    const sessionConfig = {
      line_items: lineItems,
      mode: 'payment',
      // Card and SEPA debit; the latter settles via the
      // checkout.session.async_payment_* events.
      ...buildPaymentMethodConfig(stripeCustomerId),
      // Stripe issues a real, sequentially numbered invoice (§14 UStG);
      // the webhook stores its hosted/PDF URLs on the Invoice row.
      invoice_creation: buildInvoiceCreation(organization, {
        customFields: [servicePeriod],
        metadata: {
          courseId: String(courseId),
          enrollmentId: String(enrollmentId),
          source,
        },
      }),
      success_url: successUrl,
      cancel_url: cancelUrl,
      // An invitation is paid for by its deadline; the checkout ends with it.
      ...(access.expiresAt ? { expires_at: Math.floor(access.expiresAt.getTime() / 1000) } : {}),
      metadata: {
        courseId: String(courseId),
        courseName: course.title || '',
        enrollmentId: String(enrollmentId),
        source,
        organizationId: organization?.id != null ? String(organization.id) : '',
        organizationName: organization?.name || '',
      },
      payment_intent_data: {
        // Without this Stripe shows the PaymentIntent id in the dashboard's
        // payment list instead of what was sold.
        description: buildCoursePaymentDescription(
          course.Program?.type || null,
          course.title || null,
          organization?.name || null
        ),
        metadata: {
          courseId: String(courseId),
          courseName: course.title || '',
          enrollmentId: String(enrollmentId),
          organizationId: organization?.id != null ? String(organization.id) : '',
          organizationName: organization?.name || '',
          source,
        }
      }
    };

    // Without a customer, let Stripe prompt for the email during checkout.

    // Stripe wants expires_at at least 30 minutes after creation; the calls above take time.
    if (sessionConfig.expires_at) {
      sessionConfig.expires_at = Math.max(
        sessionConfig.expires_at,
        Math.floor((Date.now() + MIN_SESSION_MS) / 1000)
      );
    }

    const session = await stripe.checkout.sessions.create(sessionConfig);

    logger.info('Created Stripe Checkout Session', {
      sessionId: session.id,
      courseId,
      enrollmentId,
      lineItemCount: lineItems.length
    });

    return {
      success: true,
      checkoutUrl: session.url,
      sessionId: session.id
    };

  } catch (error) {
    logger.error('Error creating Stripe Checkout Session', {
      error: error.message,
      stack: error.stack
    });

    return {
      success: false,
      error: error.message || 'Internal server error',
      messageKey: 'CHECKOUT_CREATION_ERROR'
    };
  }
}
