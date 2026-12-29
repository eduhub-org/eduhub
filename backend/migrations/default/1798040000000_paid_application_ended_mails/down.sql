-- Only the defaults up.sql seeded. Course templates organizers made later keep the types alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate"
WHERE "type" IN ('APPLICATION_DECLINED_PAID', 'APPLICATION_WITHDRAWN_PAID') AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" IN ('APPLICATION_DECLINED_PAID', 'APPLICATION_WITHDRAWN_PAID');
