-- Buying a Ticket (ADR 0010, issue #2334): an Order is one checkout of one
-- buyer for one course. Each Ticket of it is a CourseEnrollment linked to the
-- Order, carrying the chosen tier with its price and VAT at purchase. Add-ons
-- (#2335), Ticket Questions (#2336) and several people per Order (#2337) hang
-- off the same Order and enrollments.

CREATE TABLE "public"."OrderStatus" (
  "value"   text NOT NULL,
  "comment" text NOT NULL,
  PRIMARY KEY ("value")
);
COMMENT ON TABLE "public"."OrderStatus" IS E'Where an Order stands in its checkout.';
INSERT INTO "public"."OrderStatus" ("value", "comment") VALUES
  ('OPEN', 'Checkout open: its Tickets hold their places until expiresAt'),
  ('COMPLETED', 'Checkout completed: its Tickets are sold'),
  ('EXPIRED', 'Checkout expired or was abandoned: its places are released'),
  ('FAILED', 'Checkout could not be created, or the payment failed: its places are released');

CREATE TABLE "public"."Order" (
  "id"                      serial      NOT NULL,
  "userId"                  uuid        NOT NULL,
  "courseId"                integer     NOT NULL,
  "status"                  text        NOT NULL DEFAULT 'OPEN',
  "stripeCheckoutSessionId" text,
  "expiresAt"               timestamptz NOT NULL,
  "returnUrl"               text,
  "created_at"              timestamptz NOT NULL DEFAULT now(),
  "updated_at"              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "Order_stripeCheckoutSessionId_key" UNIQUE ("stripeCheckoutSessionId")
);
COMMENT ON TABLE "public"."Order" IS E'One checkout of one buyer for one course (ADR 0010). Its Tickets are the CourseEnrollments with this orderId.';
COMMENT ON COLUMN "public"."Order"."userId" IS E'The buyer: who pays (their own Ticket is one of the Order''s enrollments when they take part).';
COMMENT ON COLUMN "public"."Order"."expiresAt" IS E'When the Stripe checkout ends: an OPEN Order holds its places only until then, even if the expiry event never arrives.';
COMMENT ON COLUMN "public"."Order"."returnUrl" IS E'Where the buyer came from, kept only when its origin is on the Program''s allowedReturnOrigins.';

ALTER TABLE "public"."Order"
  ADD CONSTRAINT "Order_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "public"."User"("id")
  ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE "public"."Order"
  ADD CONSTRAINT "Order_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id")
  ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "public"."Order"
  ADD CONSTRAINT "Order_status_fkey"
  FOREIGN KEY ("status") REFERENCES "public"."OrderStatus"("value")
  ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE INDEX "Order_userId_idx" ON "public"."Order" ("userId");
CREATE INDEX "Order_courseId_idx" ON "public"."Order" ("courseId");

CREATE TRIGGER "set_public_Order_updated_at"
BEFORE UPDATE ON "public"."Order"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();

-- The Ticket an enrollment was bought with. NO ACTION rather than RESTRICT
-- on the option: a sold option cannot be deleted (only hidden), but deleting
-- the whole course still cascades through both.
ALTER TABLE "public"."CourseEnrollment"
  ADD COLUMN "orderId" integer,
  ADD COLUMN "ticketOptionId" integer,
  ADD COLUMN "priceAtPurchase" integer,
  ADD COLUMN "vatRateAtPurchase" numeric(5, 2),
  ADD CONSTRAINT "CourseEnrollment_priceAtPurchase_check" CHECK ("priceAtPurchase" IS NULL OR "priceAtPurchase" >= 0);
COMMENT ON COLUMN "public"."CourseEnrollment"."orderId" IS E'The Order this Ticket was last bought through (ADR 0010).';
COMMENT ON COLUMN "public"."CourseEnrollment"."ticketOptionId" IS E'The Ticket Tier chosen.';
COMMENT ON COLUMN "public"."CourseEnrollment"."priceAtPurchase" IS E'Price of the chosen tier when bought, cents, gross.';
COMMENT ON COLUMN "public"."CourseEnrollment"."vatRateAtPurchase" IS E'VAT rate of the chosen tier when bought, percent; 0 = exempt.';

ALTER TABLE "public"."CourseEnrollment"
  ADD CONSTRAINT "CourseEnrollment_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id")
  ON UPDATE RESTRICT ON DELETE SET NULL;
ALTER TABLE "public"."CourseEnrollment"
  ADD CONSTRAINT "CourseEnrollment_ticketOptionId_fkey"
  FOREIGN KEY ("ticketOptionId") REFERENCES "public"."TicketOption"("id")
  ON UPDATE RESTRICT ON DELETE NO ACTION;

