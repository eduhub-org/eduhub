import { GraphQLClient, gql } from 'graphql-request';
import type Stripe from 'stripe';

import { isApplicationWithPayment } from '../helpers/ticket';
import { generateInvoiceNumber, resolveStripeInvoice } from './stripeInvoice';

/**
 * The Stripe webhook's part for Ticket Orders (ADR 0015, issue #2334). buyTicket puts the Order id
 * into the checkout's metadata; these handlers move the Order and its enrollments along:
 *
 * Every status write names the status it leaves, so a late or repeated event never undoes a later
 * one.
 *
 * - completed: the Order is COMPLETED, its enrollments CONFIRMED, and one invoice is written for
 *   the Order. A direct debit gets its place now and its invoice ISSUED until the money arrives
 *   (async_payment_succeeded -> PAID), as for registrations without a Ticket.
 *   On a course with application and payment (#2361) the enrollments stay APPLIED: paying completes
 *   the application, and the organizer decides about it.
 * - expired: an OPEN Order is EXPIRED, which releases its places. The enrollment stays APPLIED,
 *   so the buyer can buy again and no cancellation mail goes out.
 * - async_payment_failed: the debit bounced; the Order FAILED, its enrollments ABORTED (an
 *   undecided application too) and its invoice CANCELLED, as for registrations without a Ticket.
 * - an application that ended while its debit was being collected (issue #2365): its refund is owed
 *   (a Refund OWED). Once the money is in it becomes REQUESTED, and the refund_owed_ticket event
 *   trigger makes it in the node functions; when the debit bounces it is deleted. The enrollment
 *   stays as it was decided.
 *
 * - someone's direct registration was cancelled while the checkout was open: paying it completes the
 *   Order for the others, and that Ticket's amount goes back in full, by the same owed refund. When
 *   another Order took everyone over, the whole payment goes back.
 * - a checkout paid after buyTicket released its Order (issue #2338): the Order stays FAILED, its
 *   places may be sold again, so the whole payment is refunded. A direct debit is refunded once
 *   it is collected (async_payment_succeeded).
 * - refund.updated, refund.failed: a Ticket refund (lib/ticketRefunds.js in the node functions) finished or failed.
 *
 * Every handler can run twice for one event: Stripe retries deliveries.
 */

const GET_TICKET_ORDER_FOR_WEBHOOK = gql`
  query GetTicketOrderForWebhook($orderId: Int!, $sessionId: String!) {
    Order_by_pk(id: $orderId) {
      id
      status
      userId
      Course {
        registrationType
        Program {
          organizationId
          Organization {
            invoiceNumberPrefix
          }
        }
      }
      CourseEnrollments {
        id
        userId
        status
        priceAtPurchase
        vatRateAtPurchase
        TicketOption {
          name
        }
        TicketAddons(where: { orderId: { _eq: $orderId } }) {
          priceAtPurchase
          vatRateAtPurchase
          TicketOption {
            name
          }
        }
      }
    }
    Invoice(where: { stripeCheckoutSessionId: { _eq: $sessionId } }, limit: 1) {
      id
    }
  }
`;

type TicketPart = { priceAtPurchase: number | null; vatRateAtPurchase: number | string | null; TicketOption: { name: string } | null };

type TicketOrderEnrollment = TicketPart & { id: number; userId: string; status: string; TicketAddons: TicketPart[] };

type TicketOrderForWebhook = {
  Order_by_pk: {
    id: number;
    status: string;
    userId: string;
    Course: {
      registrationType: string | null;
      Program: { organizationId: number | null; Organization: { invoiceNumberPrefix: string | null } | null } | null;
    } | null;
    CourseEnrollments: TicketOrderEnrollment[];
  } | null;
  Invoice: Array<{ id: number }>;
};

