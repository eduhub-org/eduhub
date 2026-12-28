-- Only the default up.sql seeded. Course templates organizers made later keep the type alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate" WHERE "type" = 'UNDECIDED_APPLICATIONS_REMINDER' AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" = 'UNDECIDED_APPLICATIONS_REMINDER';
