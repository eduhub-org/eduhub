DROP FUNCTION IF EXISTS "public"."course_enrollment_buyer_email"("public"."CourseEnrollment");
DROP FUNCTION IF EXISTS "public"."course_enrollment_buyer_name"("public"."CourseEnrollment");

DELETE FROM "public"."MailTemplate" WHERE "type" = 'TICKET_BOUGHT_FOR_YOU';
DELETE FROM "public"."MailTemplateType" WHERE "value" = 'TICKET_BOUGHT_FOR_YOU';