CREATE INDEX "CourseEnrollment_orderId_idx" ON "public"."CourseEnrollment" ("orderId");
CREATE INDEX "CourseEnrollment_ticketOptionId_idx" ON "public"."CourseEnrollment" ("ticketOptionId");

ALTER TABLE "public"."Invoice" ADD COLUMN "orderId" integer;
COMMENT ON COLUMN "public"."Invoice"."orderId" IS E'The Order this invoice bills (one invoice per Order).';
ALTER TABLE "public"."Invoice"
  ADD CONSTRAINT "Invoice_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id")
  ON UPDATE RESTRICT ON DELETE SET NULL;
CREATE INDEX "Invoice_orderId_idx" ON "public"."Invoice" ("orderId");

-- Stripe product and current price of a tier or add-on, kept by the
-- syncStripeTicketPrice event trigger.
ALTER TABLE "public"."TicketOption"
  ADD COLUMN "stripeProductId" text,
  ADD COLUMN "stripePriceId" text;

-- The buyer's return address after checkout is followed only to these
-- origins (prepares the "Buy ticket" widget, ADR 0010).
ALTER TABLE "public"."Program"
  ADD COLUMN "allowedReturnOrigins" text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN "public"."Program"."allowedReturnOrigins" IS E'Origins (e.g. https://example.org) a buyer may be sent back to after a Ticket checkout.';

-- Places of an option that count against its capacity (ADR 0010): paid
-- purchases and open checkouts. Read by the buying page and by buyTicket.
CREATE FUNCTION "public"."ticket_option_sold_count"(option_row "public"."TicketOption")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT count(*)::integer
  FROM "public"."CourseEnrollment" e
  JOIN "public"."Order" o ON o."id" = e."orderId"
  WHERE e."ticketOptionId" = option_row."id"
    AND o."status" = 'COMPLETED'
    AND e."status" NOT IN ('CANCELLED', 'ABORTED', 'REJECTED', 'EXPIRED')
    AND NOT e."isTest";
$$;
COMMENT ON FUNCTION "public"."ticket_option_sold_count"("public"."TicketOption") IS
  E'Tickets of this option in completed Orders that still hold their place.';

CREATE FUNCTION "public"."ticket_option_in_checkout_count"(option_row "public"."TicketOption")
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT count(*)::integer
  FROM "public"."CourseEnrollment" e
  JOIN "public"."Order" o ON o."id" = e."orderId"
  WHERE e."ticketOptionId" = option_row."id"
    AND o."status" = 'OPEN'
    AND o."expiresAt" > now()
    AND NOT e."isTest";
$$;
COMMENT ON FUNCTION "public"."ticket_option_in_checkout_count"("public"."TicketOption") IS
  E'Tickets of this option in Orders whose checkout is still open.';

-- A course that sells Tickets is joined by buying one (buyTicket, with the
-- admin secret), never by a participant confirming themselves: otherwise a
-- course with direct registration and a paid tier could be joined for free
-- through the ordinary enrollment insert. Organizers (instructors of the
-- course, org admins, admins) keep adding people as before, and accepting an
-- invitation is left to course_enrollment_guard_participant_changes.
CREATE FUNCTION "public"."course_enrollment_require_ticket_purchase"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session json;
  caller_role text;
  caller_id text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'CONFIRMED' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IN ('CONFIRMED', 'INVITED') THEN
    RETURN NEW;
  END IF;

  session := NULLIF(current_setting('hasura.user', true), '')::json;
  caller_role := session ->> 'x-hasura-role';
  caller_id := lower(session ->> 'x-hasura-user-id');

  IF caller_role IS NULL OR caller_role IN ('admin', 'org_admin') THEN
    RETURN NEW;
  END IF;
  IF caller_role = 'instructor' AND EXISTS (
    SELECT 1 FROM "public"."CourseInstructor"
    WHERE "courseId" = NEW."courseId" AND "userId"::text = caller_id
  ) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM "public"."Ticket" t
    JOIN "public"."TicketOption" o ON o."ticketId" = t."id"
    WHERE t."courseId" = NEW."courseId" AND o."kind" = 'TIER' AND NOT o."hidden"
  ) THEN
    RAISE EXCEPTION 'This course is joined by buying a Ticket'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;
  RETURN NEW;
END;
$$;
COMMENT ON FUNCTION "public"."course_enrollment_require_ticket_purchase"() IS
  E'Keeps participants from confirming themselves into a course that sells Tickets.';

CREATE TRIGGER "course_enrollment_require_ticket_purchase"
BEFORE INSERT OR UPDATE OF "status" ON "public"."CourseEnrollment"
FOR EACH ROW
EXECUTE PROCEDURE "public"."course_enrollment_require_ticket_purchase"();
