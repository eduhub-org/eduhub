-- Corrections and unpublished-event notices (#2350, parent #2343). The daily
-- runEventAnnouncements cron emails the Approvers once when a posted Event is
-- unpublished; the postEventAnnouncementCancellation action posts the
-- cancellation notice in the announcement's thread, once. Announcement
-- Corrections need no column: they update postedFacts.

ALTER TABLE "public"."EventAnnouncement"
  ADD COLUMN "unpublishedNotifiedAt"      timestamptz NULL,
  ADD COLUMN "cancellationNoticeMatrixEventId"  text        NULL,
  ADD COLUMN "cancellationNoticePostedAt" timestamptz NULL,
  -- Only a posted announcement has a thread to reply in.
  ADD CONSTRAINT "EventAnnouncement_cancellation_check" CHECK (
    "cancellationNoticeMatrixEventId" IS NULL
    OR ("status" = 'POSTED' AND "cancellationNoticePostedAt" IS NOT NULL)
  );

COMMENT ON COLUMN "public"."EventAnnouncement"."unpublishedNotifiedAt" IS E'When the Approvers were emailed that the posted Event was unpublished; they are told once.';
COMMENT ON COLUMN "public"."EventAnnouncement"."cancellationNoticeMatrixEventId" IS E'The Matrix event ID of the cancellation notice posted in the announcement''s thread; it is posted once.';
COMMENT ON COLUMN "public"."EventAnnouncement"."cancellationNoticePostedAt" IS E'When the cancellation notice was posted.';
