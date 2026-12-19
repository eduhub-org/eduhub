-- Refunding one Ticket (issue #2338): an organizer cancels or declines a paid
-- Ticket and EduHub refunds exactly that Ticket's amount as a partial refund of
-- its Order's payment. Each refund is a row here, tied to the Order, the
-- Ticket (enrollment) it pays back and the Order's invoice.

CREATE TABLE "public"."RefundStatus" (
  "value"   text NOT NULL,
  "comment" text NOT NULL,
  PRIMARY KEY ("value")
);
COMMENT ON TABLE "public"."RefundStatus" IS E'Where a refund stands in Stripe.';
INSERT INTO "public"."RefundStatus" ("value", "comment") VALUES
  ('REQUESTED', 'Written before Stripe was asked; stays so only if the request did not get through'),
  ('PENDING', 'Stripe accepted the refund and has not finished it yet'),
  ('SUCCEEDED', 'The money is on its way back to the buyer'),
  ('FAILED', 'Stripe refused or could not complete the refund');

CREATE TABLE "public"."Refund" (
  "id"                 serial      NOT NULL,
  "orderId"            integer     NOT NULL,
  "courseEnrollmentId" integer,
  "invoiceId"          integer,
  "amount"             integer     NOT NULL,
  "currency"           text        NOT NULL DEFAULT 'EUR',
  "status"             text        NOT NULL DEFAULT 'REQUESTED',
  "stripeRefundId"     text,
  "failureMessage"     text,
  "createdById"        uuid,
  "created_at"         timestamptz NOT NULL DEFAULT now(),
  "updated_at"         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "Refund_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "Refund_stripeRefundId_key" UNIQUE ("stripeRefundId"),
  -- One refund per Ticket and purchase: a retry reuses the row (and its Stripe
  -- idempotency key) instead of paying back twice.
  CONSTRAINT "Refund_courseEnrollmentId_orderId_key" UNIQUE ("courseEnrollmentId", "orderId")
);
COMMENT ON TABLE "public"."Refund" IS E'Money paid back from an Order''s payment through Stripe (issue #2338).';
COMMENT ON COLUMN "public"."Refund"."courseEnrollmentId" IS E'The Ticket paid back; null when the whole Order is (a checkout paid after its Order was released).';
COMMENT ON COLUMN "public"."Refund"."invoiceId" IS E'The Order''s invoice the refund is recorded on; null when the Order has none.';
COMMENT ON COLUMN "public"."Refund"."amount" IS E'Gross amount paid back, cents.';
COMMENT ON COLUMN "public"."Refund"."createdById" IS E'The organizer who cancelled or declined the Ticket; null for refunds EduHub issued on its own.';

ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_courseEnrollmentId_fkey"
  FOREIGN KEY ("courseEnrollmentId") REFERENCES "public"."CourseEnrollment"("id")
  ON UPDATE RESTRICT ON DELETE SET NULL;
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id")
  ON UPDATE RESTRICT ON DELETE SET NULL;
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_status_fkey"
  FOREIGN KEY ("status") REFERENCES "public"."RefundStatus"("value")
  ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "public"."User"("id")
  ON UPDATE RESTRICT ON DELETE SET NULL;

CREATE INDEX "Refund_orderId_idx" ON "public"."Refund" ("orderId");
CREATE INDEX "Refund_invoiceId_idx" ON "public"."Refund" ("invoiceId");

CREATE TRIGGER "set_public_Refund_updated_at"
BEFORE UPDATE ON "public"."Refund"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();
