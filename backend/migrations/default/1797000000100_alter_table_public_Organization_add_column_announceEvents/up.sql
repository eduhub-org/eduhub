-- Event Announcements (ADR 0014): whether an organization's public Events are
-- announced in the News Channel. Off by default, so partner Events need an
-- editorial decision; on for opencampus.sh's own Events.
ALTER TABLE "public"."Organization"
  ADD COLUMN "announceEvents" boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN "public"."Organization"."announceEvents" IS E'Whether this organization''s public Events get Event Announcements in the News Channel.';

UPDATE "public"."Organization" SET "announceEvents" = true WHERE "name" = 'opencampus.sh';
