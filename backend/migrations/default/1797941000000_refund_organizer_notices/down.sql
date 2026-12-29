-- Only the defaults up.sql seeded. Course templates organizers made later keep the types alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate"
WHERE "type" IN ('CREDIT_NOTE_FAILED_ORGANIZER', 'TICKET_HOLDER_DELETED_ORGANIZER') AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" IN ('CREDIT_NOTE_FAILED_ORGANIZER', 'TICKET_HOLDER_DELETED_ORGANIZER');
