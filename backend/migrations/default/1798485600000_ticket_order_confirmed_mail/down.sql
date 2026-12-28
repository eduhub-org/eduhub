DROP INDEX IF EXISTS "public"."MailLog_ticket_order_confirmed_unique";

-- Only the default up.sql seeded. Course templates organizers made later keep the type alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate" WHERE "type" = 'TICKET_ORDER_CONFIRMED' AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" = 'TICKET_ORDER_CONFIRMED';
