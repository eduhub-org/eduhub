import { gql } from 'graphql-request';

import { ORG_ADMIN_ROLES, isOrgAdminOfCourse } from './orgAdminScope.js';

/**
 * Refunding one Ticket (issue #2338). An organizer cancels or declines a registration; when it is
 * a paid Ticket, EduHub pays back exactly that Ticket's amount as a partial refund of its Order's
 * payment and records it (a Refund row) on the Order's invoice. The rest of the Order stays valid.
 * Whether a cancellation is refunded is the organizer's decision (AGB § 7 is not computed); a
 * declined application is always refunded in full (AGB § 4).
 *
 * Every refund is a Refund row first and a Stripe refund second. The row's id goes into the
 * refund's metadata, so a retry - of a request that timed out, or days later - finds the refund it
 * already made instead of paying back twice. Only a refund Stripe failed or cancelled is made
 * anew, under a fresh idempotency key; a row FAILED that way is how an organizer tries again.
 *
 * Used by the cancelEnrollments and enrollmentRefunds actions, which query with the admin secret.
 */

/** Statuses a registration can be cancelled from: the person still holds or waits for a place. */
export const CANCEL_FROM = ['APPLIED', 'WAITLIST', 'INVITED', 'CONFIRMED', 'REGISTERED'];
/** Statuses a registration can be declined from: the organizers have not accepted it yet. */
export const DECLINE_FROM = ['APPLIED', 'WAITLIST', 'INVITED'];

/** Refund statuses under which the money is going back: never refund such a Ticket again. */
const REFUND_PAYING_BACK = ['PENDING', 'SUCCEEDED'];

export const GET_ENROLLMENTS_FOR_REFUND = gql`
  query GetEnrollmentsForRefund($courseId: Int!, $enrollmentIds: [Int!]!) {
    CourseEnrollment(where: { id: { _in: $enrollmentIds }, courseId: { _eq: $courseId } }) {
      id
      status
      priceAtPurchase
      Order {
        id
        status
        stripeCheckoutSessionId
        Invoices(order_by: { created_at: desc }, limit: 1) {
          id
          status
          grossTotal
          stripePaymentIntentId
        }
        Refunds {
          id
          courseEnrollmentId
          amount
          status
        }
      }
    }
  }
`;

const GET_COURSE_INSTRUCTOR = gql`
  query GetRefundCourseInstructor($courseId: Int!, $userId: uuid!) {
    Course_by_pk(id: $courseId) {
      id
      CourseInstructors(where: { userId: { _eq: $userId } }) {
        courseId
      }
    }
  }
`;

// A new row, or the earlier one of a refund that did not get through. A row that pays the Ticket
// back already is left alone, and then nothing is returned.
const UPSERT_REFUND = gql`
  mutation UpsertTicketRefund(
    $orderId: Int!
    $courseEnrollmentId: Int!
    $invoiceId: Int
    $amount: Int!
    $createdById: uuid
  ) {
    insert_Refund(
      objects: {
        orderId: $orderId
        courseEnrollmentId: $courseEnrollmentId
        invoiceId: $invoiceId
        amount: $amount
        status: REQUESTED
        createdById: $createdById
      }
      on_conflict: {
        constraint: Refund_courseEnrollmentId_orderId_key
        update_columns: [status, amount, invoiceId, createdById]
        where: { status: { _in: [REQUESTED, FAILED] } }
      }
    ) {
      returning {
        id
      }
    }
  }
`;

const RECORD_STRIPE_REFUND = gql`
  mutation RecordStripeRefund($id: Int!, $status: RefundStatus_enum!, $stripeRefundId: String) {
    update_Refund(
      where: { id: { _eq: $id }, status: { _in: [REQUESTED, FAILED] } }
      _set: { status: $status, stripeRefundId: $stripeRefundId, failureMessage: null }
    ) {
      affected_rows
    }
  }
`;

