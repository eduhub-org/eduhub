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
        # A row with a credit note is settled, even when its refund failed later: the organizers pay
        # that amount back another way, and the note (which Stripe cannot void on a paid invoice)
        # documents it.
        where: { status: { _in: [REQUESTED, FAILED] }, stripeCreditNoteId: { _is_null: true } }
      }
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
  mutation RecordStripeRefund($id: Int!, $status: RefundStatus_enum!, $stripeRefundId: String, $amount: Int!) {
    update_Refund(
      where: { id: { _eq: $id }, status: { _eq: REQUESTED } }
      _set: { status: $status, stripeRefundId: $stripeRefundId, failureMessage: null, amount: $amount }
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

/**
 * Whether this is the unfinished checkout of an application with payment (as the computed field
 * isUnpaidApplication): no application yet, and it can still be paid. Declining it would leave a
 * payment that arrives later without a refund.
 */
export const isUnpaidApplication = ({ status, Order: order }) =>
  status === 'APPLIED' && isApplicationOrder(order) && order.status !== 'COMPLETED';

/** Undecided or declined: until the organizers accept someone there is no contract to keep a fee from. */
const REFUNDED_IN_FULL = [...DECLINE_FROM, 'REJECTED'];

/**
 * What cancelling or declining this registration would pay back now. `fullRefundOnly`: money was
 * paid and the person was not accepted, so it goes back in full, whatever the organizer chooses
 * (AGB § 4, ADR 0015).
 * @returns {{ enrollmentId: number, amount: number, refundable: boolean, reason: string | null, fullRefundOnly: boolean }}
 */
export function refundPlanOf(enrollment) {
  const order = enrollment.Order;
  const amount = ticketAmount(enrollment);
  // Cancelled with its full refund, which then failed: that amount is still owed.
  const owesFullRefund =
    isApplicationOrder(order) &&
    (order.Refunds ?? []).some((r) => r.courseEnrollmentId === enrollment.id && r.status === 'FAILED' && r.amount >= amount);
  const fullRefundOnly =
    REFUNDED_IN_FULL.includes(enrollment.status) || (enrollment.status === 'CANCELLED' && owesFullRefund);
  const plan = (refundable, reason) => ({ enrollmentId: enrollment.id, amount, refundable, reason, fullRefundOnly });
  // A free Ticket, a registration without a Ticket (its refund is issued in Stripe by hand, as
  // before), or a checkout never paid.
  if (!order || order.status !== 'COMPLETED' || amount <= 0) return { ...plan(false, 'NOTHING_PAID'), amount: 0, fullRefundOnly: false };
  const invoice = order.Invoices?.[0];
  // Paying back, or settled: a credit note stays even when its refund failed later (see UPSERT_REFUND).
  const paidBack = (order.Refunds ?? []).some(
    (r) => r.courseEnrollmentId === enrollment.id && (REFUND_PAYING_BACK.includes(r.status) || r.stripeCreditNoteId)
  );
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
      const amount = amounts.get(enrollment.id) ?? ticketAmount(enrollment);
      let refundId;
      try {
        const { insert_Refund } = await client.request(UPSERT_REFUND, {
          orderId,
          courseEnrollmentId: enrollment.id,
          invoiceId: invoice?.id ?? null,
          amount,
          createdById: createdById ?? null,
        });
        refundId = insert_Refund?.returning?.[0]?.id;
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
      if (!refundId) continue;

      try {
        if (!paymentIntent) throw new Error('The payment of the Order could not be read');
        const madeForRow = earlierRefunds.filter((r) => r.metadata?.refundId === String(refundId));
        // A refund Stripe gave up on is made anew; its key must change with it (and with the
        // amount, which the organizer may have changed), or Stripe would answer with the old one.
        const attempt = madeForRow.filter(stripeGaveUp).length;
        const refund =
          madeForRow.find((r) => !stripeGaveUp(r)) ??
          (await stripe.refunds.create(
            {
              payment_intent: paymentIntent,
              amount,
              metadata: { refundId: String(refundId), orderId: String(orderId), enrollmentId: String(enrollment.id) },
            },
            { idempotencyKey: `eduhub-refund-${refundId}-${attempt}-${amount}` }
          ));
        const status = stripeStatusOf(refund);
        // A refund adopted from an earlier attempt went back with its own amount, which may differ
        // from the one asked for now: the row and the credit note follow the money.
        const refunded = refund.amount ?? amount;
        await client.request(RECORD_STRIPE_REFUND, { id: refundId, status, stripeRefundId: refund.id, amount: refunded });
        if (status === 'FAILED') {
          result.failedRefundCount += 1;
          continue;
        }
        result.refundedCount += 1;
        result.refundTotal += refunded;
        heldTotal += refunded;
        // Its credit note follows once the row is SUCCEEDED: the refund_succeeded_credit_note
        // trigger fires for this very write when Stripe answered succeeded at once.
        logger.info('Ticket refunded', { orderId, enrollmentId: enrollment.id, amount: refunded, stripeRefundId: refund.id });
      } catch (error) {
        result.failedRefundCount += 1;
        logger.error('Could not refund a Ticket', { orderId, enrollmentId: enrollment.id, amount, error: error.message });
        await client
          .request(RECORD_FAILED_REFUND, { id: refundId, failureMessage: String(error.message).slice(0, 500) })
          .catch((recordError) => logger.error('Could not record a failed refund', { refundId, error: recordError.message }));
      }
    }

    if (invoice && heldTotal >= invoice.grossTotal) {
      await client
        .request(MARK_INVOICE_REFUNDED, { id: invoice.id })
        .catch((error) => logger.error('Could not mark a refunded invoice', { orderId, invoiceId: invoice.id, error: error.message }));
    }
  }
  return result;
}

/** A person as mails and credit notes name them; not by the placeholder an erased person is stored with. */
export const personName = (user) =>
  user?.firstName === 'ANON_USER' ? '[gelöscht / deleted]' : [user?.firstName, user?.lastName].filter(Boolean).join(' ');

/** The refund of this registration that succeeded but has no credit note yet, if any. */
export const refundAwaitingCreditNote = (enrollment) =>
  (enrollment.Order?.Refunds ?? []).find(
    (r) => r.courseEnrollmentId === enrollment.id && r.status === 'SUCCEEDED' && r.stripeRefundId && !r.stripeCreditNoteId
  ) ?? null;

/** Gross cents as German money, e.g. 4900 EUR -> "49,00 €". */
export const formatRefundAmount = (cents, currency = 'EUR') =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: currency || 'EUR' }).format(cents / 100);

/**
 * Issues the credit note that documents a Ticket refund, once per Refund row: a credit note made
 * before (a retry after a timeout) is found by its metadata. Without the Order's Stripe invoice
 * there is nothing to credit yet; the next cancelEnrollments call for the Ticket issues it.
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
      for (const share of refundByVatRate(ticketParts(enrollment), amount)) {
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
