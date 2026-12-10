-- Information mail for a Guest whom an Organizer enrolled directly (ADR 0010).
--
-- Sent by sendEnrollmentEmail when a GUEST user's enrollment becomes CONFIRMED
-- other than from REGISTERED or WAITLIST: the public guest form only ever
-- creates REGISTERED, so CONFIRMED means an Organizer entered this person's
-- data (enrollGuestForCourse). The person never asked for a mail, so it says
-- who registered them and why their data is stored, links the privacy policy,
-- and signs off in the course's name. Their manage link (cancel, erase) is
-- appended by the guest mail footer, like on every mail a guest gets. There is
-- deliberately no newsletter offer.
--
-- Bilingual in one body, like the other guest templates.

INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('GUEST_ENROLLED_BY_ORGANIZER', 'Information mail to a guest without an account whom an organizer enrolled directly, with the privacy policy and their manage link')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'GUEST_ENROLLED_BY_ORGANIZER', NULL,
  '[Enrollment:CourseId--Course:Name]: Du bist angemeldet / You are registered',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName] [User:LastName],</p>
  <p>das Team von <strong>[Enrollment:CourseId--Course:Name]</strong> hat Dich als Teilnehmer*in angemeldet. Deine Teilnahme ist bestätigt, Du musst nichts weiter tun.</p>
  [#if:CourseDateTime]<p><strong>Wann:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Wo:</strong></p>[Course:LocationList][/if:CourseLocation]
  [#if:Calendar]<p>Im Anhang findest Du eine Kalenderdatei, mit der Du die Termine in Deinen Kalender übernehmen kannst.</p>[/if:Calendar]
  <p>Alle Infos und mögliche Änderungen findest Du hier: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Für die Anmeldung haben die Veranstalter*innen Deinen Namen, Deine E-Mail-Adresse und gegebenenfalls Deine Organisation in EduHub eingetragen. Wir verwenden sie nur, um die Veranstaltung durchzuführen und Dich über Änderungen zu informieren, und löschen sie nach der in unserer <a href="[System:PrivacyPolicyLink]">Datenschutzerklärung</a> genannten Frist. Einen Newsletter bekommst Du nicht.</p>
  <p>Falls Du nicht teilnehmen möchtest oder mit der Anmeldung nicht einverstanden bist, kannst Du sie über den Link am Ende dieser E-Mail stornieren und Deine Daten löschen lassen.</p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>The team of <strong>[Enrollment:CourseId--Course:Name]</strong> has registered you as a participant. Your participation is confirmed, there is nothing else you need to do.</p>
  [#if:CourseDateTime]<p><strong>When:</strong> [Course:DateTime]</p>[/if:CourseDateTime]
  [#if:CourseLocation]<p style="margin-bottom:0;"><strong>Where:</strong></p>[Course:LocationList][/if:CourseLocation]
  [#if:Calendar]<p>The attached calendar file lets you add the dates to your calendar.</p>[/if:Calendar]
  <p>All details and any changes are here: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>To register you, the organizers entered your name, your email address and, where given, your organization in EduHub. We use them only to run the event and to inform you about changes, and delete them after the period stated in our <a href="[System:PrivacyPolicyLink]">privacy policy</a>. You will not receive a newsletter.</p>
  <p>If you do not want to take part or do not agree to being registered, you can cancel the registration and have your data deleted using the link at the end of this email.</p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'GUEST_ENROLLED_BY_ORGANIZER' AND "courseId" IS NULL);
