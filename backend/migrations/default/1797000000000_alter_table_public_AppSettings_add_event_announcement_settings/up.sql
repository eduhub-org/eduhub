-- Event Announcements (ADR 0014): where announcements go and who approves
-- them. An empty News Channel room means the feature is off.

-- Same shape check as isValidMatrixRoomId in the frontend: "!opaque:server",
-- or "!opaque" alone as in room version 12.
ALTER TABLE "public"."AppSettings"
  ADD COLUMN "newsChannelRoomId" text
    CONSTRAINT "AppSettings_newsChannelRoomId_format"
    CHECK ("newsChannelRoomId" ~ '^![^\s:#/?]+(:[^\s#/?]+)?$');

COMMENT ON COLUMN "public"."AppSettings"."newsChannelRoomId" IS E'Matrix room ID of the News Channel where Event Announcements are posted. NULL turns Event Announcements off.';

CREATE FUNCTION "public"."announcement_approver_emails_valid"(emails jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_typeof(emails) = 'array'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(emails) AS entry
      WHERE jsonb_typeof(entry) <> 'string'
         OR (entry #>> '{}') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    );
$$;

COMMENT ON FUNCTION "public"."announcement_approver_emails_valid"(jsonb) IS E'Whether a value is a JSON array of email address strings (check of AppSettings.announcementApproverEmails).';

ALTER TABLE "public"."AppSettings"
  ADD COLUMN "announcementApproverEmails" jsonb NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT "AppSettings_announcementApproverEmails_valid"
    CHECK ("public"."announcement_approver_emails_valid"("announcementApproverEmails"));

COMMENT ON COLUMN "public"."AppSettings"."announcementApproverEmails" IS E'Email addresses of the Approvers, who are told about new Announcement Drafts and decide on them (JSON array of strings).';
