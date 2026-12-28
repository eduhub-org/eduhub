import { gql } from 'graphql-request';

import { ORG_ADMIN_ROLES, isOrgAdminOfCourse } from './orgAdminScope.js';
import { getOrCreateTaxRate } from './stripeTax.js';
import { createRefundVariableReplacer } from './emailTemplateVariables.js';
import { queueEmail } from './queueEmail.js';

/**
 * Refunding one Ticket (issue #2338). An organizer cancels or declines a registration; when it is
 * a paid Ticket, EduHub pays back that Ticket's amount - or less, keeping a cancellation fee the
 * organizer chose (AGB § 7 is not computed) - as a partial refund of its Order's payment. The rest
 * of the Order stays valid.
 *
 * The refund is documented by a Stripe credit note (Gutschrift) on the Order's Stripe invoice:
 * Checkout writes that invoice (invoice_creation), so its credit note is the matching document. It
 * has its own number, refers to the invoice and shows the refunded amount split by VAT rate as the
 * Ticket's tier and add-ons were taxed. The Refund row keeps the credit note's number and PDF.
 * It is issued only once Stripe reports the refund SUCCEEDED (the refund_succeeded_credit_note
 * event trigger, issueRefundCreditNote), so a refund that fails leaves none behind, and EduHub
 * mails it to the buyer (CREDIT_NOTE_ISSUED). A declined application is refunded in full.
 *
 * Every refund is a Refund row first and a Stripe refund second. The row's id goes into the
 * refund's metadata, so a retry - of a request that timed out, or days later - finds the refund it
 * already made instead of paying back twice. Only a refund Stripe failed or cancelled is made
 * anew, under a fresh idempotency key; a row FAILED that way is how an organizer tries again.
 *
 * While a direct debit is still being collected Stripe cannot refund. Ending an application nobody
 * accepted then writes its row as OWED (endEnrollments, issue #2365). When the money arrives the
 * webhook (frontend lib/stripeTicketOrder.ts) sets it to REQUESTED, and the refund_owed_ticket event
 * trigger makes the refund from the row alone (makeRecordedRefund): the enrollment may belong to
 * another Order by then, or to a deleted person. If the debit bounces, the row is deleted.
 * The rest of a Ticket refunded only in part, when its buyer withdraws from the contract, is a second
 * row (isRemainder) made that way too (settleRevokedOrder).
 * Deleting a person's data records every refund that way, also when the money is in, as it runs
 * without a Stripe key (lib/erasedTickets.js, issue #2367): the row is REQUESTED right after.
 *
 * Used by the cancelEnrollments, enrollmentRefunds and withdrawApplication actions and by the
 * deletion of a person's data (lib/erasedTickets.js), which query with the admin secret.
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
      withdrawnAt
      priceAtPurchase
      vatRateAtPurchase
      TicketOption {
        name
      }
      # Add-ons of every purchase: only those of the current Order belong to the Ticket.
      TicketAddons {
        orderId
        priceAtPurchase
        vatRateAtPurchase
        TicketOption {
          name
        }
      }
      User {
        firstName
        lastName
      }
      Order {
        id
        status
        stripeCheckoutSessionId
        # The buyer, who gets the credit note.
        User {
          id
          firstName
          lastName
          email
          status
        }
        Course {
          id
          title
          registrationType
        }
        Invoices(order_by: { created_at: desc }, limit: 1) {
          id
          status
          grossTotal
          stripePaymentIntentId
          stripeInvoiceId
        }
        Refunds {
          id
          courseEnrollmentId
          amount
          status
          stripeRefundId
          stripeCreditNoteId
          ticketParts
          isRemainder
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

// A new row, or the earlier one of a refund that did not get through. A row that pays the Ticket back
// already is left alone, and then nothing is returned. So is one that somebody else is making with
// another amount: the two would have different idempotency keys and both be paid.
const UPSERT_REFUND = gql`
  mutation UpsertTicketRefund(
    $orderId: Int!
    $courseEnrollmentId: Int!
    $invoiceId: Int
    $amount: Int!
    $ticketParts: jsonb!
    $createdById: uuid
    $status: RefundStatus_enum!
    $stuckSince: timestamptz!
  ) {
    insert_Refund(
      objects: {
        orderId: $orderId
        courseEnrollmentId: $courseEnrollmentId
        invoiceId: $invoiceId
        amount: $amount
        ticketParts: $ticketParts
        status: $status
        createdById: $createdById
      }
      on_conflict: {
        constraint: Refund_courseEnrollmentId_orderId_key
        update_columns: [status, amount, ticketParts, invoiceId, createdById]
        # A row with a credit note is settled, even when its refund failed later: the organizers pay
        # that amount back another way, and the note (which Stripe cannot void on a paid invoice)
        # documents it.
        where: {
          stripeCreditNoteId: { _is_null: true }
          _or: [
            { status: { _in: [OWED, FAILED] } }
            { status: { _eq: REQUESTED }, amount: { _eq: $amount } }
            { status: { _eq: REQUESTED }, updated_at: { _lt: $stuckSince } }
          ]
        }
      }
    ) {
      returning {
        id
        refusedCount
      }
    }
  }
`;

// Ends registrations and records what is refunded on them, now (`due`) or once the direct debit is
// collected (`owed`), in one transaction. The last steps take back the record of someone who moved on
// in the meantime and so was not ended: left behind, an accepted person's row would offer to pay out.
const END_ENROLLMENTS = gql`
  mutation CancelEnrollmentsWithRefund(
    $courseId: Int!
    $enrollmentIds: [Int!]!
    $from: [CourseEnrollmentStatus_enum!]!
    $status: CourseEnrollmentStatus_enum!
    $withdrawnAt: timestamptz
    $due: [Refund_insert_input!]!
    $owed: [Refund_insert_input!]!
    $owedEnrollmentIds: [Int!]!
    $owedOrderIds: [Int!]!
    $dueEnrollmentIds: [Int!]!
    $dueOrderIds: [Int!]!
  ) {
    update_CourseEnrollment(
      where: { id: { _in: $enrollmentIds }, courseId: { _eq: $courseId }, status: { _in: $from } }
      _set: { status: $status, withdrawnAt: $withdrawnAt }
    ) {
      returning {
        id
      }
    }
    due: insert_Refund(
      objects: $due
      on_conflict: { constraint: Refund_courseEnrollmentId_orderId_key, update_columns: [] }
    ) {
      affected_rows
    }
    insert_Refund(
      objects: $owed
      on_conflict: {
        constraint: Refund_courseEnrollmentId_orderId_key
        update_columns: [amount, ticketParts, invoiceId, createdById]
        where: { status: { _eq: OWED } }
      }
    ) {
      returning {
        orderId
        courseEnrollmentId
        amount
      }
    }
    # Not from someone whom another request ended at the same moment, e.g. the applicant withdraws
    # while an organizer declines: that refund is theirs.
    delete_Refund(
      where: {
        courseEnrollmentId: { _in: $owedEnrollmentIds }
        orderId: { _in: $owedOrderIds }
        status: { _eq: OWED }
        CourseEnrollment: { status: { _nin: [REJECTED, CANCELLED] } }
      }
    ) {
      affected_rows
    }
    unfounded: delete_Refund(
      where: {
        courseEnrollmentId: { _in: $dueEnrollmentIds }
        orderId: { _in: $dueOrderIds }
        status: { _eq: REQUESTED }
        CourseEnrollment: { status: { _nin: [REJECTED, CANCELLED] } }
      }
    ) {
      affected_rows
    }
  }
`;

// The money of an owed refund arrived, or its debit bounced, while the row was written: the webhook
// has not seen the row then. Keep in step with SETTLE_OWED_REFUNDS in lib/stripeTicketOrder.ts.
const SETTLE_OWED_REFUNDS = gql`
  mutation SettleOwedRefunds($orderIds: [Int!]!) {
    update_Refund(
      where: {
        orderId: { _in: $orderIds }
        status: { _eq: OWED }
        Order: { status: { _eq: COMPLETED }, Invoices: { status: { _eq: PAID } } }
      }
      _set: { status: REQUESTED }
    ) {
      affected_rows
    }
    delete_Refund(where: { orderId: { _in: $orderIds }, status: { _eq: OWED }, Order: { status: { _eq: FAILED } } }) {
      affected_rows
    }
  }
`;

const GET_RECORDED_REFUND = gql`
  query GetRecordedRefund($refundId: Int!) {
    Refund_by_pk(id: $refundId) {
      id
      status
      amount
      refusedCount
      courseEnrollmentId
      Order {
        id
        stripeCheckoutSessionId
        Invoices(order_by: { created_at: desc }, limit: 1) {
          id
          status
          grossTotal
          stripePaymentIntentId
        }
        Refunds {
          id
          amount
          status
        }
      }
    }
  }
`;

// The failed refunds of a registration, whichever Order they were paid with, to be made now. One
// that stayed REQUESTED counts too: whoever was making it stopped halfway. In one write, so of two
// organizers trying at the same moment only one gets the row. One with a credit note is settled (see
// UPSERT_REFUND).
const CLAIM_FAILED_REFUNDS = gql`
  mutation ClaimFailedRefunds($courseId: Int!, $enrollmentId: Int!, $stuckSince: timestamptz!) {
    update_Refund(
      where: {
        courseEnrollmentId: { _eq: $enrollmentId }
        CourseEnrollment: { courseId: { _eq: $courseId } }
        stripeCreditNoteId: { _is_null: true }
        _or: [{ status: { _eq: FAILED } }, { status: { _eq: REQUESTED }, updated_at: { _lt: $stuckSince } }]
      }
      _set: { status: REQUESTED }
    ) {
      returning {
        id
      }
    }
  }
`;

// Only from REQUESTED: refund.updated may have moved the row on already (even to FAILED), and
// the answer to the create call must not write over that.
const RECORD_STRIPE_REFUND = gql`
  mutation RecordStripeRefund(
    $id: Int!
    $status: RefundStatus_enum!
    $stripeRefundId: String
    $amount: Int!
    $failureMessage: String = null
  ) {
    update_Refund(
      where: { id: { _eq: $id }, status: { _eq: REQUESTED } }
      _set: { status: $status, stripeRefundId: $stripeRefundId, failureMessage: $failureMessage, amount: $amount }
    ) {
      affected_rows
    }
  }
`;

const RECORD_CREDIT_NOTE = gql`
  mutation RecordRefundCreditNote($id: Int!, $stripeCreditNoteId: String!, $creditNoteNumber: String, $creditNotePdfUrl: String) {
    update_Refund(
      where: { id: { _eq: $id }, status: { _eq: SUCCEEDED }, stripeCreditNoteId: { _is_null: true } }
      _set: { stripeCreditNoteId: $stripeCreditNoteId, creditNoteNumber: $creditNoteNumber, creditNotePdfUrl: $creditNotePdfUrl }
    ) {
      affected_rows
    }
  }
`;

const RECORD_FAILED_REFUND = gql`
  mutation RecordFailedRefund($id: Int!, $failureMessage: String!, $refused: Int! = 0) {
    update_Refund(
      where: { id: { _eq: $id }, status: { _eq: REQUESTED } }
      _set: { status: FAILED, failureMessage: $failureMessage }
      _inc: { refusedCount: $refused }
    ) {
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
 * What a Ticket was bought as, gross cents and VAT percent at purchase: its tier and the add-ons
 * bought with it in its current Order (#2335; earlier Orders' add-ons are history).
 * @returns {Array<{ name: string, price: number, vatRate: number }>}
 */
