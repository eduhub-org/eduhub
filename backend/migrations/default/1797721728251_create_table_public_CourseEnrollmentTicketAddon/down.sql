CREATE OR REPLACE FUNCTION "public"."ticket_option_sold_count"(option_row "public"."TicketOption")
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

CREATE OR REPLACE FUNCTION "public"."ticket_option_in_checkout_count"(option_row "public"."TicketOption")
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

DROP TABLE IF EXISTS "public"."CourseEnrollmentTicketAddon";
