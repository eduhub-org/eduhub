-- Reminder to every Approver (AppSettings.announcementApproverEmails) on the
-- day before posting day, i.e. six days before the First Session, when an
-- Announcement Draft is still undecided (#2348). Sent once per draft by the
-- daily runEventAnnouncements cron.
--
-- Bilingual in one body, like the other system mails.

INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('EVENT_ANNOUNCEMENT_REMINDER', 'To the Approvers: an Announcement Draft is still undecided the day before posting day')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'EVENT_ANNOUNCEMENT_REMINDER', NULL,
  'Erinnerung: Ankündigungsentwurf / Reminder: announcement draft: [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin,</p>
  <p>über den Entwurf für die Ankündigung des Events <strong>[Enrollment:CourseId--Course:Name]</strong> (erster Termin: [Session:DateTimeRange]) hat noch niemand entschieden. Fünf Tage vor dem ersten Termin soll er im News Channel erscheinen; ohne Freigabe wird er nicht gepostet.</p>
  <p>Gib ihn hier frei oder lehne ihn ab: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>Du bekommst diese E-Mail, weil Du als Approver für Event-Ankündigungen eingetragen bist.</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello,</p>
  <p>Nobody has decided yet on the draft announcing the event <strong>[Enrollment:CourseId--Course:Name]</strong> (first session: [Session:DateTimeRange]). It is due in the News Channel five days before the first session; it is not posted unless it is approved.</p>
  <p>Approve or reject it here: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>You receive this email because you are listed as an Approver for Event Announcements.</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_REMINDER' AND "courseId" IS NULL);