export function ticketParts(enrollment) {
  const part = (row) => ({ name: row.TicketOption?.name ?? '', price: row.priceAtPurchase ?? 0, vatRate: Number(row.vatRateAtPurchase ?? 0) });
  const orderId = enrollment.Order?.id;
  const addons = (enrollment.TicketAddons ?? []).filter((addon) => orderId != null && addon.orderId === orderId);
  return [part(enrollment), ...addons.map(part)].filter((p) => p.price > 0);
}

/** A Ticket's amount in cents, gross: what its buyer paid for it (tier and add-ons). */
export function ticketAmount(enrollment) {
  return ticketParts(enrollment).reduce((sum, p) => sum + p.price, 0);
}

/**
 * Splits a refund of a Ticket over its VAT rates in proportion to what each rate was paid for, in
 * whole cents (largest remainder), so a partial refund credits each rate its share.
 * @returns {Array<{ vatRate: number, amount: number }>} rates with a share above 0
 */
export function refundByVatRate(parts, amount) {
  const byRate = new Map();
  for (const p of parts) byRate.set(p.vatRate, (byRate.get(p.vatRate) ?? 0) + p.price);
  const paid = [...byRate.values()].reduce((sum, v) => sum + v, 0);
  if (paid <= 0 || amount <= 0) return [];
  const shares = [...byRate.entries()].map(([vatRate, price]) => {
    const exact = (amount * price) / paid;
    return { vatRate, amount: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = amount - shares.reduce((sum, s) => sum + s.amount, 0);
  for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    share.amount += 1;
    left -= 1;
  }
  return shares.filter((s) => s.amount > 0).map(({ vatRate, amount: share }) => ({ vatRate, amount: share }));
}

/**
 * Whether the Order pays for an application. By any approval type, as the computed field does it:
 * the course may have been switched to applications without payment since.
 */
const isApplicationOrder = (order) => (order?.Course?.registrationType ?? '').startsWith('APPROVAL');

/** The same as a Hasura condition on Order; add a new approval type here. */
export const APPLICATION_ORDER = { Course: { registrationType: { _in: ['APPROVAL_WITH_INPUT', 'APPROVAL_WITH_INPUT_AND_PAYMENT'] } } };

/**
 * Whether this is the unfinished checkout of an application with payment (as the computed field
 * isUnpaidApplication): no application yet, and it can still be paid. Declining it would leave a
 * payment that arrives later without a refund.
 */
export const isUnpaidApplication = ({ status, Order: order }) =>
  status === 'APPLIED' && isApplicationOrder(order) && order.status !== 'COMPLETED';

/** Whether this is a submitted application with payment (or its free tier) that nobody has decided on. */
export const isUndecidedApplication = ({ status, Order: order }) =>
  DECLINE_FROM.includes(status) && isApplicationOrder(order) && order.status === 'COMPLETED';

/** The same as a Hasura condition on CourseEnrollment. */
export const UNDECIDED_APPLICATION = {
  status: { _in: DECLINE_FROM },
  Order: { status: { _eq: 'COMPLETED' }, ...APPLICATION_ORDER },
};

/** Undecided or declined: until the organizers accept someone there is no contract to keep a fee from. */
const REFUNDED_IN_FULL = [...DECLINE_FROM, 'REJECTED'];

/** Statuses of a refund that is still to be made: its amount is owed. */
const REFUND_NOT_MADE = ['OWED', 'REQUESTED', 'FAILED'];

/**
 * What cancelling or declining this registration would pay back now. `fullRefundOnly`: money was
 * paid and the person was not accepted, so it goes back in full, whatever the organizer chooses
 * (AGB § 4, ADR 0015); with the reason NOT_COLLECTED it goes back once the direct debit is collected.
 * @returns {{ enrollmentId: number, amount: number, refundable: boolean, reason: string | null, fullRefundOnly: boolean }}
 */
export function refundPlanOf(enrollment) {
  const order = enrollment.Order;
  const amount = ticketAmount(enrollment);
  const own = (order?.Refunds ?? []).filter((r) => r.courseEnrollmentId === enrollment.id);
  const isOwed = own.some((r) => r.status === 'OWED');
  // Cancelled with its full refund, which was not made, or withdrawn by the applicant (even if the
  // refund never got as far as its row): that amount is still owed.
  const owesFullRefund =
    isOwed || (isApplicationOrder(order) && own.some((r) => REFUND_NOT_MADE.includes(r.status) && r.amount >= amount));
  const fullRefundOnly =
    REFUNDED_IN_FULL.includes(enrollment.status) || (enrollment.status === 'CANCELLED' && (owesFullRefund || Boolean(enrollment.withdrawnAt)));
  const plan = (refundable, reason) => ({ enrollmentId: enrollment.id, amount, refundable, reason, fullRefundOnly });
  // A free Ticket, a registration without a Ticket (its refund is issued in Stripe by hand, as
  // before), or a checkout never paid.
  if (!order || order.status !== 'COMPLETED' || amount <= 0) return { ...plan(false, 'NOTHING_PAID'), amount: 0, fullRefundOnly: false };
  const invoice = order.Invoices?.[0];
  // Paying back, or settled: a credit note stays even when its refund failed later (see UPSERT_REFUND).
  // A remainder is only written once the rest is paid back: with one, every amount has its own row.
  const paidBack = own.some((r) => REFUND_PAYING_BACK.includes(r.status) || r.stripeCreditNoteId || r.isRemainder);
  if (paidBack || invoice?.status === 'REFUNDED') return plan(false, 'ALREADY_REFUNDED');
  // A direct debit not collected yet cannot be refunded; nor can an Order without its invoice,
  // which the webhook writes once the payment is in.
  if (invoice?.status !== 'PAID') return plan(false, isOwed ? 'REFUND_OWED' : 'NOT_COLLECTED');
  return plan(true, null);
}

/** An application nobody accepted whose direct debit is not collected yet: it ends now, and its refund is owed. */
export const isOwedLater = (plan) => plan.reason === 'NOT_COLLECTED' && plan.fullRefundOnly;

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

/** The Refund row of a Ticket: tied to its Order, with what was bought there. */
const refundRow = ({ enrollment, amount, createdById, status }) => ({
  orderId: enrollment.Order.id,
  courseEnrollmentId: enrollment.id,
  invoiceId: enrollment.Order.Invoices?.[0]?.id ?? null,
  amount,
  ticketParts: ticketParts(enrollment),
  createdById: createdById ?? null,
  status,
});

/**
 * Passes on the owed refunds of these Orders: one whose money is in becomes REQUESTED, and the
 * refund_owed_ticket event trigger makes it; one whose debit bounced is deleted. The rest waits.
 */
export const settleOwedRefunds = (client, orderIds) => client.request(SETTLE_OWED_REFUNDS, { orderIds });

/**
 * How long a refund may stay REQUESTED before it counts as failed: longer than an owed refund is
 * delivered again while Stripe can't be reached (refund_owed_ticket). Keep in step with the SQL
 * function refund_has_failed.
 */
const STUCK_AFTER_MS = 2 * 60 * 60 * 1000;
const stuckSince = () => new Date(Date.now() - STUCK_AFTER_MS).toISOString();

/** Writes a Ticket's Refund row, to be made now, and returns it, or null when it is being paid back already. */
async function recordRefund({ client, enrollment, amount, createdById }) {
  const { insert_Refund } = await client.request(UPSERT_REFUND, {
    ...refundRow({ enrollment, amount, createdById, status: 'REQUESTED' }),
    stuckSince: stuckSince(),
  });
  return insert_Refund?.returning?.[0] ?? null;
}

/**
 * Ends registrations and, in the same write, records what is refunded on them: neither happens
 * without the other.
 *
 * `due` are the refunds the caller makes next with refundTickets, as `{ enrollment, amount }`. When it
 * dies before that, the recorded refund stays REQUESTED and the organizers find it as failed, to be
 * tried again (issue #2368).
 *
 * `owing` are applications refunded in full by the refund_owed_ticket trigger: once their direct debit
 * is collected (#2365), or right away when the money is in. Rows of GET_ENROLLMENTS_FOR_REFUND, read
 * before, whose plan is `fullRefundOnly` and not paid back yet. One that already has `status` gets its missing record; one that moved on
 * meanwhile (someone accepted it) is neither ended nor owed anything. `userId` is who ends them: the
 * status mail sees it. `withdrawn`: the applicant does, which the organizers
 * are shown. Throws when nothing was written.
 *
 * @returns {Promise<{ changedIds: number[], owedRefundCount: number, owedRefundTotal: number }>}
 */
export async function endEnrollments({ client, logger, courseId, enrollmentIds, from, status, due = [], owing = [], userId = null, withdrawn = false }) {
  if (enrollmentIds.length === 0 && owing.length === 0) return { changedIds: [], owedRefundCount: 0, owedRefundTotal: 0 };
  // A Ticket with a Refund row for this Order has its record already; refundTickets updates it.
  const unrecorded = due.filter(
    ({ enrollment }) => !(enrollment.Order.Refunds ?? []).some((r) => r.courseEnrollmentId === enrollment.id)
  );
  const { update_CourseEnrollment, insert_Refund } = await client.request(
    END_ENROLLMENTS,
    {
      courseId,
      enrollmentIds,
      from,
      status,
      withdrawnAt: withdrawn ? new Date().toISOString() : null,
      due: unrecorded.map(({ enrollment, amount }) => refundRow({ enrollment, amount, createdById: userId, status: 'REQUESTED' })),
      dueEnrollmentIds: unrecorded.map(({ enrollment }) => enrollment.id),
      dueOrderIds: unrecorded.map(({ enrollment }) => enrollment.Order.id),
      owed: owing.map((enrollment) => refundRow({ enrollment, amount: ticketAmount(enrollment), createdById: userId, status: 'OWED' })),
      owedEnrollmentIds: owing.map((enrollment) => enrollment.id),
      owedOrderIds: owing.map((enrollment) => enrollment.Order.id),
    },
    // With the admin secret; the marker passes course_enrollment_guard_paid_application.
    { ...(userId ? { 'x-hasura-user-id': userId } : {}), 'x-hasura-refunds-ticket': 'true' }
  );
  const changedIds = (update_CourseEnrollment?.returning ?? []).map((row) => row.id);
  const ended = new Set([...changedIds, ...owing.filter((row) => row.status === status).map((row) => row.id)]);
  const recorded = (insert_Refund?.returning ?? []).filter((row) => ended.has(row.courseEnrollmentId));
  if (recorded.length > 0) {
    const orderIds = [...new Set(recorded.map((row) => row.orderId))];
    logger.info('Ticket refunds owed, made once the money is in', { orderIds, status });
    await settleOwedRefunds(client, orderIds)
      .catch((error) => logger.error('Could not check whether owed refunds are due', { orderIds, error: error.message }));
  }
  return { changedIds, owedRefundCount: recorded.length, owedRefundTotal: recorded.reduce((sum, row) => sum + row.amount, 0) };
}

/** The payment of an Order and the refunds it already has; no paymentIntent when Stripe can't tell. */
async function readPayment({ stripe, logger, order }) {
  try {
    const paymentIntent = await paymentIntentOf(stripe, order);
    if (!paymentIntent) throw new Error('The Order has no payment');
    // A retry adopts the refund it made before.
    return { paymentIntent, earlierRefunds: (await stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 })).data ?? [] };
  } catch (error) {
    logger.error('Could not read the payment of a Ticket Order to refund', { orderId: order.id, error: error.message });
    return { paymentIntent: null, earlierRefunds: [] };
  }
}