const RECORD_FAILED_REFUND = gql`
  mutation RecordFailedRefund($id: Int!, $failureMessage: String!) {
    update_Refund(where: { id: { _eq: $id }, status: { _eq: REQUESTED } }, _set: { status: FAILED, failureMessage: $failureMessage }) {
      affected_rows
    }
  }
`;

// The whole invoice is paid back: it is REFUNDED. A partly refunded one stays PAID; its Refund
// rows say how much went back.
const MARK_INVOICE_REFUNDED = gql`
  mutation MarkTicketInvoiceRefunded($id: Int!) {
    update_Invoice(where: { id: { _eq: $id }, status: { _eq: PAID } }, _set: { status: REFUNDED }) {
      affected_rows
    }
  }
`;

const ORGANIZER_ROLES = new Set(['admin', 'instructor', 'instructor_access', ...ORG_ADMIN_ROLES]);

export const refuse = (messageKey, error) => ({ success: false, messageKey, error });

/** The caller of an action, from Hasura's session variables. */
export const callerOf = (req) => ({
  role: req.body?.session_variables?.['x-hasura-role'],
  userId: req.body?.session_variables?.['x-hasura-user-id'],
});

/**
 * Null when the caller organizes the course - an admin, one of its instructors, or an org admin
 * whose grant covers its program type - otherwise the refusal to return.
 */
export async function organizerRefusal(client, { role, userId }, courseId) {
  const unauthorized = refuse('UNAUTHORIZED', 'Only organizers of this course may do this');
  if (!ORGANIZER_ROLES.has(role) || !userId) return unauthorized;
  const { Course_by_pk: course } = await client.request(GET_COURSE_INSTRUCTOR, { courseId, userId });
  if (!course) return refuse('COURSE_NOT_FOUND', 'Course not found');
  if (role === 'admin' || (course.CourseInstructors ?? []).length > 0) return null;
  if (ORG_ADMIN_ROLES.has(role) && (await isOrgAdminOfCourse(client, userId, courseId))) return null;
  return unauthorized;
}

/**
 * A Ticket's amount in cents, gross: what its buyer paid for it.
 *
 * Today that is the tier. Add-ons (#2335, built in parallel) belong to the Ticket: their prices at
 * purchase must be added here when they land.
 */
export function ticketAmount(enrollment) {
  return enrollment.priceAtPurchase ?? 0;
}

/**
 * What cancelling or declining this registration would pay back now.
 * @returns {{ enrollmentId: number, amount: number, refundable: boolean, reason: string | null }}
 */
export function refundPlanOf(enrollment) {
  const order = enrollment.Order;
  const amount = ticketAmount(enrollment);
  const plan = (refundable, reason) => ({ enrollmentId: enrollment.id, amount, refundable, reason });
  // A free Ticket, a registration without a Ticket (its refund is issued in Stripe by hand, as
  // before), or a checkout never paid.
  if (!order || order.status !== 'COMPLETED' || amount <= 0) return { ...plan(false, 'NOTHING_PAID'), amount: 0 };
  const invoice = order.Invoices?.[0];
  const paidBack = (order.Refunds ?? []).some((r) => r.courseEnrollmentId === enrollment.id && REFUND_PAYING_BACK.includes(r.status));
  if (paidBack || invoice?.status === 'REFUNDED') return plan(false, 'ALREADY_REFUNDED');
  // A direct debit not collected yet cannot be refunded; nor can an Order without its invoice,
  // which the webhook writes once the payment is in.
  if (invoice?.status !== 'PAID') return plan(false, 'NOT_COLLECTED');
  return plan(true, null);
}

const stripeGaveUp = (refund) => refund.status === 'failed' || refund.status === 'canceled';

// Keep in step with refundStatusOf in the frontend's lib/stripeTicketOrder.ts (the webhook).
const stripeStatusOf = (refund) => {
  if (refund.status === 'succeeded') return 'SUCCEEDED';
  if (refund.status === 'failed' || refund.status === 'canceled') return 'FAILED';
  return 'PENDING';
};