// Everyone still registered gets their place: applied, or invited from the waitlist (also when the
// invitation ran out during the checkout, which was opened in time). `refunds` holds the Ticket of
// every person of the Order; those of the people still in are taken back at the end. In one
// transaction, so nobody cancelled at this very moment is left without a place and without a refund.
const COMPLETE_TICKET_ORDER = gql`
  mutation CompleteTicketOrder($orderId: Int!, $refunds: [Refund_insert_input!]!, $refundEnrollmentIds: [Int!]!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _in: [OPEN, EXPIRED] } }, _set: { status: COMPLETED }) {
      affected_rows
    }
    update_CourseEnrollment(
      where: { orderId: { _eq: $orderId }, status: { _in: [APPLIED, INVITED, EXPIRED] } }
      _set: { status: CONFIRMED }
    ) {
      affected_rows
    }
    insert_Refund(
      objects: $refunds
      on_conflict: { constraint: Refund_courseEnrollmentId_orderId_key, update_columns: [] }
    ) {
      affected_rows
    }
    delete_Refund(
      where: {
        orderId: { _eq: $orderId }
        courseEnrollmentId: { _in: $refundEnrollmentIds }
        status: { _eq: OWED }
        CourseEnrollment: { status: { _nin: [CANCELLED, REJECTED, ABORTED] } }
      }
    ) {
      affected_rows
    }
  }
`;

const COMPLETE_TICKET_APPLICATION = gql`
  mutation CompleteTicketApplication($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _in: [OPEN, EXPIRED] } }, _set: { status: COMPLETED }) {
      affected_rows
    }
  }
`;

const RELEASE_TICKET_ORDER = gql`
  mutation ReleaseTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _in: [OPEN, EXPIRED] } }, _set: { status: FAILED }) {
      affected_rows
    }
  }
`;

const INSERT_TICKET_ORDER_INVOICE = gql`
  mutation InsertTicketOrderInvoice(
    $orderId: Int!
    $organizationId: Int!
    $userId: uuid!
    $courseEnrollmentId: Int
    $invoiceNumber: String!
    $status: InvoiceStatus_enum!
    $netTotal: Int!
    $vatTotal: Int!
    $grossTotal: Int!
    $currency: String!
    $stripeCheckoutSessionId: String!
    $stripePaymentIntentId: String
    $stripeInvoiceId: String
    $stripeInvoiceNumber: String
    $stripeHostedInvoiceUrl: String
    $stripeInvoicePdfUrl: String
  ) {
    insert_Invoice_one(
      object: {
        orderId: $orderId
        organizationId: $organizationId
        userId: $userId
        courseEnrollmentId: $courseEnrollmentId
        invoiceNumber: $invoiceNumber
        status: $status
        netTotal: $netTotal
        vatTotal: $vatTotal
        grossTotal: $grossTotal
        currency: $currency
        stripeCheckoutSessionId: $stripeCheckoutSessionId
        stripePaymentIntentId: $stripePaymentIntentId
        stripeInvoiceId: $stripeInvoiceId
        stripeInvoiceNumber: $stripeInvoiceNumber
        stripeHostedInvoiceUrl: $stripeHostedInvoiceUrl
        stripeInvoicePdfUrl: $stripeInvoicePdfUrl
      }
    ) {
      id
    }
  }
`;

const EXPIRE_TICKET_ORDER = gql`
  mutation ExpireTicketOrder($orderId: Int!) {
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: OPEN } }, _set: { status: EXPIRED }) {
      affected_rows
    }
  }
`;

const SET_TICKET_ORDER_INVOICE_STATUS = gql`
  mutation SetTicketOrderInvoiceStatus($sessionId: String!, $status: InvoiceStatus_enum!) {
    update_Invoice(
      where: { stripeCheckoutSessionId: { _eq: $sessionId }, status: { _eq: ISSUED } }
      _set: { status: $status }
    ) {
      affected_rows
    }
  }
`;

// Refunds owed on these Orders: due once the invoice is paid, dropped once the debit bounced. Its own
// request, after the one that recorded the payment: a decline at the same moment writes its refund
// first and then checks the payment (endEnrollments in the node functions' lib/ticketRefunds.js,
// keep in step), so one of the two always sees the other.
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