/** Whether Stripe answered and said no, so asking again changes nothing. */
const isRefusal = (error) => error.type === 'StripeInvalidRequestError' || error.type === 'StripeCardError';

/**
 * Makes the Stripe refund of a REQUESTED Refund row and records the outcome. Never throws.
 * With `willRetry` only a refusal is recorded FAILED: after any other error the row stays REQUESTED
 * for the caller's next try, which finds a refund that was made after all.
 * @returns {Promise<{ refunded: number, recorded: boolean }>} cents on their way back, 0 when it
 *   failed; `recorded` is false when the row does not tell the outcome
 */
async function payBack({ client, stripe, logger, payment, refundId, orderId, enrollmentId, amount, refusedCount = 0, willRetry = false }) {
  try {
    if (!payment.paymentIntent) throw new Error('The payment of the Order could not be read');
    const madeForRow = payment.earlierRefunds.filter((r) => r.metadata?.refundId === String(refundId));
    // For a day Stripe answers a key it knows with its first answer, also when that was a refusal. So
    // the key changes with every attempt that is known to have paid nothing: a refund Stripe gave up
    // on, or refused to make (and with the amount, which the organizer may have changed). After an
    // unclear end, e.g. a timeout, it stays: that attempt may have paid.
    const attempt = madeForRow.filter(stripeGaveUp).length + refusedCount;
    const refund =
      madeForRow.find((r) => !stripeGaveUp(r)) ??
      (await stripe.refunds.create(
        {
          payment_intent: payment.paymentIntent,
          amount,
          metadata: {
            refundId: String(refundId),
            orderId: String(orderId),
            ...(enrollmentId == null ? {} : { enrollmentId: String(enrollmentId) }),
          },
        },
        { idempotencyKey: `eduhub-refund-${refundId}-${attempt}-${amount}` }
      ));
    const status = stripeStatusOf(refund);
    // A refund adopted from an earlier attempt went back with its own amount, which may differ
    // from the one asked for now: the row and the credit note follow the money.
    const refunded = refund.amount ?? amount;
    await client.request(RECORD_STRIPE_REFUND, {
      id: refundId,
      status,
      stripeRefundId: refund.id,
      amount: refunded,
      ...(status === 'FAILED' ? { failureMessage: refund.failure_reason ?? 'failed' } : {}),
    });
    if (status === 'FAILED') return { refunded: 0, recorded: true };
    // Its credit note follows once the row is SUCCEEDED: the refund_succeeded_credit_note
    // trigger fires for this very write when Stripe answered succeeded at once.
    logger.info('Ticket refunded', { orderId, enrollmentId, amount: refunded, stripeRefundId: refund.id });
    return { refunded, recorded: true };
  } catch (error) {
    logger.error('Could not refund a Ticket', { orderId, enrollmentId, amount, error: error.message });
    if (willRetry && !isRefusal(error)) return { refunded: 0, recorded: false };
    try {
      await client.request(RECORD_FAILED_REFUND, {
        id: refundId,
        failureMessage: String(error.message).slice(0, 500),
        ...(isRefusal(error) ? { refused: 1 } : {}),
      });
      return { refunded: 0, recorded: true };
    } catch (recordError) {
      logger.error('Could not record a failed refund', { refundId, error: recordError.message });
      return { refunded: 0, recorded: false };
    }
  }
}

