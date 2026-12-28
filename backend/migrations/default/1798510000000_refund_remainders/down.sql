DROP TRIGGER "course_enrollment_keep_former_ticket" ON "public"."CourseEnrollment";
DROP FUNCTION "public"."course_enrollment_keep_former_ticket"();
ALTER TABLE "public"."Order" DROP COLUMN "formerTickets";

-- The remainders stay as records of money paid back; only without their Ticket do they fit the old
-- constraint.
UPDATE "public"."Refund" SET "courseEnrollmentId" = NULL WHERE "isRemainder";
ALTER TABLE "public"."Refund" DROP CONSTRAINT "Refund_courseEnrollmentId_orderId_key";
ALTER TABLE "public"."Refund"
  ADD CONSTRAINT "Refund_courseEnrollmentId_orderId_key" UNIQUE ("courseEnrollmentId", "orderId");
ALTER TABLE "public"."Refund" DROP COLUMN "isRemainder";
