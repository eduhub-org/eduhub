-- Approving and rejecting Announcement Drafts (#2348, parent #2343). The
-- decideEventAnnouncement action records the first decision on a draft; the
-- daily runEventAnnouncements cron reminds the Approvers once and resets a
-- rejected draft when the Event's First Session moves.

ALTER TABLE "public"."EventAnnouncement"
  ADD COLUMN "editedIntro"     text        NULL,
  ADD COLUMN "decidedByUserId" uuid        NULL,
  ADD COLUMN "decidedAt"       timestamptz NULL,
  ADD COLUMN "reminderSentAt"  timestamptz NULL,
  ADD CONSTRAINT "EventAnnouncement_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "public"."User"("id") ON UPDATE CASCADE ON DELETE SET NULL,
  -- Every status after DRAFTED comes from a decision.
  ADD CONSTRAINT "EventAnnouncement_decided_check" CHECK ("status" = 'DRAFTED' OR "decidedAt" IS NOT NULL);

CREATE INDEX "EventAnnouncement_decidedByUserId_idx" ON "public"."EventAnnouncement" ("decidedByUserId");

COMMENT ON COLUMN "public"."EventAnnouncement"."editedIntro" IS E'The intro as the Approver edited it; NULL means the generated intro is used.';
COMMENT ON COLUMN "public"."EventAnnouncement"."decidedByUserId" IS E'The Approver (an admin) who approved or rejected the draft.';
COMMENT ON COLUMN "public"."EventAnnouncement"."decidedAt" IS E'When the draft was approved or rejected; NULL while it is undecided.';
COMMENT ON COLUMN "public"."EventAnnouncement"."reminderSentAt" IS E'When the Approvers were reminded of the undecided draft; they are reminded once.';