/** Marks the Order's invoice REFUNDED once `newlyRefunded` cents complete its total. */
async function markInvoiceWhenRefunded({ client, logger, order, newlyRefunded }) {
  const invoice = order.Invoices?.[0];
  const before = (order.Refunds ?? []).filter((r) => REFUND_PAYING_BACK.includes(r.status)).reduce((sum, r) => sum + r.amount, 0);
  if (!invoice || before + newlyRefunded < invoice.grossTotal) return;
  await client
    .request(MARK_INVOICE_REFUNDED, { id: invoice.id })
    .catch((error) => logger.error('Could not mark a refunded invoice', { orderId: order.id, invoiceId: invoice.id, error: error.message }));
}

/**
 * Pays back the given registrations' Tickets, each as a partial refund of its Order's payment,
 * and documents each with a credit note. `enrollments` are rows of GET_ENROLLMENTS_FOR_REFUND whose
 * plan is refundable; `amounts` the cents to refund per enrollment id (above 0, at most its
 * ticketAmount), the full amount for one not in it.
 *
 * Never throws for one refund: a refund Stripe does not accept is recorded FAILED and counted, one
 * that cannot be recorded is not made and counted too, and the others go ahead.
 *
 * @returns {Promise<{ refundedCount: number, refundTotal: number, failedRefundCount: number }>}
 */