// The enrollments first: a paid application is told from an open checkout by its completed Order.
// Someone with an owed refund was decided on already: they stay as they are, also when the organizer
// has added them by hand since.
const FAIL_TICKET_ORDER = gql`
  mutation FailTicketOrder($orderId: Int!, $sessionId: String!) {
    update_CourseEnrollment(
      where: {
        orderId: { _eq: $orderId }
        status: { _in: [CONFIRMED, APPLIED] }
        Order: { status: { _eq: COMPLETED } }
        _not: { Refunds: { orderId: { _eq: $orderId }, status: { _eq: OWED } } }
      }
      _set: { status: ABORTED }
    ) {
      affected_rows
    }
    update_Order(where: { id: { _eq: $orderId }, status: { _eq: COMPLETED } }, _set: { status: FAILED }) {
      affected_rows
    }
    update_Invoice(where: { stripeCheckoutSessionId: { _eq: $sessionId } }, _set: { status: CANCELLED }) {
      affected_rows
    }
  }
`;

const GET_TICKET_ORDER_STATUS = gql`
  query GetTicketOrderStatus($orderId: Int!) {
    Order_by_pk(id: $orderId) {
      id
      status
    }
  }
`;

// The released-Order refund's row, written by whichever comes first: the handler that made the
// refund or its refund.updated. Moves the status only forward.
const RECORD_RELEASED_ORDER_REFUND = gql`
  mutation RecordReleasedOrderRefund(
    $orderId: Int!
    $amount: Int!
    $currency: String!
    $status: RefundStatus_enum!
    $from: [RefundStatus_enum!]!
    $stripeRefundId: String!
    $failureMessage: String
  ) {
    insert_Refund_one(
      object: {
        orderId: $orderId
        amount: $amount
        currency: $currency
        status: $status
        stripeRefundId: $stripeRefundId
        failureMessage: $failureMessage
      }
      on_conflict: {
        constraint: Refund_stripeRefundId_key
        update_columns: [status, failureMessage]
        where: { status: { _in: $from } }
      }
    ) {
      id
    }
  }
`;

// Stripe refused to refund a released Order: there is no Stripe refund to key the row on.
const GET_REFUSED_RELEASED_REFUND = gql`
  query GetRefusedReleasedRefund($orderId: Int!) {
    Refund(
      where: {
        orderId: { _eq: $orderId }
        courseEnrollmentId: { _is_null: true }
        status: { _eq: FAILED }
        stripeRefundId: { _is_null: true }
      }
      limit: 1
    ) {
      id
    }
  }
`;

const RECORD_REFUSED_RELEASED_REFUND = gql`
  mutation RecordRefusedReleasedRefund($orderId: Int!, $amount: Int!, $currency: String!, $failureMessage: String!) {
    insert_Refund_one(
      object: { orderId: $orderId, amount: $amount, currency: $currency, status: FAILED, failureMessage: $failureMessage }
    ) {
      id
    }
  }
`;

type RefundStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

/**
 * Which recorded statuses a refund may move on from: never back. FAILED only while the row knows no
 * Stripe refund (see UPDATE_REFUND_STATUS).
 */
const REFUND_STATUS_FROM: Record<RefundStatus, string[]> = {
  PENDING: ['REQUESTED', 'FAILED'],
  SUCCEEDED: ['REQUESTED', 'PENDING', 'FAILED'],
  FAILED: ['REQUESTED', 'PENDING', 'SUCCEEDED'],
};

