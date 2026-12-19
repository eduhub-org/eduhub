DROP TRIGGER IF EXISTS "course_enrollment_require_ticket_purchase" ON "public"."CourseEnrollment";
DROP FUNCTION IF EXISTS "public"."course_enrollment_require_ticket_purchase"();
DROP FUNCTION IF EXISTS "public"."ticket_option_in_checkout_count"("public"."TicketOption");
DROP FUNCTION IF EXISTS "public"."ticket_option_sold_count"("public"."TicketOption");
ALTER TABLE "public"."Program" DROP COLUMN IF EXISTS "allowedReturnOrigins";
ALTER TABLE "public"."TicketOption" DROP COLUMN IF EXISTS "stripePriceId";
ALTER TABLE "public"."TicketOption" DROP COLUMN IF EXISTS "stripeProductId";
ALTER TABLE "public"."Invoice" DROP COLUMN IF EXISTS "orderId";
ALTER TABLE "public"."CourseEnrollment"
  DROP COLUMN IF EXISTS "vatRateAtPurchase",
  DROP COLUMN IF EXISTS "priceAtPurchase",
  DROP COLUMN IF EXISTS "ticketOptionId",
  DROP COLUMN IF EXISTS "orderId";
DROP TABLE IF EXISTS "public"."Order";
DROP TABLE IF EXISTS "public"."OrderStatus";
