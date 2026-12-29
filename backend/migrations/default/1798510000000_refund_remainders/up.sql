-- Whoever withdraws from the contract gets back everything they paid (issue #2358), also when a Ticket
-- of the Order was refunded in part before, or its person has bought again since.

-- 1. The rest of such a Ticket is a second Refund row. The constraint keeps its name: every
-- on_conflict refers to it.
ALTER TABLE "public"."Refund" ADD COLUMN "isRemainder" boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN "public"."Refund"."isRemainder" IS
  E'The rest of a Ticket that had been refunded only in part, or not at all, when the buyer withdrew from the contract.';
ALTER TABLE "public"."Refund" DROP CONSTRAINT "Refund_courseEnrollmentId_orderId_key";
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_courseEnrollmentId_orderId_key" UNIQUE ("courseEnrollmentId", "orderId", "isRemainder");

-- 2. Buying again overwrites the Order and the price on the enrollment, so the earlier Order keeps
-- what was bought there. In the database, so no way of moving an enrollment can miss it.
ALTER TABLE "public"."Order" ADD COLUMN "formerTickets" jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN "public"."Order"."formerTickets" IS
  E'Paid Tickets of this Order whose enrollment belongs to a later Order now: [{ enrollmentId, ticketParts }], ticketParts as in Refund. Written by the trigger course_enrollment_keep_former_ticket.';

CREATE FUNCTION "public"."course_enrollment_keep_former_ticket"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parts jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('name', p."name", 'price', p."price", 'vatRate', p."vatRate"))
  INTO parts
  FROM (
    SELECT COALESCE(t."name", '') AS "name", OLD."priceAtPurchase" AS "price", COALESCE(OLD."vatRateAtPurchase", 0) AS "vatRate"
    FROM (SELECT 1) AS one
    LEFT JOIN "public"."TicketOption" t ON t."id" = OLD."ticketOptionId"
    UNION ALL
    SELECT COALESCE(t."name", ''), a."priceAtPurchase", a."vatRateAtPurchase"
    FROM "public"."CourseEnrollmentTicketAddon" a
    LEFT JOIN "public"."TicketOption" t ON t."id" = a."ticketOptionId"
    WHERE a."courseEnrollmentId" = OLD."id" AND a."orderId" = OLD."orderId"
  ) p
  WHERE p."price" > 0;

  IF parts IS NOT NULL THEN
    UPDATE "public"."Order"
    SET "formerTickets" = "formerTickets" || jsonb_build_array(jsonb_build_object('enrollmentId', OLD."id", 'ticketParts', parts))
    WHERE "id" = OLD."orderId" AND "status" = 'COMPLETED';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER "course_enrollment_keep_former_ticket"
AFTER UPDATE OF "orderId" ON "public"."CourseEnrollment"
FOR EACH ROW
WHEN (OLD."orderId" IS NOT NULL AND OLD."orderId" IS DISTINCT FROM NEW."orderId")
EXECUTE FUNCTION "public"."course_enrollment_keep_former_ticket"();
