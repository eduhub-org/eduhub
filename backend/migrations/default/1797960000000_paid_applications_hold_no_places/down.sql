DROP FUNCTION IF EXISTS "public"."course_enrollment_is_unpaid_application"("public"."CourseEnrollment");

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
