-- Add-ons of a Ticket (ADR 0010, issue #2335): each add-on a person bought
-- with their Ticket, with its price and VAT at purchase. A row belongs to the
-- Order it was bought through, so a later Order of the same enrollment (after
-- an expired checkout, or a new purchase after a cancellation) never takes
-- over the add-ons of an earlier one.

CREATE TABLE "public"."CourseEnrollmentTicketAddon" (
  "id"                 serial       NOT NULL,
  "courseEnrollmentId" integer      NOT NULL,
  "orderId"            integer      NOT NULL,
  "ticketOptionId"     integer      NOT NULL,
  "priceAtPurchase"    integer      NOT NULL,
  "vatRateAtPurchase"  numeric(5, 2) NOT NULL,
  "created_at"         timestamptz  NOT NULL DEFAULT now(),
  "updated_at"         timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "CourseEnrollmentTicketAddon_unique" UNIQUE ("courseEnrollmentId", "orderId", "ticketOptionId"),
  CONSTRAINT "CourseEnrollmentTicketAddon_priceAtPurchase_check" CHECK ("priceAtPurchase" >= 0)
);
COMMENT ON TABLE "public"."CourseEnrollmentTicketAddon" IS E'An Add-on bought with a Ticket (ADR 0010), in the Order it was bought through.';
COMMENT ON COLUMN "public"."CourseEnrollmentTicketAddon"."priceAtPurchase" IS E'Price of the add-on when bought, cents, gross.';
COMMENT ON COLUMN "public"."CourseEnrollmentTicketAddon"."vatRateAtPurchase" IS E'VAT rate of the add-on when bought, percent; 0 = exempt.';

ALTER TABLE "public"."CourseEnrollmentTicketAddon"
  ADD CONSTRAINT "CourseEnrollmentTicketAddon_courseEnrollmentId_fkey"
  FOREIGN KEY ("courseEnrollmentId") REFERENCES "public"."CourseEnrollment"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;
ALTER TABLE "public"."CourseEnrollmentTicketAddon"
  ADD CONSTRAINT "CourseEnrollmentTicketAddon_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id")
  ON UPDATE RESTRICT ON DELETE CASCADE;
-- NO ACTION like CourseEnrollment.ticketOptionId: a sold add-on cannot be
-- deleted (only hidden), but deleting the whole course cascades through both.
ALTER TABLE "public"."CourseEnrollmentTicketAddon"
  ADD CONSTRAINT "CourseEnrollmentTicketAddon_ticketOptionId_fkey"
  FOREIGN KEY ("ticketOptionId") REFERENCES "public"."TicketOption"("id")
  ON UPDATE RESTRICT ON DELETE NO ACTION;

CREATE INDEX "CourseEnrollmentTicketAddon_orderId_idx" ON "public"."CourseEnrollmentTicketAddon" ("orderId");
CREATE INDEX "CourseEnrollmentTicketAddon_ticketOptionId_idx" ON "public"."CourseEnrollmentTicketAddon" ("ticketOptionId");

CREATE TRIGGER "set_public_CourseEnrollmentTicketAddon_updated_at"
BEFORE UPDATE ON "public"."CourseEnrollmentTicketAddon"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();

-- The counts of an option now cover add-ons too: an add-on row holds its
-- place while its enrollment is still bought through the row's Order.
CREATE OR REPLACE FUNCTION "public"."ticket_option_sold_count"(option_row "public"."TicketOption")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT (
    SELECT count(*)
    FROM "public"."CourseEnrollment" e
    JOIN "public"."Order" o ON o."id" = e."orderId"
    WHERE e."ticketOptionId" = option_row."id"
      AND o."status" = 'COMPLETED'
      AND e."status" NOT IN ('CANCELLED', 'ABORTED', 'REJECTED', 'EXPIRED')
      AND NOT e."isTest"
  )::integer + (
    SELECT count(*)
    FROM "public"."CourseEnrollmentTicketAddon" a
    JOIN "public"."CourseEnrollment" e ON e."id" = a."courseEnrollmentId" AND e."orderId" = a."orderId"
    JOIN "public"."Order" o ON o."id" = a."orderId"
    WHERE a."ticketOptionId" = option_row."id"
      AND o."status" = 'COMPLETED'
      AND e."status" NOT IN ('CANCELLED', 'ABORTED', 'REJECTED', 'EXPIRED')
      AND NOT e."isTest"
  )::integer;
$$;
COMMENT ON FUNCTION "public"."ticket_option_sold_count"("public"."TicketOption") IS
  E'Tickets and add-ons of this option in completed Orders that still hold their place.';

CREATE OR REPLACE FUNCTION "public"."ticket_option_in_checkout_count"(option_row "public"."TicketOption")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT (
    SELECT count(*)
    FROM "public"."CourseEnrollment" e
    JOIN "public"."Order" o ON o."id" = e."orderId"
    WHERE e."ticketOptionId" = option_row."id"
      AND o."status" = 'OPEN'
      AND o."expiresAt" > now()
      AND NOT e."isTest"
  )::integer + (
    SELECT count(*)
    FROM "public"."CourseEnrollmentTicketAddon" a
    JOIN "public"."CourseEnrollment" e ON e."id" = a."courseEnrollmentId" AND e."orderId" = a."orderId"
    JOIN "public"."Order" o ON o."id" = a."orderId"
    WHERE a."ticketOptionId" = option_row."id"
      AND o."status" = 'OPEN'
      AND o."expiresAt" > now()
      AND NOT e."isTest"
  )::integer;
$$;
COMMENT ON FUNCTION "public"."ticket_option_in_checkout_count"("public"."TicketOption") IS
  E'Tickets and add-ons of this option in Orders whose checkout is still open.';
