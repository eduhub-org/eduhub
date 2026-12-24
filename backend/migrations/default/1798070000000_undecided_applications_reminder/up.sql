-- Reminder to the organizers about paid applications nobody has decided on (issue #2357, ADR 0015
-- "Paid applications and refunds"), queued by the settle_undecided_applications cron job.
-- [#if:BeforeStart]: the course has a first Session; what is still undecided on its day is declined
-- and refunded by itself. [#if:NoSessionDate]: no Session date, so nothing is declined by itself.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('UNDECIDED_APPLICATIONS_REMINDER', 'Mail to the organizers of a course with application and payment about paid applications nobody has decided on yet')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'UNDECIDED_APPLICATIONS_REMINDER', NULL,
  'Offene Bewerbungen / Undecided applications - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName],</p>
  <p>für <strong>[Enrollment:CourseId--Course:Name]</strong> gibt es noch <strong>[Applications:UndecidedCount]</strong> bezahlte Bewerbung(en), über die niemand entschieden hat. Die Bewerber:innen haben schon bezahlt und warten auf Deine Antwort.</p>
  [#if:BeforeStart]<p>Bitte nimm sie an oder lehne sie ab. Was am <strong>[Applications:DeclineDate]</strong>, dem Tag der ersten Session, noch offen ist, lehnt EduHub automatisch ab und erstattet den vollen Betrag.</p>[/if:BeforeStart]
  [#if:NoSessionDate]<p>Bitte nimm sie an oder lehne sie ab. Der Kurs hat noch keinen Session-Termin; sobald Du einen einträgst, lehnt EduHub am Tag der ersten Session ab, was dann noch offen ist, und erstattet den vollen Betrag.</p>[/if:NoSessionDate]
  <p>Zu den Bewerbungen: <a href="[Applications:ManageLink]">[Applications:ManageLink]</a></p>
  <p>Viele Grüße,<br>Dein EduHub Team</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p><strong>[Enrollment:CourseId--Course:Name]</strong> still has <strong>[Applications:UndecidedCount]</strong> paid application(s) nobody has decided on. The applicants have paid already and are waiting for your answer.</p>
  [#if:BeforeStart]<p>Please accept or decline them. Whatever is still undecided on <strong>[Applications:DeclineDate]</strong>, the day of the first Session, EduHub declines automatically and refunds in full.</p>[/if:BeforeStart]
  [#if:NoSessionDate]<p>Please accept or decline them. The course has no Session date yet; once you set one, EduHub declines whatever is still undecided on the day of the first Session and refunds it in full.</p>[/if:NoSessionDate]
  <p>The applications: <a href="[Applications:ManageLink]">[Applications:ManageLink]</a></p>
  <p>Best regards,<br>The EduHub Team</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'UNDECIDED_APPLICATIONS_REMINDER' AND "courseId" IS NULL);
