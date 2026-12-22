import { jest } from '@jest/globals';

const { default: issueRefundCreditNote } = await import('../index.js');

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const operationName = (document) => String(document?.loc?.source?.body ?? document).match(/\b(?:query|mutation)\s+(\w+)/)?.[1];

const BUYER = { id: 'b', firstName: 'Bea', lastName: 'Buyer', email: 'bea@example.com', status: 'ACTIVE' };

/** A Ticket of 49 € at 19 % and a 10 € dinner at 7 %; refund row 501 for `amount`. */
const enrollment = ({ amount = 5900, refundStatus = 'SUCCEEDED', creditNote = null } = {}) => ({
  id: 101,
  status: 'CANCELLED',
  priceAtPurchase: 4900,
  vatRateAtPurchase: '19.00',
  TicketOption: { name: 'Regular' },
  TicketAddons: [{ orderId: 7, priceAtPurchase: 1000, vatRateAtPurchase: '7.00', TicketOption: { name: 'Dinner' } }],
  User: { firstName: 'Gabi', lastName: 'Guest' },
  Order: {
    id: 7,
    status: 'COMPLETED',
    User: BUYER,
    Course: { id: 42, title: 'Design Thinking' },
    Invoices: [{ id: 70, status: 'PAID', grossTotal: 5900, stripePaymentIntentId: 'pi_1', stripeInvoiceId: 'in_1' }],
    Refunds: [{ id: 501, courseEnrollmentId: 101, amount, status: refundStatus, stripeRefundId: 're_1', stripeCreditNoteId: creditNote }],
  },
});

function createClient(row) {
  const mails = [];
  const request = jest.fn(async (document, variables) => {
    switch (operationName(document)) {
      case 'GetRefundTicket':
        return { Refund_by_pk: { id: 501, courseEnrollmentId: 101, Order: { courseId: 42 } } };
      case 'GetEnrollmentsForRefund':
        return { CourseEnrollment: [row] };
      case 'RecordRefundCreditNote':
        return { update_Refund: { affected_rows: 1 } };
      case 'GetFailedRefundDetails':
        return {
          Refund_by_pk: {
            id: 501, amount: 5900, currency: 'EUR', CourseEnrollment: { User: row.User },
            Order: { User: BUYER, Course: { id: 42, title: 'Design Thinking', CourseInstructors: [{ User: { id: 'i', firstName: 'Ines', email: 'ines@example.com' } }] } },
          },
        };
      case 'GetEmailTemplate':
        return { MailTemplate: [{ subject: 'Gutschrift [CreditNote:Number]', content: '<p>[User:FirstName]: [Refund:Amount] for [Refund:ParticipantName], [CreditNote:PdfUrl]</p>', from: 'noreply@example.com' }] };
      case 'InsertMailLog':
        mails.push(variables);
        return { insert_MailLog_one: { id: mails.length } };
      default:
        throw new Error(`Unexpected operation ${operationName(document)}`);
    }
  });
  return { client: { request }, mails };
}

function createStripe({ existingCreditNotes = [] } = {}) {
  return {
    creditNotes: {
      list: jest.fn(async () => ({ data: existingCreditNotes })),
      create: jest.fn(async (params) => ({ id: 'cn_1', number: 'OC-0001-CN-01', pdf: 'https://pay.stripe.com/cn/1', metadata: params.metadata })),
    },
    taxRates: {
      list: jest.fn(async () => ({ data: [{ id: 'txr_19', percentage: 19, inclusive: true, country: 'DE' }, { id: 'txr_7', percentage: 7, inclusive: true, country: 'DE' }] })),
      create: jest.fn(),
    },
  };
}

const event = (oldStatus, newStatus, courseEnrollmentId = 101) => ({
  body: { event: { op: 'UPDATE', data: { old: { id: 501, status: oldStatus }, new: { id: 501, status: newStatus, courseEnrollmentId } } } },
});

beforeEach(() => jest.clearAllMocks());

