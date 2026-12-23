DROP FUNCTION IF EXISTS "public"."course_enrollment_buyer_email"("public"."CourseEnrollment");
DROP FUNCTION IF EXISTS "public"."course_enrollment_buyer_name"("public"."CourseEnrollment");

-- Only the defaults up.sql seeded. Course templates organizers made later keep the types alive,
-- so deleting a type they use fails rather than taking their templates with it.
DELETE FROM "public"."MailTemplate" WHERE "type" = 'TICKET_BOUGHT_FOR_YOU' AND "courseId" IS NULL;
DELETE FROM "public"."MailTemplateType" WHERE "value" = 'TICKET_BOUGHT_FOR_YOU';
