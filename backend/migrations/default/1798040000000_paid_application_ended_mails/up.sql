-- Two mails for a paid application that ends before the organizers accepted it (issue #2374,
-- ADR 0015 "Paid applications and refunds"). They replace DECLINE and ENROLLMENT_CANCELLED there and
-- announce the full refund, which goes out later than the mail, or fails at first. The mail with the
-- credit note follows once the money is back.
-- [#if:RefundAfterDebit]: the direct debit has not been collected yet.
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('APPLICATION_DECLINED_PAID', 'Mail to an applicant whose paid application the organizers declined or cancelled before accepting it, announcing the full refund'),
  ('APPLICATION_WITHDRAWN_PAID', 'Mail to an applicant who withdrew their paid application, announcing the full refund')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'APPLICATION_DECLINED_PAID', NULL,
  'Deine Bewerbung / Your application - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName] [User:LastName],</p>
  <p>vielen Dank für Deine Bewerbung für <strong>[Enrollment:CourseId--Course:Name]</strong>. Leider können wir Dir keinen Platz anbieten.</p>
  <p>Du bekommst den vollen Betrag von <strong>[Refund:Amount]</strong> zurück, einschließlich gebuchter Extras. Das Geld geht auf dem Weg zurück, auf dem Du bezahlt hast; Du musst nichts weiter tun.[#if:RefundAfterDebit] Deine Lastschrift ist noch nicht eingezogen: Die Erstattung folgt, sobald das Geld da ist.[/if:RefundAfterDebit]</p>
  <p>Ist die Erstattung abgeschlossen, schicken wir Dir die Gutschrift per E-Mail.</p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>thank you for your application for <strong>[Enrollment:CourseId--Course:Name]</strong>. Unfortunately, we can''t offer you a place.</p>
  <p>You get the full amount of <strong>[Refund:Amount]</strong> back, including any extras you booked. The money goes back to the payment method you paid with; there is nothing you need to do.[#if:RefundAfterDebit] Your direct debit has not been collected yet: the refund follows once the money has arrived.[/if:RefundAfterDebit]</p>
  <p>Once the refund is complete, we will email you the credit note.</p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'APPLICATION_DECLINED_PAID' AND "courseId" IS NULL);

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'APPLICATION_WITHDRAWN_PAID', NULL,
  'Bewerbung zurückgezogen / Application withdrawn - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName] [User:LastName],</p>
  <p>Du hast Deine Bewerbung für <strong>[Enrollment:CourseId--Course:Name]</strong> zurückgezogen.</p>
  <p>Du bekommst den vollen Betrag von <strong>[Refund:Amount]</strong> zurück, einschließlich gebuchter Extras. Das Geld geht auf dem Weg zurück, auf dem Du bezahlt hast; Du musst nichts weiter tun.[#if:RefundAfterDebit] Deine Lastschrift ist noch nicht eingezogen: Die Erstattung folgt, sobald das Geld da ist.[/if:RefundAfterDebit]</p>
  <p>Ist die Erstattung abgeschlossen, schicken wir Dir die Gutschrift per E-Mail.</p>
  <p>Solange Bewerbungen möglich sind, kannst Du Dich hier erneut bewerben: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>you have withdrawn your application for <strong>[Enrollment:CourseId--Course:Name]</strong>.</p>
  <p>You get the full amount of <strong>[Refund:Amount]</strong> back, including any extras you booked. The money goes back to the payment method you paid with; there is nothing you need to do.[#if:RefundAfterDebit] Your direct debit has not been collected yet: the refund follows once the money has arrived.[/if:RefundAfterDebit]</p>
  <p>Once the refund is complete, we will email you the credit note.</p>
  <p>You can apply again here while applications are open: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'APPLICATION_WITHDRAWN_PAID' AND "courseId" IS NULL);
