DROP INDEX IF EXISTS "public"."EventAnnouncement_decidedByUserId_idx";

ALTER TABLE "public"."EventAnnouncement"
  DROP CONSTRAINT "EventAnnouncement_decided_check",
  DROP COLUMN "reminderSentAt",
  DROP COLUMN "decidedAt",
  DROP COLUMN "decidedByUserId",
  DROP COLUMN "editedIntro";