// Found by its Stripe id, or - when this event beats the action that made the refund to writing
// that id - by the row id the action put into the refund's metadata. While a failed refund is tried
// again (REQUESTED), the row still has the id of the earlier attempt: a late event about that one
// must not end the new attempt, and an event about the new one has to find the row. A row that is
// FAILED without a Stripe id got no clear answer, e.g. a timeout: an event for it says it was paid.
const UPDATE_REFUND_STATUS = gql`
  mutation UpdateRefundStatus(
    $stripeRefundId: String!
    $refundId: Int!
    $status: RefundStatus_enum!
    $from: [RefundStatus_enum!]!
    $failureMessage: String
  ) {
    update_Refund(
      where: {
        status: { _in: $from }
        _or: [
          { stripeRefundId: { _eq: $stripeRefundId }, status: { _nin: [REQUESTED, FAILED] } }
          { id: { _eq: $refundId }, status: { _eq: FAILED }, stripeRefundId: { _is_null: true } }
          {
            id: { _eq: $refundId }
            status: { _eq: REQUESTED }
            _or: [{ stripeRefundId: { _is_null: true } }, { stripeRefundId: { _neq: $stripeRefundId } }]
          }
        ]
      }
      _set: { status: $status, failureMessage: $failureMessage, stripeRefundId: $stripeRefundId }
    ) {
      affected_rows
      returning {
        id
        orderId
        courseEnrollmentId
      }
    }
  }
`;

const refundStatusOf = (refund: Stripe.Refund): RefundStatus => {
  if (refund.status === 'succeeded') return 'SUCCEEDED';
  if (refund.status === 'failed' || refund.status === 'canceled') return 'FAILED';
  return 'PENDING';
};