export async function refundTickets({ client, stripe, logger, enrollments, createdById, amounts = new Map() }) {
  const result = { refundedCount: 0, refundTotal: 0, failedRefundCount: 0 };
  const byOrder = new Map();
  for (const enrollment of enrollments) {
    const list = byOrder.get(enrollment.Order.id) ?? [];
    list.push(enrollment);
    byOrder.set(enrollment.Order.id, list);
  }

  for (const [orderId, tickets] of byOrder) {
    const order = tickets[0].Order;
    let newlyRefunded = 0;
    for (const enrollment of tickets) {
      const amount = amounts.get(enrollment.id) ?? ticketAmount(enrollment);
      let row;
      try {
        row = await recordRefund({ client, enrollment, amount, createdById });
      } catch (error) {
        result.failedRefundCount += 1;
        logger.error('Could not record a Ticket refund, so it was not made', {
          orderId,
          enrollmentId: enrollment.id,
          amount,
          error: error.message,
        });
        continue;
      }
      // Someone else's request paid it back in the meantime.
      if (!row) continue;

      // Only now that the row is ours: a list from before may miss a refund just made for it.
      const payment = await readPayment({ stripe, logger, order });
      const { refunded } = await payBack({
        client,
        stripe,
        logger,
        payment,
        refundId: row.id,
        refusedCount: row.refusedCount,
        orderId,
        enrollmentId: enrollment.id,
        amount,
      });
      if (refunded === 0) {
        result.failedRefundCount += 1;
        continue;
      }
      result.refundedCount += 1;
      result.refundTotal += refunded;
      newlyRefunded += refunded;
    }
    await markInvoiceWhenRefunded({ client, logger, order, newlyRefunded });
  }
  return result;
}

