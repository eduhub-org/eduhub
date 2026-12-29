ALTER TABLE "public"."EventAnnouncement"
  DROP CONSTRAINT "EventAnnouncement_posted_check",
  DROP COLUMN "postError",
  DROP COLUMN "postedFacts",
  DROP COLUMN "postedAt",
  DROP COLUMN "matrixEventId";
