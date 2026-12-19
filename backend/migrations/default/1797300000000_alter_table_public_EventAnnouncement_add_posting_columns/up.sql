-- Posting approved Event Announcements to the News Channel (#2349, parent
-- #2343). The daily runEventAnnouncements cron and the decideEventAnnouncement
-- action post an APPROVED (or earlier FAILED) announcement as the News bot and
-- move it to POSTED or FAILED. Corrections (#2350) reply to matrixEventId and
-- compare the Event's current facts with postedFacts.

ALTER TABLE "public"."EventAnnouncement"
  ADD COLUMN "matrixEventId" text        NULL,
  ADD COLUMN "postedAt"      timestamptz NULL,
  ADD COLUMN "postedFacts"   jsonb       NULL,
  ADD COLUMN "postError"     text        NULL,
  -- A posted announcement always knows its Matrix event, so it can be replied to.
  ADD CONSTRAINT "EventAnnouncement_posted_check" CHECK ("status" <> 'POSTED' OR ("matrixEventId" IS NOT NULL AND "postedAt" IS NOT NULL));

COMMENT ON COLUMN "public"."EventAnnouncement"."matrixEventId" IS E'The Matrix event ID of the posted announcement; corrections and notices reply to it in its thread.';
COMMENT ON COLUMN "public"."EventAnnouncement"."postedAt" IS E'When the announcement was posted in the News Channel.';
COMMENT ON COLUMN "public"."EventAnnouncement"."postedFacts" IS E'The facts as posted: {"firstSessionStart", "firstSessionEnd", "places"} of the First Session. Corrections compare them with the Event''s current data.';
COMMENT ON COLUMN "public"."EventAnnouncement"."postError" IS E'Why the last posting attempt failed (status FAILED); cleared once it is posted.';