/** The Order id buyTicket put into a checkout's metadata, or null when there is none. */
export function parseOrderId(value: string | undefined | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const paymentIntentIdOf = (session: Stripe.Checkout.Session): string | null =>
  typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;

/** A Ticket's refund in full, owed until the money is in. `ticketParts` as in the node functions' lib/ticketRefunds.js. */
const owedRefundOf = (orderId: number, enrollment: TicketOrderEnrollment) => {
  const ticketParts = [enrollment, ...enrollment.TicketAddons]
    .map((part) => ({
      name: part.TicketOption?.name ?? '',
      price: part.priceAtPurchase ?? 0,
      vatRate: Number(part.vatRateAtPurchase ?? 0),
    }))
    .filter((part) => part.price > 0);
  const amount = ticketParts.reduce((sum, part) => sum + part.price, 0);
  return { orderId, courseEnrollmentId: enrollment.id, amount, ticketParts, status: 'OWED' };
};

/**
 * A completed checkout. `session` must be re-read from the API with `amount_total` checked
 * (refreshSession, requireAmountTotal in the webhook), as for every recorded amount.
 */
export async function handleTicketOrderCompleted(
  client: GraphQLClient,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  const { Order_by_pk: order, Invoice: existingInvoices } = await client.request<TicketOrderForWebhook>(
    GET_TICKET_ORDER_FOR_WEBHOOK,
    { orderId, sessionId: session.id }
  );
  if (!order) throw new Error(`Order ${orderId} of checkout ${session.id} not found`);
  const organizationId = order.Course?.Program?.organizationId;
  if (organizationId == null) throw new Error(`Order ${orderId} has no organization (Program.organizationId is null)`);
  const isApplication = isApplicationWithPayment(order.Course?.registrationType);
  const isFirstDelivery = order.status === 'OPEN' || order.status === 'EXPIRED';
  // Two checkouts of one person were paid: another Order took over the enrollment, so this one
  // is released, and its payment goes back.
  if (order.CourseEnrollments.length === 0 && isFirstDelivery) {
    await client.request(RELEASE_TICKET_ORDER, { orderId });
    order.status = 'FAILED';
  }
  // buyTicket released this Order (its places may be sold again) but its checkout was paid all
  // the same. Confirming it could overbook, so the payment goes back.
  if (order.status === 'FAILED') {
    if (session.payment_status === 'paid') await refundReleasedOrderPayment(client, stripe, session, orderId);
    else console.warn('A released Ticket Order is paid by direct debit; refunded once collected', { orderId, sessionId: session.id });
    return;
  }

  if (isApplication) {
    await client.request(COMPLETE_TICKET_APPLICATION, { orderId });
  } else {
    // Only as the Order completes: someone cancelled later has their refund decided by the organizer.
    const refunds = isFirstDelivery
      ? order.CourseEnrollments.map((e) => owedRefundOf(orderId, e)).filter((r) => r.amount > 0)
      : [];
    await client.request(COMPLETE_TICKET_ORDER, {
      orderId,
      refunds,
      refundEnrollmentIds: refunds.map((r) => r.courseEnrollmentId),
    });
  }
  const settleWhenPaid = async () => {
    if (session.payment_status === 'paid') await settleOwedRefunds(client, orderId);
  };
  if (existingInvoices.length > 0) return settleWhenPaid();

  // Course prices are gross (inclusive tax rates): amount_total is the gross total,
  // total_details.amount_tax the VAT it contains.
  const grossTotal = session.amount_total ?? 0;
  const vatTotal = session.total_details?.amount_tax ?? 0;
  const stripeInvoice = await resolveStripeInvoice(stripe, session.invoice as string | Stripe.Invoice | null);
  const buyerEnrollment = order.CourseEnrollments.find((e) => e.userId === order.userId) ?? null;
  const prefix = order.Course?.Program?.Organization?.invoiceNumberPrefix ?? 'EDU';

  await client.request(INSERT_TICKET_ORDER_INVOICE, {
    orderId,
    organizationId,
    userId: order.userId,
    courseEnrollmentId: buyerEnrollment?.id ?? null,
    invoiceNumber: generateInvoiceNumber(prefix, session.id, paymentIntentIdOf(session)),
    // A direct debit settles later: ISSUED until async_payment_succeeded.
    status: session.payment_status === 'paid' ? 'PAID' : 'ISSUED',
    netTotal: grossTotal - vatTotal,
    vatTotal,
    grossTotal,
    currency: (session.currency || 'eur').toUpperCase(),
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: paymentIntentIdOf(session),
    stripeInvoiceId: stripeInvoice.id,
    stripeInvoiceNumber: stripeInvoice.number,
    stripeHostedInvoiceUrl: stripeInvoice.hostedUrl,
    stripeInvoicePdfUrl: stripeInvoice.pdfUrl,
  });
  // Declined between the completed Order and its invoice, or cancelled before it was paid.
  await settleWhenPaid();
}

async function settleOwedRefunds(client: GraphQLClient, orderId: number): Promise<void> {
  await client.request(SETTLE_OWED_REFUNDS, { orderIds: [orderId] });
}

/** A direct debit of an Order was collected; a refund owed on it is due now. */
export async function handleTicketOrderAsyncPaymentSucceeded(
  client: GraphQLClient,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  await client.request(SET_TICKET_ORDER_INVOICE_STATUS, { sessionId: session.id, status: 'PAID' });
  await settleOwedRefunds(client, orderId);
}

/** A direct debit of an Order bounced after its place was granted. */
export async function handleTicketOrderAsyncPaymentFailed(
  client: GraphQLClient,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  await client.request(FAIL_TICKET_ORDER, { orderId, sessionId: session.id });
  await settleOwedRefunds(client, orderId);
}

/** An Order's checkout expired unpaid: its places go back. */
export async function handleTicketOrderExpired(client: GraphQLClient, orderId: number): Promise<void> {
  await client.request(EXPIRE_TICKET_ORDER, { orderId });
}

/** Whether Stripe answered and said no. Keep in step with isRefusal in the node functions' lib/ticketRefunds.js. */
const isRefusal = (error: unknown): error is Error =>
  error instanceof Error && ['StripeInvalidRequestError', 'StripeCardError'].includes((error as { type?: string }).type ?? '');

/**
 * Refunds the whole payment of a checkout whose Order buyTicket released. Stripe's idempotency key
 * lasts a day; a delivery retried later finds the refund by its metadata instead. A refund Stripe
 * refuses is recorded FAILED, which mails the organizers (issue #2368).
 */
async function refundReleasedOrderPayment(
  client: GraphQLClient,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  const paymentIntent = paymentIntentIdOf(session);
  if (!paymentIntent) throw new Error(`Paid checkout ${session.id} of released Order ${orderId} has no payment intent`);
  // Refused before: the organizers were mailed and settle it with the buyer.
  const { Refund: refused } = await client.request<{ Refund: Array<{ id: number }> }>(GET_REFUSED_RELEASED_REFUND, { orderId });
  if (refused.length > 0) return;

  const earlier = await stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 });
  let refund = earlier.data.find((r) => r.metadata?.releasedOrderId === String(orderId));
  if (!refund) {
    try {
      refund = await stripe.refunds.create(
        { payment_intent: paymentIntent, metadata: { releasedOrderId: String(orderId) } },
        { idempotencyKey: `eduhub-released-order-${orderId}-${paymentIntent}` }
      );
    } catch (error) {
      // Anything but a refusal goes back to Stripe, which delivers the event again.
      if (!isRefusal(error)) throw error;
      await client.request(RECORD_REFUSED_RELEASED_REFUND, {
        orderId,
        amount: session.amount_total ?? 0,
        currency: (session.currency || 'eur').toUpperCase(),
        failureMessage: error.message.slice(0, 500),
      });
      console.error('Stripe refused to refund a released Ticket Order', { orderId, sessionId: session.id, reason: error.message });
      return;
    }
  }
  await recordReleasedOrderRefund(client, refund, orderId);
  console.warn('A released Ticket Order was paid; the payment was refunded', { orderId, sessionId: session.id, refundId: refund.id });
}

