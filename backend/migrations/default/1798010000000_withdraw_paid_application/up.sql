-- Withdrawing a paid application (ADR 0015, "Paid applications and refunds", issue #2366).

-- 1. The organizers see that the applicant ended the application, not one of them.
ALTER TABLE "public"."CourseEnrollment" ADD COLUMN "withdrawnAt" timestamptz;
COMMENT ON COLUMN "public"."CourseEnrollment"."withdrawnAt" IS
  E'When the applicant withdrew their application with payment themselves. Null when an organizer cancelled, and once the status is no longer CANCELLED. Written by the node functions only.';

-- Whoever applies again or is added by hand has not withdrawn any more; a later cancellation is
-- somebody else's or of another kind.
CREATE FUNCTION "public"."course_enrollment_clear_withdrawn_at"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."withdrawnAt" := NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "course_enrollment_clear_withdrawn_at"
BEFORE UPDATE ON "public"."CourseEnrollment"
FOR EACH ROW
WHEN (OLD."withdrawnAt" IS NOT NULL AND NEW."status" IS DISTINCT FROM 'CANCELLED')
EXECUTE FUNCTION "public"."course_enrollment_clear_withdrawn_at"();

-- 2. Someone who withdrew can apply again with the same enrollment, which then belongs to a new
-- Order. The first Order's invoice stays PAID when its refund failed, and it still names the
-- enrollment: only an invoice of the current Order, or one without an Order (a registration without
-- a Ticket), says that this enrollment is paid.
CREATE OR REPLACE FUNCTION "public"."course_enrollment_is_paid"(enrollment_row "public"."CourseEnrollment")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM "public"."Invoice"
    WHERE "courseEnrollmentId" = enrollment_row."id" AND status = 'PAID'
      AND ("orderId" IS NULL OR "orderId" = enrollment_row."orderId")
  ) OR (
    enrollment_row."orderId" IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "public"."Invoice"
      WHERE "orderId" = enrollment_row."orderId" AND status IN ('PAID', 'ISSUED')
    )
    AND (
      COALESCE(enrollment_row."priceAtPurchase", 0) > 0
      OR EXISTS (
        SELECT 1 FROM "public"."CourseEnrollmentTicketAddon" a
        WHERE a."courseEnrollmentId" = enrollment_row."id"
          AND a."orderId" = enrollment_row."orderId"
          AND a."priceAtPurchase" > 0
      )
    )
  );
$$;
