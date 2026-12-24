ALTER TABLE "public"."AppSettings" DROP COLUMN "announcementApproverEmails";
DROP FUNCTION "public"."announcement_approver_emails_valid"(jsonb);
ALTER TABLE "public"."AppSettings" DROP COLUMN "newsChannelRoomId";
