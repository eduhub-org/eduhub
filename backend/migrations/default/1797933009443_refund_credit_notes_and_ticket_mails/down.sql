-- Only the defaults up.sql seeded. Course templates organizers made later keep the types alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate"
WHERE "type" IN ('REFUND_FAILED_ORGANIZER', 'TICKET_CANCELLED_BUYER_NOTICE', 'TICKET_PAYMENT_FAILED') AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" IN ('REFUND_FAILED_ORGANIZER', 'TICKET_CANCELLED_BUYER_NOTICE', 'TICKET_PAYMENT_FAILED');
ALTER TABLE "public"."Refund"
  DROP CONSTRAINT IF EXISTS "Refund_stripeCreditNoteId_key",
  DROP COLUMN IF EXISTS "creditNotePdfUrl",
  DROP COLUMN IF EXISTS "creditNoteNumber",
  DROP COLUMN IF EXISTS "stripeCreditNoteId";
COMMENT ON COLUMN "public"."Refund"."amount" IS E'Gross amount paid back, cents.';
