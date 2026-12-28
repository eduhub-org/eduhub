# Stripe Integration Documentation

## Overview

EduHub integrates with [Stripe](https://stripe.com) to handle course enrollment payments. The integration supports course base pricing and add-on pricing based on Formbricks survey responses, providing a seamless payment experience for users.

## Key Features

- **Checkout Sessions**: Secure Stripe Checkout sessions for course enrollment payments
- **Add-on Pricing**: Dynamic pricing based on Formbricks survey responses
- **Webhook Processing**: Automatic enrollment status updates when payments complete
- **Payment Tracking**: Full payment history and status tracking in the database
- **Multi-environment Support**: Separate configurations for development, staging, and production

## Architecture

### Components

#### 1. **Backend Functions** (`functions/callNodeFunction/`)

**`createStripeCheckout/index.js`**
- Creates Stripe Checkout sessions for course enrollments
- Handles base course pricing and selected add-ons
- Returns checkout URL for redirect

**`buyTicket/index.js`** (courses with a Ticket, ADR 0015)
- Hasura action called once when a buyer continues on the buying page
- Checks the course is on sale and its Ticket passes `publishProblems`, then the Order with the shared Ticket rules (capacity counts paid purchases and open checkouts)
- Creates an `Order` (OPEN until `expiresAt`, the session's expiry) and the buyer's `CourseEnrollment` (APPLIED, tier with price and VAT at purchase, `termsAcceptedAt`), then the Checkout session from the rules' `lineItems`; metadata carries `orderId`, not `enrollmentId`
- Several Tickets in one Order (#2337): the browser posts the rules' `Order`; every other person becomes the `User` with their email (account, guest record or new `GUEST`) with an enrollment in the same Order, the buyer may take no place, and one checkout and one invoice cover all. The other people get `TICKET_BOUGHT_FOR_YOU` from `sendEnrollmentEmail` once the Order is CONFIRMED, nothing while it is APPLIED
- Throttled like the guest forms: at most `TICKET_ORDER_THROTTLE.othersPerBuyer` (30, or the course's `maxPerOrder` if higher) different people (by address) per buyer and hour, and no address with `GUEST_THROTTLE.perAddressMail` (5) mails in the last hour → `TOO_MANY_PEOPLE_RECENTLY`, logged, before any guest is created. Applies to paid tiers too, since guests are created before payment
- Courses without a Ticket keep `createEnrollmentWithAddons` + `createStripeCheckout`

**`cancelEnrollments/index.js`** and **`enrollmentRefunds/index.js`** (issue #2338, core in `lib/ticketRefunds.js`)
- Organizers cancel or decline registrations; a paid Ticket is refunded as a partial refund of its Order's payment (`priceAtPurchase`, plus add-ons once #2335 lands), recorded as a `Refund` row with `invoiceId`. A decline always refunds, and so does cancelling a paid application nobody has decided on (`fullRefundOnly` in the preview); any other cancellation when the organizer ticks it. An unfinished checkout on a course with application and payment is left alone. `enrollmentRefunds` is the preview for the dialog.
- Each `Refund` row is written before Stripe is called; its id goes into `metadata.refundId`, so a retry adopts the refund it already made, and into the idempotency key `eduhub-refund-<id>-<attempts that failed>-<amount>`. The attempts are the refunds Stripe gave up on plus `Refund.refusedCount`: Stripe answers a known key with its first answer for a day, also when that was a refusal. An unclear error (timeout) keeps the key, so it can't pay twice. One row per Ticket and Order (`Refund_courseEnrollmentId_orderId_key`)
- An uncollected direct debit cannot be refunded (`NOT_COLLECTED`). For an accepted person the request is refused; an application nobody accepted ends at once and its refund is recorded as a `Refund` row `OWED` (#2365, see `refundOwedTicket`). The Order's invoice becomes REFUNDED once its refunds cover `grossTotal`
- Cancellation fee: `refundAmounts` sets the cents per Ticket (0 to its amount, checked on the server); unlisted Tickets get their full amount (tier + add-ons of the Order)
- Credit note (Gutschrift): every refund gets a Stripe credit note once it is SUCCEEDED (event trigger `refund_succeeded_credit_note` → `issueRefundCreditNote`, whether Stripe answered succeeded at once or later through `refund.updated`), mailed to the buyer as CREDIT_NOTE_ISSUED on the Order's Stripe invoice (Checkout `invoice_creation`), linked to the refund (`refunds: [{ refund, amount_refunded }]`), with one `custom_line_item` per VAT rate (inclusive tax rates, the refund split in proportion to what each rate was paid). Number and PDF are kept on the `Refund` row. If it can't be issued (Stripe error, no linked invoice yet), Hasura delivers the event again hourly for a day (`retry_conf`, the handler answers `retryable`); after the last try the organizers get CREDIT_NOTE_FAILED_ORGANIZER. The next `cancelEnrollments` call for the Ticket issues it too. A declined or undecided application is always refunded in full: the server refuses a lower amount (`UNDECIDED_REFUNDS_IN_FULL`). Checked once against test mode: total = refund, VAT per rate as expected
- Undecided paid applications (#2357): the daily cron trigger `settle_undecided_applications` (handler `settleUndecidedApplications`) mails the organizers UNDECIDED_APPLICATIONS_REMINDER once a week before the first Session (Berlin days; without a Session two weeks after `applicationEnd`, and nothing more), and on the day of the first Session declines and refunds the rest through `endRegistrations`, the code of `cancelEnrollments`, without a user id. A collecting direct debit gets an OWED refund as with a decline by hand. Running twice changes nothing: MailLog metadata keeps one reminder per organizer and step, and a declined application is no longer undecided
- Mails: `refund_failed_email` (event trigger on `Refund.status`, handler `sendRefundFailedEmail`) sends REFUND_FAILED_ORGANIZER whenever a refund becomes `FAILED`, whether Stripe refused it at once or reported it later (#2368); each failure is one mail per organizer. Its blocks `RetryInEduHub` and `SettleByHand` say whether it can be tried again. `sendEnrollmentEmail` sends TICKET_CANCELLED_BUYER_NOTICE to the buyer when a Ticket bought for someone else is cancelled by anyone but the buyer. A holder can't cancel a paid one (`course_enrollment_is_paid` in the participant guard; the guest manage link turns it into a cancellation request). TICKET_PAYMENT_FAILED replaces ENROLLMENT_ABORTED for a bounced Order. When the holder of a paid Ticket has their data deleted (guest manage link or account), the Ticket is cancelled without a refund and the organizers get TICKET_HOLDER_DELETED_ORGANIZER, without the deleted person's name (`lib/erasedTicketNotice.js`). Not for an undecided application, see `lib/erasedTickets.js` below

- **`refundOwedTicket/index.js`** (event trigger `refund_owed_ticket`, #2365): makes an owed refund. `OWED` → the webhook's `async_payment_succeeded` sets `REQUESTED` → this handler refunds the row's own amount on the row's own Order, so a new application or deleted personal data in between change nothing. `Refund.ticketParts` keeps what was bought, for the VAT split of the credit note. If the debit bounces, the row is deleted. `endEnrollments` writes the status and the refund row (`OWED`, or `REQUESTED` for one to be made now) in one transaction, so a function that dies in between leaves a visible row (failed after 2 hours; not mailed, since nobody knows that it failed). Both sides write first and then settle (`SettleOwedRefunds`, in `lib/ticketRefunds.js` and the frontend's `lib/stripeTicketOrder.ts`), so a decline at the same moment as the payment loses nothing. While Stripe can't be reached, Hasura delivers the event again for an hour; a refund Stripe refuses is `FAILED`, mailed and tried again like any other (`retryRefund`)
- **`retryRefund/index.js`** (#2368): an organizer tries a registration's failed refunds again, of all its Orders, each with the amount on its row. The rows are claimed in one write (`FAILED`, or `REQUESTED` untouched for 2 hours, → `REQUESTED`), so of two simultaneous attempts one finds nothing. A row with a credit note counts as settled and is not tried again. Organizers can't read `Refund`; the row in the applications tab gets two sums from computed fields of `CourseEnrollment`: `failedRefundAmount` (all that failed) and `refundToRetryAmount` (what can be tried again). The 2 hours are kept in step between `STUCK_AFTER_MS` and the SQL function `refund_has_failed`
- **`withdrawApplication/index.js`** (#2366): an applicant ends their own undecided paid application (Order of an approval course, `COMPLETED`; status `APPLIED`, `WAITLIST` or `INVITED`) and gets the full amount back through the same `endEnrollments` and `refundTickets`, `OWED` while a debit is being collected. The write names the statuses it may leave, so a simultaneous acceptance and withdrawal can't both take effect. `CourseEnrollment.withdrawnAt` tells it apart from a cancellation by the organizers; a trigger clears it when the status leaves `CANCELLED`. `course_enrollment_is_paid` counts only invoices of the current Order (or without an Order), so the first application's invoice doesn't mark an unpaid second one as paid
- **`sendEnrollmentEmail/applicationRefund.js`** (#2374): the mail that ends an undecided paid application announces its refund: APPLICATION_WITHDRAWN_PAID, or APPLICATION_DECLINED_PAID when an organizer declined or cancelled it. The amount and whether the debit is still being collected (`OWED`) come from the `Refund` row of the event's Order; without such a row nothing goes back, and DECLINE or ENROLLMENT_CANCELLED is sent
- **`lib/erasedTickets.js`** (#2367): someone whose data is deleted (`deleteMyAccount`, `anonymizeUser`, `DELETE_ALL_DATA` of `manageGuestRegistration`) with an undecided paid application gets the full amount back, as if they had withdrawn (`withdrawnAt` is set). The deletion erases the data first and leaves these applications alone (`undecidedApplicationsOf`); `settleErasedTickets` then ends them through `endEnrollments`. Accounts are deleted in the `identity` unit, which has no Stripe key (ADR 0002), so every refund is recorded as `OWED`, also when the money is in; `SettleOwedRefunds` then makes it `REQUESTED` at once and `refundOwedTicket` refunds it. Mails and credit notes therefore find the person anonymous already, and the credit note itself is not mailed. A deletion that stops in between is reported as unfinished, and repeating it picks up what is left without refunding twice. An unfinished checkout of an application is released (Order `FAILED`), so the webhook refunds a payment that still arrives
- Database guard `course_enrollment_guard_paid_application` (#2364): a paid application is only declined or, while undecided, cancelled together with its refund. A write that carries a user id passes only with the session variable `x-hasura-refunds-ticket: true`, which `cancelEnrollments` and `withdrawApplication` send with the admin secret and no JWT can set. Server code without a user id passes, so it has to refund by itself

**`syncStripeTicketPrice/index.js`**
- Event trigger on `TicketOption`: keeps one Stripe product and current price per tier or add-on (ids assigned by Stripe, stored on the row), archives replaced and hidden or deleted ones

**`createStripeAddonPrices/index.js`**
- Creates Stripe products and prices for validated add-ons
- Manages product/price lifecycle

#### 2. **Frontend Components**

**`pages/api/webhooks/stripe.ts`**
- Next.js API route for receiving Stripe webhooks
- Verifies webhook signatures
- Updates enrollment records via GraphQL mutations

**`lib/stripeTicketOrder.ts`**
- The webhook's handlers for Ticket Orders (`metadata.orderId`): completed → Order COMPLETED, enrollments CONFIRMED (which mails the buyer REGISTRATION_CONFIRMED_PAID with the Ticket's prices, whatever the invoice's status; on a course with application and payment they stay APPLIED, and the Order triggers `sendApplicationReceivedEmail`), one Invoice with `orderId`; expired → Order EXPIRED (places released, enrollment stays APPLIED so the buyer can buy again); SEPA as for other courses (ISSUED → PAID, or ABORTED + CANCELLED on failure; an application that was declined meanwhile stays declined). Both then settle the refunds owed on the Order (`OWED` → `REQUESTED`, or deleted). Every status write names the status it leaves, so repeated events change nothing. A checkout paid after `buyTicket` released its Order (Order FAILED) is refunded in full (card at completed, direct debit at async_payment_succeeded) and recorded as a `Refund` without enrollment; when Stripe refuses it, the row is `FAILED` once, which mails the organizers, and is settled by hand. `refund.updated` moves `Refund.status` forward (PENDING → SUCCEEDED/FAILED); a failed one is mailed to the organizers. An event about an earlier attempt changes nothing while a new one is under way, and a row that is `FAILED` without a Stripe id (a timeout) becomes `SUCCEEDED` when Stripe reports its refund.

**`components/pages/CourseContent/Registration/hooks/useRegistrationHandler.ts`**
- Handles registration flow including Stripe checkout
- Creates checkout session via GraphQL mutation
- Redirects user to Stripe Checkout

### Database Schema

**`CourseEnrollment` table:**
- `stripeCheckoutSessionId`: Stripe Checkout Session ID
- `stripePaymentIntentId`: Stripe Payment Intent ID
- `paymentStatus`: Enum (`PENDING`, `COMPLETED`, `FAILED`)
- `paymentAmount`: Payment amount in cents
- `paymentCurrency`: Currency code (e.g., `eur`, `usd`)

**`Course` table:**
- `basePrice`: Base course price in cents
- `currency`: Currency code
- `stripeProductId`: Stripe Product ID
- `stripePriceId`: Stripe Price ID

**`CourseAddonMapping` table:**
- `validatedPrice`: Add-on price in cents
- `stripeProductId`: Stripe Product ID
- `stripePriceId`: Stripe Price ID

## Setup Instructions

### 1. Stripe Account Setup

1. Create a Stripe account at [stripe.com](https://stripe.com)
2. Navigate to **Developers → API Keys**
3. Copy your **Secret Key** (starts with `sk_test_...` for test mode)
4. Copy your **Publishable Key** (starts with `pk_test_...` for test mode)

#### Invoice document settings (sandbox and live)

Stripe prints the seller block and the invoice number from account
settings; no code passes them. Configure each account once:

- **Settings → Business → Public details:** support address
  (Fraunhoferstr. 13, 24118 Kiel) and support email
  `rechnungen@opencampus.sh`. The legal address under *Unternehmensdaten* is
  not printed on invoices.
- **Settings → Billing → Invoices:** default account tax ID `eu_vat`
  `DE322443015`, and invoice number prefix `EDUHUB` (FastBill and Billomat
  also issue opencampus invoices, so the prefix keeps the sequences apart).

The code adds the rest of what §14 UStG requires:

- **Buyer address:** Checkout requires a billing address and offers an
  optional tax ID field (`buildPaymentMethodConfig`); "Kauf auf Rechnung"
  collects both in the StuJo order form.
- **Leistungszeitraum / Leistungsdatum** as an invoice custom field
  (`buildServicePeriodField`): the exact posting runtime on "Kauf auf
  Rechnung" invoices, "N Tage ab Rechnungsdatum" on Checkout job posting
  invoices (the posting goes live when Stripe dates the invoice, and the
  field is fixed before payment), the program's `lectureStart`–`lectureEnd`
  for courses (the purchase day when unset).
- **German invoices:** customers get `preferred_locales: ['de']`.
- **`metadata.source`** on sessions, payments and invoices: `stujo`,
  `courses`, `events` or `degrees` (`buildCourseSource`; `eduhub` for an
  unknown program type).

### 2. Environment Configuration

#### Development Environment

1. **Install Stripe CLI** (for local webhook testing):
   ```bash
   # macOS
   brew install stripe/stripe-cli/stripe
   
   # Linux
   # Download from https://stripe.com/docs/stripe-cli
   ```

2. **Authenticate Stripe CLI**:
   ```bash
   stripe login
   ```

3. **Start local webhook listener**:
   ```bash
   stripe listen --forward-to localhost:5000/api/webhooks/stripe
   ```
   This will output a webhook signing secret (starts with `whsec_...`). You can use this temporarily, but it's recommended to leave `STRIPE_WEBHOOK_SECRET` empty in development and use the CLI instead.

4. **Configure `.env` file**:
   ```bash
   STRIPE_SECRET_KEY=sk_test_your_test_secret_key
   STRIPE_WEBHOOK_SECRET=  # Leave empty, use Stripe CLI instead
   STRIPE_PUBLISHABLE_KEY=pk_test_your_test_publishable_key
   ```

#### Staging Environment

**Note:** Staging and production environments use Terraform for configuration, not `.env` files.

1. **Create Webhook Endpoint in Stripe Sandbox**:
   - Go to Stripe Dashboard → **Developers → Webhooks**
   - Click **"+ Add endpoint"** or **"+ Ziel hinzufügen"**
   - Enter your staging webhook URL: `https://staging.your-domain.com/api/webhooks/stripe`
   - Select events to listen for:
     - `checkout.session.completed`
     - `checkout.session.expired`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `payment_intent.payment_failed`
     - `invoice.finalized`
     - `invoice.paid`
     - `invoice.overdue`
     - `invoice.voided`
     - `refund.updated`
     - `refund.failed`
   - Click **Add endpoint**

   > **`invoice.finalized` is required for StuJo job postings.** Their
   > confirmation mail carries the invoice PDF, and Stripe finalizes
   > `invoice_creation` invoices asynchronously, so the PDF often does not exist
   > yet at `checkout.session.completed`. Without this event the mail falls
   > through to the `send_pending_job_posting_mails` cron sweep and arrives up to
   > ~30 minutes late. Nothing fails loudly if you forget it, so check it here.

   > **`invoice.paid`, `invoice.overdue` and `invoice.voided` drive StuJo
   > "Kauf auf Rechnung".** Organizations an admin approved
   > (`Organization.allowInvoicePayment`, toggled on the job board settings page)
   > get a Stripe invoice paid by EU bank transfer instead of Checkout. Stripe
   > assigns each customer a virtual IBAN and matches incoming transfers itself;
   > `invoice.paid` then flips our `Invoice` row to `PAID`, `invoice.overdue`
   > marks it `OVERDUE` and notifies `STUJO_ADMIN_EMAIL`. Without these events
   > the row stays `ISSUED` although the money arrived. This also requires
   > **Settings → Payment methods → Bank transfers** to be activated on the
   > account (sandbox and live); otherwise issuing the invoice fails with
   > `INVOICE_PAYMENT_FAILED`.

   > **`refund.updated` and `refund.failed` record how Ticket refunds end.**
   > Card refunds usually succeed at once; SEPA refunds stay `PENDING` until
   > Stripe reports them through `refund.updated`. A refund can still fail after
   > it succeeded, e.g. because the card was closed, and Stripe reports that
   > through `refund.failed` only. Without that event EduHub keeps showing the
   > refund as made and nobody is told that the money did not arrive.
   > To test it, pay with the card `4000 0000 0000 5126` and refund.

2. **Get Webhook Signing Secret**:
   - Click on your newly created webhook endpoint
   - Copy the **Signing secret** (starts with `whsec_...`)

3. **Configure the deployment**:
   - Store the Stripe test secret key and the webhook secret as versions of the `stripe-secret-key` and `stripe-webhook-secret` secrets in Google Secret Manager, and set `stripe_publishable_key` in the deployment settings (see `infrastructure/README.md`)
   - Terraform only creates the secrets (see `infrastructure/application/01_secrets.tf`)
   - Cloud functions automatically load secrets from Secret Manager (see `infrastructure/application/06_cloud-functions.tf`)
   - Frontend environment variables are set via Terraform (see `infrastructure/application/07_edu.tf`)

#### Production Environment

**Note:** Production uses Terraform for configuration, not `.env` files.

1. **Switch to Live Mode** in Stripe Dashboard
2. **Create Webhook Endpoint**:
   - Go to Stripe Dashboard → **Developers → Webhooks**
   - Click **"+ Add endpoint"**
   - Enter your production webhook URL: `https://your-domain.com/api/webhooks/stripe`
   - Select the same events as staging:
     - `checkout.session.completed`
     - `checkout.session.expired`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `payment_intent.payment_failed`
     - `invoice.finalized`
     - `invoice.paid`
     - `invoice.overdue`
     - `invoice.voided`
     - `refund.updated`
     - `refund.failed`
   - Click **Add endpoint**

3. **Get Live Webhook Signing Secret**:
   - Copy the signing secret from your live webhook endpoint

4. **Configure the deployment**:
   - Store the live secret key (`sk_live_...`) and the webhook secret as new versions of `stripe-secret-key` and `stripe-webhook-secret` in Google Secret Manager
   - Set the live publishable key (`pk_live_...`) as `stripe_publishable_key` in the deployment settings and apply
   - Roll out the edu service and `call-node-function` (commands in `infrastructure/README.md`)

### 3. Docker Compose Configuration (Local Development Only)

The `docker-compose.yml` file automatically loads Stripe environment variables from your `.env` file for local development:

```yaml
frontend-nx:
  environment:
    STRIPE_SECRET_KEY: ${STRIPE_SECRET_KEY:-}
    STRIPE_WEBHOOK_SECRET: ${STRIPE_WEBHOOK_SECRET:-}
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: ${STRIPE_PUBLISHABLE_KEY:-}

node_functions:
  environment:
    STRIPE_SECRET_KEY: ${STRIPE_SECRET_KEY:-}
    STRIPE_WEBHOOK_SECRET: ${STRIPE_WEBHOOK_SECRET:-}
```

**Note:** This configuration is only for local development. Staging and production environments use Terraform (see below).

### 4. Terraform Configuration (Staging & Production)

Stripe secrets for staging and production are configured via Terraform:

- **Secret definitions**: `infrastructure/application/01_secrets.tf`
  - Defines Google Secret Manager secrets for `stripe_secret_key` and `stripe_webhook_secret`
  - The values are added in Secret Manager, not through Terraform (see `infrastructure/README.md`)
  
- **Cloud function configuration**: `infrastructure/application/06_cloud-functions.tf`
  - Injects Stripe secrets into the `call_node_function` cloud function
  - Secrets are loaded from Secret Manager at runtime
  
- **Frontend configuration**: `infrastructure/application/07_edu.tf`
  - Sets `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` as an environment variable for the frontend service

To configure Stripe for staging/production:
1. Store the secret key and the webhook secret as versions of the
   `stripe-secret-key` and `stripe-webhook-secret` secrets in Secret Manager
2. Set `stripe_publishable_key` in the deployment settings (the
   `terraform-tfvars` secret) and apply
3. Roll out the edu service and `call-node-function`, which read the secrets
   when an instance starts

The commands are in `infrastructure/README.md` ("Setting and rotating a
secret", "Deployment settings").

## Webhook Events

### Supported Events

1. **`checkout.session.completed`**
   - Triggered when a payment is successfully completed
   - Updates enrollment: `paymentStatus = COMPLETED`, `status = CONFIRMED`
   - Stores payment details (amount, currency, session ID, payment intent ID)

2. **`checkout.session.expired`**
   - Triggered when a checkout session expires without payment
   - Updates enrollment: `paymentStatus = FAILED`

3. **`checkout.session.async_payment_succeeded`**
   - Delayed payment method (SEPA direct debit) settled
   - Course: enrollment confirmed. Job posting: invoice `ISSUED` -> `PAID`

4. **`checkout.session.async_payment_failed`**
   - Delayed payment failed after the fact
   - Job posting: taken offline (`DRAFT`), invoice `CANCELLED`, employer notified

5. **`payment_intent.payment_failed`**
   - Triggered when a payment attempt fails
   - Updates enrollment: `paymentStatus = FAILED`

6. **`invoice.finalized`**
   - Stripe has assigned the invoice its document number and rendered the PDF
   - Backfills `Invoice.stripeInvoiceNumber` / `stripeInvoicePdfUrl` /
     `stripeHostedInvoiceUrl`
   - For job postings, releases the confirmation mail with the PDF attached if
     it was not already sent at checkout time. Handled by
     `handleJobPostingInvoiceFinalized` in `lib/stripeJobPosting.ts`; the
     `send_pending_job_posting_mails` cron is the backstop when this event never
     arrives.

### Webhook Security

All webhook requests are verified using Stripe's signature verification:

```typescript
event = stripe.webhooks.constructEvent(
  rawBody,
  stripeSignature,
  webhookSecret
);
```

This ensures that webhook events are authentic and come from Stripe.

## Payment Flow

### 1. User Registration Flow

1. User fills out course registration form (including Formbricks survey)
2. User selects add-ons (if applicable)
3. Frontend calls `createStripeCheckout` mutation
4. Backend creates Stripe Checkout session with:
   - Base course price (if applicable)
   - Selected add-on prices
   - Metadata: `courseId`, `enrollmentId`, `formbricksResponseId`
5. User is redirected to Stripe Checkout
6. User completes payment
7. Stripe sends `checkout.session.completed` webhook
8. Webhook handler updates enrollment status

### 2. Payment Status Updates

- **Pending**: Enrollment created, payment not yet completed
- **Completed**: Payment successful, enrollment confirmed
- **Failed**: Payment failed or expired

## Testing

### Local Testing with Stripe CLI

1. **Start Stripe CLI listener**:
   ```bash
   stripe listen --forward-to localhost:5000/api/webhooks/stripe
   ```

2. **Trigger test events**:
   ```bash
   # Simulate successful payment
   stripe trigger checkout.session.completed
   
   # Simulate expired session
   stripe trigger checkout.session.expired
   
   # Simulate failed payment
   stripe trigger payment_intent.payment_failed
   ```

3. **View webhook logs**:
   ```bash
   stripe logs tail
   ```

### Test Cards

Use Stripe test cards for testing:

- **Success**: `4242 4242 4242 4242`
- **Decline**: `4000 0000 0000 0002`
- **Requires authentication**: `4000 0025 0000 3155`

See [Stripe Testing Documentation](https://stripe.com/docs/testing) for more test cards.

## Troubleshooting

### Webhook Not Receiving Events

1. **Check webhook endpoint URL** is correct and publicly accessible
2. **Verify webhook secret** matches the one in Stripe Dashboard
3. **Check webhook logs** in Stripe Dashboard → Developers → Webhooks → [Your endpoint] → Logs
4. **For local development**: Ensure Stripe CLI is running and forwarding correctly

### Payment Status Not Updating

1. **Check webhook handler logs** for errors
2. **Verify enrollment ID** is present in checkout session metadata
3. **Check GraphQL mutation** is executing successfully
4. **Verify Hasura permissions** allow enrollment updates

### Stripe CLI Connection Issues

1. **Re-authenticate**: `stripe login`
2. **Check Stripe CLI version**: `stripe --version`
3. **Restart listener**: Stop and restart `stripe listen`

## Security Considerations

1. **Never commit secrets**: 
   - Local development: Stripe keys are in `.env` (gitignored)
   - Staging/Production: Stripe keys are stored in Google Secret Manager via Terraform
2. **Use test keys for development**: Never use live keys in development or staging
3. **Webhook signature verification**: Always verify webhook signatures to ensure events are from Stripe
4. **HTTPS required**: Production webhooks must use HTTPS (enforced by Stripe)
5. **Secret rotation**: Rotate webhook secrets if compromised
6. **Environment separation**: Use separate Stripe accounts or test/live modes for different environments

## Related Documentation

- [Stripe Checkout Documentation](https://stripe.com/docs/payments/checkout)
- [Stripe Webhooks Guide](https://stripe.com/docs/webhooks)
- [Stripe CLI Documentation](https://stripe.com/docs/stripe-cli)
- [Formbricks Integration](./FORMBRICKS_INTEGRATION.md) - For add-on pricing based on survey responses

## Environment Variables Reference

### Local Development (`.env` file)

| Variable | Description | Required | Example |
|----------|-------------|----------|---------|
| `STRIPE_SECRET_KEY` | Stripe API secret key (test mode) | Yes | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret | No* | `whsec_...` |
| `STRIPE_PUBLISHABLE_KEY` | Frontend publishable key (test mode) | Yes | `pk_test_...` |

\* Not required for local development when using Stripe CLI

### Staging & Production (Terraform/Secret Manager)

Stripe configuration for staging and production is managed via Terraform:
- Secrets are stored in Google Secret Manager
- Configured in `infrastructure/application/01_secrets.tf`
- Injected into services via `infrastructure/application/06_cloud-functions.tf` and `07_edu.tf`
- Set the values in Secret Manager (`infrastructure/README.md`), not in `.env` files
