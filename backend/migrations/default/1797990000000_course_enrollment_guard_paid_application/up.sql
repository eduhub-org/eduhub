-- A paid application ends only together with its refund (ADR 0015, "Paid
-- applications and refunds", issue #2364). Organizers may write
-- "CourseEnrollment".status directly, and until they have accepted someone the
-- money goes back in full, so a status written by hand would keep it.
--
-- Nobody may set a paid Ticket to REJECTED, or end an undecided application in
-- any other way, except the cancelEnrollments action, which refunds: it writes
-- with the admin secret and says so in the session variable
-- x-hasura-refunds-ticket. A logged-in caller, admins included, cannot set that
-- variable, as Hasura takes theirs from the login token. EduHub's own code (the
-- Stripe webhook, erasing a person) writes without a user id and is let through.
--
-- An open checkout of an application counts as paid: the payment can still
-- arrive after the status was written, also once the course was switched to
-- applications without payment.
CREATE FUNCTION "public"."course_enrollment_guard_paid_application"()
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
COMMENT ON FUNCTION "public"."course_enrollment_guard_paid_application"() IS
  E'Refuses to decline a paid application, or to end an undecided one, without the refund that cancelEnrollments makes.';

CREATE TRIGGER "course_enrollment_guard_paid_application"
BEFORE UPDATE OF "status" ON "public"."CourseEnrollment"
FOR EACH ROW
WHEN (NEW."status" IS DISTINCT FROM OLD."status")
EXECUTE PROCEDURE "public"."course_enrollment_guard_paid_application"();
