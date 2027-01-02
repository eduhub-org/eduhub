-- Refunds still owed have no other status to go to: settle them before going back.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."Refund" WHERE "status" = 'OWED') THEN
    RAISE EXCEPTION 'Refunds are still owed: settle them before reverting';
  END IF;
END;
$$;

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
      -- Paid back already, or settled with a credit note.
      AND NOT EXISTS (
        SELECT 1 FROM "public"."Refund" r
        WHERE r."courseEnrollmentId" = OLD."id" AND r."orderId" = o."id"
          AND (r."status" IN ('PENDING', 'SUCCEEDED') OR r."stripeCreditNoteId" IS NOT NULL)
      )
  ) THEN
    RAISE EXCEPTION 'A paid application is only declined or cancelled together with its refund'
      USING ERRCODE = 'check_violation', HINT = 'enrollment_guard';
  END IF;

  RETURN NEW;
END;
$$;

ALTER TABLE "public"."Refund" DROP COLUMN "ticketParts";
DELETE FROM "public"."RefundStatus" WHERE "value" = 'OWED';
