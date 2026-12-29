ALTER TABLE "public"."CourseEnrollment"
  DROP CONSTRAINT IF EXISTS "CourseEnrollment_ticketAnswers_check",
  DROP COLUMN IF EXISTS "ticketAnswers";
DROP TABLE IF EXISTS "public"."TicketQuestion";
DROP TABLE IF EXISTS "public"."TicketQuestionType";
