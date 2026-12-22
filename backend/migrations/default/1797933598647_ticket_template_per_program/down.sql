DROP TRIGGER IF EXISTS "course_copy_ticket_template" ON "public"."Course";
DROP FUNCTION IF EXISTS "public"."course_copy_ticket_template"();
DROP FUNCTION IF EXISTS "public"."copy_program_ticket_template"(integer, integer);
DROP FUNCTION IF EXISTS "public"."ticket_remap_option_ids"(jsonb, jsonb);

-- Templates have no course; courses keep the Tickets copied from them.
DELETE FROM "public"."Ticket" WHERE "programId" IS NOT NULL;

ALTER TABLE "public"."Ticket"
  DROP CONSTRAINT IF EXISTS "Ticket_one_owner_check",
  DROP CONSTRAINT IF EXISTS "Ticket_programId_key",
  DROP CONSTRAINT IF EXISTS "Ticket_programId_fkey",
  DROP COLUMN IF EXISTS "programId",
  ALTER COLUMN "courseId" SET NOT NULL;
COMMENT ON TABLE "public"."Ticket" IS E'A course''s Ticket: its tiers, add-ons and questions (ADR 0010). At most one per course.';