/**
 * Makes the refund of a Refund row that is REQUESTED, with the amount and the Order recorded there,
 * whatever has become of the enrollment since. Throws only when the row cannot be read. `willRetry`:
 * the caller tries again when the outcome is not `recorded`, so an outage does not end the refund.
 * @returns {Promise<{ outcome: 'NOT_DUE' | 'REFUNDED' | 'FAILED', recorded: boolean, refunded: number }>}
 *   `refunded` are the cents on their way back
 */
export async function makeRecordedRefund({ client, stripe, logger, refundId, willRetry = false }) {
  const { Refund_by_pk: refund } = await client.request(GET_RECORDED_REFUND, { refundId });
  if (refund?.status !== 'REQUESTED') return { outcome: 'NOT_DUE', recorded: true, refunded: 0 };
  const order = refund.Order;
  const payment = await readPayment({ stripe, logger, order });
  const { refunded, recorded } = await payBack({
    client,
    stripe,
    logger,
    payment,
    refundId,
    orderId: order.id,
    enrollmentId: refund.courseEnrollmentId,
    amount: refund.amount,
    refusedCount: refund.refusedCount,
    willRetry,
  });
  if (refunded === 0) return { outcome: 'FAILED', recorded, refunded };
  await markInvoiceWhenRefunded({ client, logger, order, newlyRefunded: refunded });
  return { outcome: 'REFUNDED', recorded, refunded };
}

