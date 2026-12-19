-- Event Announcements (#2343, ADR 0014): one row per Event and News Channel
-- room, created as an Announcement Draft by the daily runEventAnnouncements
-- cron seven days before the Event's First Session (#2347). Approving,
-- posting and corrections (#2348-#2350) add their columns to this row.

CREATE TABLE "public"."EventAnnouncementStatus" ("value" text NOT NULL, "comment" text NOT NULL, PRIMARY KEY ("value"));
INSERT INTO "public"."EventAnnouncementStatus" ("value", "comment") VALUES
  ('DRAFTED', 'Announcement Draft generated, waiting for an Approver'),
  ('APPROVED', 'An Approver approved the intro; posted when due'),
  ('REJECTED', 'An Approver rejected the draft; it returns only when the First Session moves'),
  ('POSTED', 'Posted in the News Channel'),
  ('FAILED', 'Posting failed');

CREATE TABLE "public"."EventAnnouncement" (
  "id"                serial      NOT NULL,
  "courseId"          integer     NOT NULL,
  "roomId"            text        NOT NULL,
  "status"            text        NOT NULL DEFAULT 'DRAFTED',
  "generatedIntro"    text        NOT NULL,
  "firstSessionStart" timestamptz NOT NULL,
  "created_at"        timestamptz NOT NULL DEFAULT now(),
  "updated_at"        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "EventAnnouncement_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "public"."Course"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "EventAnnouncement_status_fkey" FOREIGN KEY ("status") REFERENCES "public"."EventAnnouncementStatus"("value") ON UPDATE CASCADE ON DELETE RESTRICT,
  -- At most one announcement per Event and News Channel room.
  CONSTRAINT "EventAnnouncement_courseId_roomId_key" UNIQUE ("courseId", "roomId")
);
COMMENT ON TABLE "public"."EventAnnouncement" IS E'Event Announcements: one per Event (Course) and News Channel room (ADR 0014).';
COMMENT ON COLUMN "public"."EventAnnouncement"."roomId" IS E'Matrix room ID of the News Channel (AppSettings.newsChannelRoomId when the draft was made).';
COMMENT ON COLUMN "public"."EventAnnouncement"."generatedIntro" IS E'The 2-3 sentence intro written by the language model.';
COMMENT ON COLUMN "public"."EventAnnouncement"."firstSessionStart" IS E'Start of the First Session the draft was made for; a rejected draft returns when it moves.';

CREATE TRIGGER "set_public_EventAnnouncement_updated_at"
BEFORE UPDATE ON "public"."EventAnnouncement"
FOR EACH ROW
EXECUTE PROCEDURE "public"."set_current_timestamp_updated_at"();
