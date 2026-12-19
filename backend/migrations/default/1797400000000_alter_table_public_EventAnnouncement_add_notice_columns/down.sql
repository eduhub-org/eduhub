ALTER TABLE "public"."EventAnnouncement"
  DROP CONSTRAINT "EventAnnouncement_cancellation_check",
  DROP COLUMN "cancellationNoticePostedAt",
  DROP COLUMN "cancellationNoticeMatrixEventId",
  DROP COLUMN "unpublishedNotifiedAt";