/**
 * An organizer tries the failed refunds of a registration again (issue #2368): each with the amount
 * and the Order on its own row, so also after the person applied again under a new Order.
 *
 * @returns {Promise<{ refundedCount: number, refundTotal: number, failedRefundCount: number } | null>}
 *   null when there was nothing to try again
 */
export async function retryFailedRefunds({ client, stripe, logger, courseId, enrollmentId }) {
  const { update_Refund } = await client.request(CLAIM_FAILED_REFUNDS, { courseId, enrollmentId, stuckSince: stuckSince() });
  const claimed = update_Refund?.returning ?? [];
  if (claimed.length === 0) return null;

  const result = { refundedCount: 0, refundTotal: 0, failedRefundCount: 0 };
  for (const { id: refundId } of claimed) {
    try {
      const { outcome, refunded } = await makeRecordedRefund({ client, stripe, logger, refundId });
      if (outcome === 'FAILED') result.failedRefundCount += 1;
      if (outcome !== 'REFUNDED') continue;
      result.refundedCount += 1;
      result.refundTotal += refunded;
    } catch (error) {
      result.failedRefundCount += 1;
      logger.error('Could not try a refund again', { refundId, error: error.message });
      // Nothing was asked of Stripe. If this fails too, the row counts as stuck later on.
      await client
        .request(RECORD_FAILED_REFUND, { id: refundId, failureMessage: String(error.message).slice(0, 500) })
        .catch((recordError) => logger.error('Could not record a failed refund', { refundId, error: recordError.message }));
    }
  }
  return result;
}

/** A person as mails and credit notes name them; not by the placeholder an erased person is stored with. */
export const personName = (user) =>
  user?.firstName === 'ANON_USER' ? '[gelöscht / deleted]' : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

/** Whether a refund succeeded but has no credit note yet. */
export const awaitsCreditNote = (refund) => refund.status === 'SUCCEEDED' && !!refund.stripeRefundId && !refund.stripeCreditNoteId;

/** The refund of this registration that awaits its credit note, if any. */
export const refundAwaitingCreditNote = (enrollment) =>
  (enrollment.Order?.Refunds ?? []).find((r) => r.courseEnrollmentId === enrollment.id && awaitsCreditNote(r)) ?? null;

/** Gross cents as German money, e.g. 4900 EUR -> "49,00 €". */
export const formatRefundAmount = (cents, currency = 'EUR') =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: currency || 'EUR' }).format(cents / 100);