describe('issueRefundCreditNote', () => {
  it('issues the credit note of a refund that succeeded, one line per VAT rate, and mails it to the buyer', async () => {
    const { client, mails } = createClient(enrollment());
    const stripe = createStripe();

    const result = await issueRefundCreditNote(event('PENDING', 'SUCCEEDED'), logger, { client, stripe });

    expect(result.messageKey).toBe('CREDIT_NOTE_ISSUED');
    expect(stripe.creditNotes.create).toHaveBeenCalledWith(
      {
        invoice: 'in_1',
        lines: [
          { type: 'custom_line_item', description: 'Ticket Gabi Guest, Design Thinking', quantity: 1, unit_amount: 4900, tax_rates: ['txr_19'] },
          { type: 'custom_line_item', description: 'Ticket Gabi Guest, Design Thinking', quantity: 1, unit_amount: 1000, tax_rates: ['txr_7'] },
        ],
        refunds: [{ refund: 're_1', amount_refunded: 5900 }],
        reason: 'order_change',
        memo: 'Erstattung / Refund: Ticket Gabi Guest, Design Thinking',
        metadata: { refundId: '501', stripeRefundId: 're_1', orderId: '7', enrollmentId: '101' },
      },
      { idempotencyKey: 'eduhub-credit-note-501-re_1' }
    );
    expect(mails).toEqual([expect.objectContaining({ to: 'bea@example.com', subject: 'Gutschrift OC-0001-CN-01' })]);
    expect(mails[0].content).toMatch(/Bea: 59,00\s€ for Gabi Guest, https:\/\/pay\.stripe\.com\/cn\/1/);
  });

  it('credits a refund that kept a fee split over the VAT rates', async () => {
    const { client } = createClient(enrollment({ amount: 2950 }));
    const stripe = createStripe();

    await issueRefundCreditNote(event('REQUESTED', 'SUCCEEDED'), logger, { client, stripe });

    const { lines, refunds } = stripe.creditNotes.create.mock.calls[0][0];
    expect(lines.map((l) => [l.unit_amount, l.tax_rates])).toEqual([
      [2450, ['txr_19']],
      [500, ['txr_7']],
    ]);
    expect(refunds).toEqual([{ refund: 're_1', amount_refunded: 2950 }]);
  });

  it('adopts the credit note Stripe already made for this refund', async () => {
    const { client } = createClient(enrollment());
    const stripe = createStripe({
      existingCreditNotes: [{ id: 'cn_earlier', number: 'OC-0001-CN-01', pdf: null, status: 'issued', metadata: { stripeRefundId: 're_1' } }],
    });

    await issueRefundCreditNote(event('PENDING', 'SUCCEEDED'), logger, { client, stripe });

    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
    expect(client.request.mock.calls.find(([d]) => operationName(d) === 'RecordRefundCreditNote')[1].stripeCreditNoteId).toBe('cn_earlier');
  });

  it.each([
    ['a pending refund', event('REQUESTED', 'PENDING')],
    ['a failed refund', event('PENDING', 'FAILED')],
    ["a released Order's refund", event('PENDING', 'SUCCEEDED', null)],
  ])('issues nothing for %s', async (_, ev) => {
    const { client } = createClient(enrollment());
    const stripe = createStripe();
    expect((await issueRefundCreditNote(ev, logger, { client, stripe })).messageKey).toBe('NO_ACTION_NEEDED');
    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
  });

  it('issues nothing twice', async () => {
    const { client } = createClient(enrollment({ creditNote: 'cn_1' }));
    const stripe = createStripe();
    expect((await issueRefundCreditNote(event('PENDING', 'SUCCEEDED'), logger, { client, stripe })).messageKey).toBe('NO_ACTION_NEEDED');
    expect(stripe.creditNotes.create).not.toHaveBeenCalled();
  });

  describe('when Stripe refuses the credit note', () => {
    const failing = () => {
      const stripe = createStripe();
      stripe.creditNotes.create.mockRejectedValue(new Error('Stripe is down'));
      return stripe;
    };
    const delivery = (current_retry) => {
      const ev = event('PENDING', 'SUCCEEDED');
      return { body: { ...ev.body, delivery_info: { current_retry, max_retries: 24 } } };
    };

    it('asks Hasura to try again and mails nobody yet', async () => {
      const { client, mails } = createClient(enrollment());
      const result = await issueRefundCreditNote(delivery(23), logger, { client, stripe: failing() });
      expect(result).toMatchObject({ success: false, retryable: true, messageKey: 'CREDIT_NOTE_FAILED' });
      expect(mails).toEqual([]);
    });

    it('mails the organizers when the last try fails too', async () => {
      const { client, mails } = createClient(enrollment());
      await issueRefundCreditNote(delivery(24), logger, { client, stripe: failing() });
      expect(mails.map((m) => m.to)).toEqual(['ines@example.com']);
      const template = client.request.mock.calls.find(([d]) => operationName(d) === 'GetEmailTemplate')[1];
      expect(Object.values(template)).toContain('CREDIT_NOTE_FAILED_ORGANIZER');
    });
  });
});
