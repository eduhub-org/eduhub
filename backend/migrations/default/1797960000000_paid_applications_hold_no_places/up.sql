-- Applying and paying in one step (ADR 0015, issue #2361). On a course with application and
-- payment only accepted people count towards places and Option Capacity: undecided applications and
-- open checkouts hold nothing. Direct registration counts as before.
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
      AND NOT (e."status" IN ('APPLIED', 'WAITLIST') AND EXISTS (
        SELECT 1 FROM "public"."Course" c
        WHERE c."id" = e."courseId" AND c."registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT'
      ))
      AND NOT e."isTest"
  )::integer + (
    SELECT count(*)
    FROM "public"."CourseEnrollmentTicketAddon" a
    JOIN "public"."CourseEnrollment" e ON e."id" = a."courseEnrollmentId" AND e."orderId" = a."orderId"
    JOIN "public"."Order" o ON o."id" = a."orderId"
    WHERE a."ticketOptionId" = option_row."id"
      AND o."status" = 'COMPLETED'
      AND e."status" NOT IN ('CANCELLED', 'ABORTED', 'REJECTED', 'EXPIRED')
      AND NOT (e."status" IN ('APPLIED', 'WAITLIST') AND EXISTS (
        SELECT 1 FROM "public"."Course" c
        WHERE c."id" = e."courseId" AND c."registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT'
      ))
      AND NOT e."isTest"
  )::integer;
$$;
COMMENT ON FUNCTION "public"."ticket_option_sold_count"("public"."TicketOption") IS
  E'Tickets and add-ons of this option in completed Orders that still hold their place. Undecided applications with payment hold none.';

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
      AND NOT EXISTS (
        SELECT 1 FROM "public"."Course" c
        WHERE c."id" = e."courseId" AND c."registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT'
      )
      AND NOT e."isTest"
  )::integer + (
    SELECT count(*)
    FROM "public"."CourseEnrollmentTicketAddon" a
    JOIN "public"."CourseEnrollment" e ON e."id" = a."courseEnrollmentId" AND e."orderId" = a."orderId"
    JOIN "public"."Order" o ON o."id" = a."orderId"
    WHERE a."ticketOptionId" = option_row."id"
      AND o."status" = 'OPEN'
      AND o."expiresAt" > now()
      AND NOT EXISTS (
        SELECT 1 FROM "public"."Course" c
        WHERE c."id" = e."courseId" AND c."registrationType" = 'APPROVAL_WITH_INPUT_AND_PAYMENT'
      )
      AND NOT e."isTest"
  )::integer;
$$;
COMMENT ON FUNCTION "public"."ticket_option_in_checkout_count"("public"."TicketOption") IS
  E'Tickets and add-ons of this option in Orders whose checkout is still open. Checkouts of applications with payment hold no place.';

-- Someone who left the checkout unpaid is APPLIED, but has not applied. The organizers' lists,
-- counts, bulk actions and exports leave these rows out. An application without an Order (made
-- without payment) is a real one. Direct registration keeps showing its open checkouts.
CREATE OR REPLACE FUNCTION "public"."course_enrollment_is_unpaid_application"(enrollment_row "public"."CourseEnrollment")
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT enrollment_row."status" = 'APPLIED'
    AND EXISTS (
      SELECT 1 FROM "public"."Order" o
      WHERE o."id" = enrollment_row."orderId" AND o."status" <> 'COMPLETED'
    )
    AND EXISTS (
      SELECT 1 FROM "public"."Course" c
      WHERE c."id" = enrollment_row."courseId" AND c."registrationType" LIKE 'APPROVAL%'
    );
$$;
COMMENT ON FUNCTION "public"."course_enrollment_is_unpaid_application"("public"."CourseEnrollment") IS
  E'Whether this is the unfinished checkout of an application with payment, and so no application yet.';
