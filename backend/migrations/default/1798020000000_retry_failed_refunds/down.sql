-- The organizers' mail as it was before, unless it was edited since.
UPDATE "public"."MailTemplateType"
SET "comment" = 'Mail to the organizers of a course when Stripe reports that a Ticket refund failed after accepting it'
WHERE "value" = 'REFUND_FAILED_ORGANIZER';
UPDATE "public"."MailTemplate"
SET "content" = regexp_replace(
  regexp_replace("content", '\[#if:RetryInEduHub\].*?\[/if:RetryInEduHub\]\[#if:SettleByHand\]<p>In EduHub lässt sich diese Erstattung nicht erneut versuchen\. (.*?)\[/if:SettleByHand\]', '<p>\1'),
  '\[#if:RetryInEduHub\].*?\[/if:RetryInEduHub\]\[#if:SettleByHand\]<p>This refund can''t be tried again in EduHub\. (.*?)\[/if:SettleByHand\]', '<p>\1'
)
WHERE "type" = 'REFUND_FAILED_ORGANIZER' AND "courseId" IS NULL;

DROP FUNCTION "public"."course_enrollment_refund_to_retry_amount"("public"."CourseEnrollment");
DROP FUNCTION "public"."course_enrollment_failed_refund_amount"("public"."CourseEnrollment");
DROP FUNCTION "public"."refund_has_failed"("public"."Refund");
ALTER TABLE "public"."Refund" DROP COLUMN "refusedCount";
