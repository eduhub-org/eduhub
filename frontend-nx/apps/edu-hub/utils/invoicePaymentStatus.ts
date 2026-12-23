import { InvoiceStatus_enum } from '../__generated__/globalTypes';

export type PaymentStatus = 'NONE' | 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';

/**
 * Derives a display-friendly payment status from an enrollment's Invoices.
 * Used when CourseEnrollment no longer has paymentStatus (replaced by Invoice table).
 *
 * @param invoices - Array of Invoice objects (typically latest first)
 * @returns 'NONE' | 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED'
 */
export function getPaymentStatusFromInvoices(
  invoices: Array<{ status: InvoiceStatus_enum }> | null | undefined
): PaymentStatus {
  if (!invoices || invoices.length === 0) {
    return 'NONE';
  }
  const latestInvoice = invoices[0];
  switch (latestInvoice.status) {
    case InvoiceStatus_enum.PAID:
      return 'COMPLETED';
    case InvoiceStatus_enum.CANCELLED:
      return 'FAILED';
    case InvoiceStatus_enum.REFUNDED:
      return 'REFUNDED';
    case InvoiceStatus_enum.DRAFT:
    case InvoiceStatus_enum.ISSUED:
    case InvoiceStatus_enum.OVERDUE:
      return 'PENDING';
    default:
      return 'NONE';
  }
}

/**
 * The payment status organizers see. The invoice stays REFUNDED when Stripe reports later that the
 * refund failed; the money is still here then, so it counts as paid until the refund got through.
 */
export function getPaymentStatusForOrganizers(enrollment: {
  Invoices?: Array<{ status: InvoiceStatus_enum }> | null;
  failedRefundAmount?: number | null;
}): PaymentStatus {
  const status = getPaymentStatusFromInvoices(enrollment.Invoices);
  return status === 'REFUNDED' && enrollment.failedRefundAmount ? 'COMPLETED' : status;
}

/**
 * Whether money has actually been taken for this enrollment.
 *
 * Deliberately looks at every invoice rather than the latest one:
 * `createStripeCheckout` opens a fresh checkout session each time it is called
 * and the webhook inserts one invoice per session, with nothing making
 * `courseEnrollmentId` unique. A retry after a successful payment therefore
 * leaves a newer non-PAID invoice in front of the PAID one, and a
 * latest-invoice-only reading would call a paid enrollment unpaid.
 *
 * `getPaymentStatusFromInvoices` stays latest-only on purpose - what to show and
 * whether a retry is possible are questions about the most recent attempt.
 */
export function hasPaidInvoice(
  invoices: Array<{ status: InvoiceStatus_enum }> | null | undefined
): boolean {
  return (invoices ?? []).some((invoice) => invoice.status === InvoiceStatus_enum.PAID);
}

/**
 * Whether money was taken for this enrollment, for what a participant may do with it: the
 * enrollment's own paid invoice, or - read from the server's `isPaid` - a paid Ticket that someone
 * else bought, whose invoice belongs to the buyer (#2338). Without `isPaid` the invoices decide.
 */
export function isEnrollmentPaid(enrollment: {
  isPaid?: boolean | null;
  Invoices?: Array<{ status: InvoiceStatus_enum }> | null;
}): boolean {
  return enrollment.isPaid ?? hasPaidInvoice(enrollment.Invoices);
}

/**
 * Checks if the user can retry payment (pending or failed invoice).
 */
export function canRetryPayment(
  invoices: Array<{ status: InvoiceStatus_enum }> | null | undefined
): boolean {
  const status = getPaymentStatusFromInvoices(invoices);
  return status === 'PENDING' || status === 'FAILED';
}