function recordReleasedOrderRefund(client: GraphQLClient, refund: Stripe.Refund, orderId: number) {
  const status = refundStatusOf(refund);
  return client.request(RECORD_RELEASED_ORDER_REFUND, {
    orderId,
    amount: refund.amount,
    currency: (refund.currency || 'eur').toUpperCase(),
    status,
    // Its row is found by the Stripe id only, so a FAILED one was failed by Stripe: that is final.
    from: REFUND_STATUS_FROM[status].filter((from) => from !== 'FAILED'),
    stripeRefundId: refund.id,
    failureMessage: status === 'FAILED' ? refund.failure_reason ?? 'failed' : null,
  });
}

/** A direct debit was collected: when its Order had been released meanwhile, it goes back. */
export async function refundReleasedTicketOrder(
  client: GraphQLClient,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  orderId: number
): Promise<void> {
  const { Order_by_pk: order } = await client.request<{ Order_by_pk: { id: number; status: string } | null }>(
    GET_TICKET_ORDER_STATUS,
    { orderId }
  );
  if (order?.status === 'FAILED' && session.payment_status === 'paid') {
    await refundReleasedOrderPayment(client, stripe, session, orderId);
  }
}

/**
 * refund.updated, refund.failed: records where a refund EduHub issued now stands. Refunds made by hand in Stripe
 * have no row and change nothing.
 */
export async function handleRefundUpdated(client: GraphQLClient, refund: Stripe.Refund): Promise<void> {
  const status = refundStatusOf(refund);
  const releasedOrderId = parseOrderId(refund.metadata?.releasedOrderId);
  if (releasedOrderId !== null) {
    await recordReleasedOrderRefund(client, refund, releasedOrderId);
    if (status === 'FAILED') console.error('The refund of a released Ticket Order failed in Stripe', { refundId: refund.id });
    return;
  }
  const { update_Refund } = await client.request<{
    update_Refund: { affected_rows: number; returning: Array<{ id: number; orderId: number; courseEnrollmentId: number | null }> };
  }>(UPDATE_REFUND_STATUS, {
    stripeRefundId: refund.id,
    refundId: parseOrderId(refund.metadata?.refundId) ?? 0,
    status,
    from: REFUND_STATUS_FROM[status],
    failureMessage: status === 'FAILED' ? refund.failure_reason ?? 'failed' : null,
  });
  if (status === 'FAILED' && update_Refund.affected_rows > 0) {
    // The money did not go back: a person has to settle it with the buyer.
    console.error('A Ticket refund failed in Stripe', { refundId: refund.id, failureReason: refund.failure_reason, rows: update_Refund.returning });
  }
}
