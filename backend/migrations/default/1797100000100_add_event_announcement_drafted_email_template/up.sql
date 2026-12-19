-- Email to every Approver (AppSettings.announcementApproverEmails) when the
-- daily runEventAnnouncements cron has generated a new Announcement Draft
-- (#2347). Approvers are listed by email address only, so there is no name to
-- greet.
--
-- Bilingual in one body, like the other system mails.

INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('EVENT_ANNOUNCEMENT_DRAFTED', 'To the Approvers: a new Announcement Draft for an Event is waiting on the News drafts page')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'EVENT_ANNOUNCEMENT_DRAFTED', NULL,
  'Neuer Ankündigungsentwurf / New announcement draft: [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin,</p>
  <p>für das Event <strong>[Enrollment:CourseId--Course:Name]</strong> (erster Termin: [Session:DateTimeRange]) liegt ein neuer Entwurf für die Ankündigung im News Channel bereit.</p>
  <p>Schau ihn Dir hier an: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>Du bekommst diese E-Mail, weil Du als Approver für Event-Ankündigungen eingetragen bist.</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello,</p>
  <p>A new draft for the News Channel announcement of the event <strong>[Enrollment:CourseId--Course:Name]</strong> (first session: [Session:DateTimeRange]) is ready.</p>
  <p>Have a look here: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>You receive this email because you are listed as an Approver for Event Announcements.</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_DRAFTED' AND "courseId" IS NULL);
