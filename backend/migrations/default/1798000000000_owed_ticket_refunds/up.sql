-- Ending an application whose direct debit is still being collected (ADR 0015, "Paid applications
-- and refunds", issue #2365). The decline takes effect at once; Stripe can only refund once the
-- money is in. Until then the refund is kept as a Refund row with status OWED, tied to the Order it
-- was paid with, so it survives a new application (which overwrites the Order and price on the
-- enrollment) and the deletion of the person's data. An accepted person cancelled without a refund
-- has no such row.
INSERT INTO "public"."RefundStatus" ("value", "comment") VALUES
  ('OWED', 'The direct debit is not collected yet: refunded once the money is in, dropped if the debit bounces');

-- What the Ticket was bought as, for the VAT split of the credit note.
ALTER TABLE "public"."Refund" ADD COLUMN "ticketParts" jsonb;
COMMENT ON COLUMN "public"."Refund"."ticketParts" IS
  E'What the refunded Ticket was bought as, [{ name, price, vatRate }] in gross cents and percent: a new application overwrites it on the enrollment. Null when a whole Order is refunded.';

-- An owed refund settles a paid application like one under way.
CREATE OR REPLACE FUNCTION "public"."course_enrollment_guard_paid_application"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session json;
BEGIN
  session := NULLIF(current_setting('hasura.user', true), '')::json;

  IF session IS NULL OR (
    session ->> 'x-hasura-role' = 'admin'
    AND (session ->> 'x-hasura-user-id' IS NULL OR session ->> 'x-hasura-refunds-ticket' = 'true')
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW."status" <> 'REJECTED' AND NOT (
    OLD."status" IN ('APPLIED', 'WAITLIST', 'INVITED')
    AND NEW."status" IN ('CANCELLED', 'ABORTED', 'EXPIRED')
  ) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "public"."Order" o
    JOIN "public"."Course" c ON c."id" = OLD."courseId"
    WHERE o."id" = OLD."orderId"
      AND (
        o."status" = 'COMPLETED'
        OR (o."status" = 'OPEN' AND c."registrationType" LIKE 'APPROVAL%')
      )
      -- What the Ticket cost: its tier and the add-ons of the same Order.
      AND (
        COALESCE(OLD."priceAtPurchase", 0) > 0
        OR EXISTS (
          SELECT 1 FROM "public"."CourseEnrollmentTicketAddon" a
          WHERE a."courseEnrollmentId" = OLD."id" AND a."orderId" = o."id" AND a."priceAtPurchase" > 0
        )
      )
      -- Paid back already, owed once the debit is collected, or settled with a credit note.
      AND NOT EXISTS (
        SELECT 1 FROM "public"."Refund" r
        WHERE r."courseEnrollmentId" = OLD."id" AND r."orderId" = o."id"
          AND (r."status" IN ('OWED', 'PENDING', 'SUCCEEDED') OR r."stripeCreditNoteId" IS NOT NULL)
      )
  ) THEN
    RAISE EXCEPTION 'A paid application is only declined or cancelled together with its refund'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  RETURN NEW;
END;
$$;
