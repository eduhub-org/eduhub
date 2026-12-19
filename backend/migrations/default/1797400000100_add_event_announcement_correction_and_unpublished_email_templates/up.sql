-- Emails to every Approver (AppSettings.announcementApproverEmails) from the
-- daily runEventAnnouncements cron (#2350):
-- - EVENT_ANNOUNCEMENT_CORRECTED: the News bot posted an Announcement
--   Correction in the announcement's thread; says what it posted.
-- - EVENT_ANNOUNCEMENT_UNPUBLISHED: a posted Event was unpublished; nothing
--   was posted, and an Approver can post a cancellation notice.
--
-- Bilingual in one body, like the other system mails.

INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('EVENT_ANNOUNCEMENT_CORRECTED', 'To the Approvers: the News bot posted an Announcement Correction under an Event Announcement'),
  ('EVENT_ANNOUNCEMENT_UNPUBLISHED', 'To the Approvers: an announced Event was unpublished; a cancellation notice can be posted')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'EVENT_ANNOUNCEMENT_CORRECTED', NULL,
  'Korrektur gepostet / Correction posted: [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin,</p>
  <p>beim Event <strong>[Enrollment:CourseId--Course:Name]</strong> haben sich Uhrzeit oder Ort des ersten Termins geändert, nachdem es im News Channel angekündigt wurde. Der News-Bot hat deshalb im Thread der Ankündigung diese Korrektur gepostet:</p>
  <p>[EventAnnouncement:CorrectionText]</p>
  <p>Erster Termin jetzt: [Session:DateTimeRange]. Du musst nichts tun. Die Ankündigung findest Du hier: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>Du bekommst diese E-Mail, weil Du als Approver für Event-Ankündigungen eingetragen bist.</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello,</p>
  <p>The time or place of the first session of <strong>[Enrollment:CourseId--Course:Name]</strong> changed after the event was announced in the News Channel. The News bot has therefore posted this correction in the announcement''s thread:</p>
  <p>[EventAnnouncement:CorrectionText]</p>
  <p>First session now: [Session:DateTimeRange]. Nothing for you to do. The announcement is here: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>You receive this email because you are listed as an Approver for Event Announcements.</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_CORRECTED' AND "courseId" IS NULL);

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'EVENT_ANNOUNCEMENT_UNPUBLISHED', NULL,
  'Angekündigtes Event depubliziert / Announced event unpublished: [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin,</p>
  <p>das Event <strong>[Enrollment:CourseId--Course:Name]</strong> (erster Termin: [Session:DateTimeRange]) ist nicht mehr veröffentlicht, wurde aber schon im News Channel angekündigt. Im News Channel wurde dazu nichts gepostet.</p>
  <p>Fällt das Event aus, kannst Du auf der Seite News-Entwürfe einen Absage-Hinweis im Thread der Ankündigung posten: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>Du bekommst diese E-Mail, weil Du als Approver für Event-Ankündigungen eingetragen bist.</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello,</p>
  <p>The event <strong>[Enrollment:CourseId--Course:Name]</strong> (first session: [Session:DateTimeRange]) is no longer published, but it has already been announced in the News Channel. Nothing was posted in the News Channel about this.</p>
  <p>If the event is cancelled, you can post a cancellation notice in the announcement''s thread on the News drafts page: <a href="[EventAnnouncement:DraftsLink]">[EventAnnouncement:DraftsLink]</a></p>
  <p>You receive this email because you are listed as an Approver for Event Announcements.</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'EVENT_ANNOUNCEMENT_UNPUBLISHED' AND "courseId" IS NULL);