async function paymentIntentOf(stripe, order) {
  const recorded = order.Invoices?.[0]?.stripePaymentIntentId;
  if (recorded) return recorded;
  const session = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
  return typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
}

/**
 * Pays back the given registrations' Tickets, each as a partial refund of its Order's payment.
 * `enrollments` are rows of GET_ENROLLMENTS_FOR_REFUND whose plan is refundable.
 *
 * Never throws for one refund: a refund Stripe does not accept is recorded FAILED and counted, and
 * the others go ahead.
 *
 * @returns {Promise<{ refundedCount: number, refundTotal: number, failedRefundCount: number }>}
 */
export async function refundTickets({ client, stripe, logger, enrollments, createdById }) {
  const result = { refundedCount: 0, refundTotal: 0, failedRefundCount: 0 };
  const byOrder = new Map();
  for (const enrollment of enrollments) {
    const list = byOrder.get(enrollment.Order.id) ?? [];
    list.push(enrollment);
    byOrder.set(enrollment.Order.id, list);
  }

  for (const [orderId, tickets] of byOrder) {
    const order = tickets[0].Order;
    const invoice = order.Invoices?.[0] ?? null;
    let paymentIntent = null;
    let earlierRefunds = [];
    try {
      paymentIntent = await paymentIntentOf(stripe, order);
      if (!paymentIntent) throw new Error('The Order has no payment');
      // Refunds this payment already has: a retry adopts the one it made before.
      earlierRefunds = (await stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 })).data ?? [];
    } catch (error) {
      logger.error('Could not read the payment of a Ticket Order to refund', { orderId, error: error.message });
    }

    let heldTotal = (order.Refunds ?? []).filter((r) => REFUND_PAYING_BACK.includes(r.status)).reduce((sum, r) => sum + r.amount, 0);
    for (const enrollment of tickets) {
      const amount = ticketAmount(enrollment);
      const { insert_Refund } = await client.request(UPSERT_REFUND, {
        orderId,
        courseEnrollmentId: enrollment.id,
        invoiceId: invoice?.id ?? null,
        amount,
        createdById: createdById ?? null,
      });
      const refundId = insert_Refund?.returning?.[0]?.id;
      // Someone else's request paid it back in the meantime.
      if (!refundId) continue;

      try {
        if (!paymentIntent) throw new Error('The payment of the Order could not be read');
        const madeForRow = earlierRefunds.filter((r) => r.metadata?.refundId === String(refundId));
        // A refund Stripe gave up on is made anew; its key must change with it, or Stripe would
        // answer with the failed one for a day.
        const attempt = madeForRow.filter(stripeGaveUp).length;
        const refund =
          madeForRow.find((r) => !stripeGaveUp(r)) ??
          (await stripe.refunds.create(
            {
              payment_intent: paymentIntent,
              amount,
              metadata: { refundId: String(refundId), orderId: String(orderId), enrollmentId: String(enrollment.id) },
            },
            { idempotencyKey: `eduhub-refund-${refundId}-${attempt}` }
          ));
        const status = stripeStatusOf(refund);
        await client.request(RECORD_STRIPE_REFUND, { id: refundId, status, stripeRefundId: refund.id });
        if (status === 'FAILED') {
          result.failedRefundCount += 1;
          continue;
        }
        result.refundedCount += 1;
        result.refundTotal += amount;
        heldTotal += amount;
        logger.info('Ticket refunded', { orderId, enrollmentId: enrollment.id, amount, stripeRefundId: refund.id });
      } catch (error) {
        result.failedRefundCount += 1;
        logger.error('Could not refund a Ticket', { orderId, enrollmentId: enrollment.id, amount, error: error.message });
        await client
          .request(RECORD_FAILED_REFUND, { id: refundId, failureMessage: String(error.message).slice(0, 500) })
          .catch((recordError) => logger.error('Could not record a failed refund', { refundId, error: recordError.message }));
      }
    }

    if (invoice && heldTotal >= invoice.grossTotal) {
      await client.request(MARK_INVOICE_REFUNDED, { id: invoice.id });
    }
  }
  return result;
}