/**
 * Issues the credit note that documents a Ticket refund, once per Refund row: a credit note made
 * before (a retry after a timeout) is found by its metadata. Without the Order's Stripe invoice
 * there is nothing to credit yet; the next cancelEnrollments call for the Ticket issues it.
 * `enrollment.Order` is the Order the refund belongs to, `refund.ticketParts` what was bought there.
 * Never throws: the money already went back, and a missing document is logged to be added.
 */
export async function issueCreditNote({ client, stripe, logger, enrollment, refund, taxRates = new Map() }) {
  const { id: refundId, amount, stripeRefundId } = refund;
  const order = enrollment.Order;
  const stripeInvoiceId = order.Invoices?.[0]?.stripeInvoiceId;
  try {
    if (!stripeInvoiceId) throw new Error('The Order has no Stripe invoice yet');
    const earlier = await stripe.creditNotes.list({ invoice: stripeInvoiceId, limit: 100 });
    // The one made for this very Stripe refund: a row retried after a failed refund gets a new one.
    let creditNote = (earlier.data ?? []).find(
      (note) => note.metadata?.stripeRefundId === stripeRefundId && note.status !== 'void'
    );
    if (!creditNote) {
      const holder = personName(enrollment.User);
      const description = `Ticket ${holder ? `${holder}, ` : ''}${order.Course?.title ?? ''}`.trim();
      const lines = [];
      for (const share of refundByVatRate(refund.ticketParts ?? ticketParts(enrollment), amount)) {
        if (share.vatRate > 0 && !taxRates.has(share.vatRate)) {
          taxRates.set(share.vatRate, await getOrCreateTaxRate(stripe, share.vatRate, true, logger));
        }
        const taxRate = share.vatRate > 0 ? taxRates.get(share.vatRate) : null;
        lines.push({
          type: 'custom_line_item',
          description,
          quantity: 1,
          unit_amount: share.amount,
          ...(taxRate ? { tax_rates: [taxRate] } : {}),
        });
      }
      creditNote = await stripe.creditNotes.create(
        {
          invoice: stripeInvoiceId,
          lines,
          refunds: [{ refund: stripeRefundId, amount_refunded: amount }],
          reason: 'order_change',
          memo: `Erstattung / Refund: ${description}`,
          metadata: { refundId: String(refundId), stripeRefundId, orderId: String(order.id), enrollmentId: String(enrollment.id) },
        },
        { idempotencyKey: `eduhub-credit-note-${refundId}-${stripeRefundId}` }
      );
    }
    const { update_Refund } = await client.request(RECORD_CREDIT_NOTE, {
      id: refundId,
      stripeCreditNoteId: creditNote.id,
      creditNoteNumber: creditNote.number ?? null,
      creditNotePdfUrl: creditNote.pdf ?? null,
    });
    // Whoever recorded it mails it: once, however many callers raced to issue it.
    if (update_Refund?.affected_rows === 1) await mailCreditNote({ client, logger, enrollment, amount, creditNote });
    return true;
  } catch (error) {
    logger.error('Could not issue the credit note of a Ticket refund; it is issued on the next cancellation call', {
      orderId: order.id,
      refundId,
      error: error.message,
    });
    return false;
  }
}

/** CREDIT_NOTE_ISSUED to the buyer, with the credit note's number and PDF link. Never throws. */
async function mailCreditNote({ client, logger, enrollment, amount, creditNote }) {
  const buyer = enrollment.Order?.User;
  if (!buyer?.email || buyer.status === 'DELETED') return;
  try {
    const result = await queueEmail({
      templateType: 'CREDIT_NOTE_ISSUED',
      variableReplacer: createRefundVariableReplacer(buyer, enrollment.Order.Course, {
        participantName: personName(enrollment.User),
        amount: formatRefundAmount(amount),
        creditNoteNumber: creditNote.number ?? '',
        creditNotePdfUrl: creditNote.pdf ?? '',
      }),
      recipientEmail: buyer.email,
      recipientUser: buyer,
      courseId: enrollment.Order.Course?.id ?? null,
      client,
      logger,
    });
    if (!result.success) logger.error('Could not queue the credit note mail', { creditNoteId: creditNote.id, error: result.error });
  } catch (error) {
    logger.error(`Could not mail the credit note: ${error.message}`, { creditNoteId: creditNote.id });
  }
}

/**
 * Refunds of these registrations that succeeded but have no credit note yet (the invoice was not
 * linked, or the trigger's call failed): issued now.
 */
export async function issueMissingCreditNotes({ client, stripe, logger, enrollments }) {
  const taxRates = new Map();
  for (const enrollment of enrollments) {
    const refund = refundAwaitingCreditNote(enrollment);
    if (refund) await issueCreditNote({ client, stripe, logger, enrollment, refund, taxRates });
  }
}
