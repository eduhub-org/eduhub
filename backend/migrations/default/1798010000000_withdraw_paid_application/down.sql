CREATE OR REPLACE FUNCTION "public"."course_enrollment_is_paid"(enrollment_row "public"."CourseEnrollment")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM "public"."Invoice"
    WHERE "courseEnrollmentId" = enrollment_row."id" AND status = 'PAID'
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

DROP TRIGGER "course_enrollment_clear_withdrawn_at" ON "public"."CourseEnrollment";
DROP FUNCTION "public"."course_enrollment_clear_withdrawn_at"();
ALTER TABLE "public"."CourseEnrollment" DROP COLUMN "withdrawnAt";
