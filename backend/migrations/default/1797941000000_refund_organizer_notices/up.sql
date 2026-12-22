-- Mails to the organizers about a credit note that could not be issued, and about a paid Ticket
-- whose holder had their data deleted (decided with the refund follow-ups to #2338).
INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('CREDIT_NOTE_FAILED_ORGANIZER', 'Mail to the organizers of a course when the credit note of a Ticket refund could not be issued within a day'),
  ('TICKET_HOLDER_DELETED_ORGANIZER', 'Mail to the organizers of a course when the holder of a paid Ticket had their data deleted, which cancelled it')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'CREDIT_NOTE_FAILED_ORGANIZER', NULL,
  'Gutschrift fehlt / Credit note missing - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName],</p>
  <p>eine Erstattung für <strong>[Enrollment:CourseId--Course:Name]</strong> ist angekommen, aber die Gutschrift dazu konnte auch nach einem Tag nicht erstellt werden. Die Käuferin bzw. der Käufer hat das Geld, aber noch keinen Beleg.</p>
  <ul>
    <li><strong>Käufer:in:</strong> [Refund:BuyerName] ([Refund:BuyerEmail])</li>
    <li><strong>Ticket von:</strong> [Refund:ParticipantName]</li>
    <li><strong>Betrag:</strong> [Refund:Amount]</li>
  </ul>
  <p>Wähle die stornierte Anmeldung in der Bewerbungsübersicht aus und storniere sie noch einmal: Dann versucht EduHub die Gutschrift erneut, ohne noch einmal zu erstatten. Klappt das nicht, erstelle sie in Stripe an der Rechnung.</p>
  <p>Zur Bewerbungsübersicht: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Viele Grüße,<br>Dein EduHub Team</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p>a refund for <strong>[Enrollment:CourseId--Course:Name]</strong> went through, but its credit note could not be issued even after a day. The buyer has the money but no document for it yet.</p>
  <ul>
    <li><strong>Buyer:</strong> [Refund:BuyerName] ([Refund:BuyerEmail])</li>
    <li><strong>Ticket of:</strong> [Refund:ParticipantName]</li>
    <li><strong>Amount:</strong> [Refund:Amount]</li>
  </ul>
  <p>Select the cancelled registration in the applications overview and cancel it once more: EduHub then tries the credit note again, without refunding twice. If that does not work, issue it in Stripe on the invoice.</p>
  <p>Applications overview: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Best regards,<br>The EduHub Team</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'CREDIT_NOTE_FAILED_ORGANIZER' AND "courseId" IS NULL);

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'TICKET_HOLDER_DELETED_ORGANIZER', NULL,
  'Bezahltes Ticket nach Datenlöschung storniert / Paid Ticket cancelled after data deletion - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName],</p>
  <p>eine Person mit einem bezahlten Ticket für <strong>[Enrollment:CourseId--Course:Name]</strong> hat ihre Daten in EduHub löschen lassen. Ihre Anmeldung ist damit storniert und ihr Platz wieder frei.</p>
  <ul>
    <li><strong>Betrag des Tickets:</strong> [Refund:Amount]</li>
    <li><strong>Gekauft von:</strong> [Refund:BuyerName]</li>
  </ul>
  <p>Erstattet wurde nichts. Ob und wie viel zurückgeht, entscheidest Du nach den Stornobedingungen: Wähle die stornierte Anmeldung in der Bewerbungsübersicht aus (sie steht dort als „ANON_USER“) und storniere sie noch einmal, um den Betrag festzulegen. Das Geld geht an die Zahlungsart zurück, mit der bezahlt wurde.</p>
  <p>Zur Bewerbungsübersicht: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Viele Grüße,<br>Dein EduHub Team</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p>a person with a paid Ticket for <strong>[Enrollment:CourseId--Course:Name]</strong> had their data deleted in EduHub. Their registration is therefore cancelled and their place is free again.</p>
  <ul>
    <li><strong>Amount of the Ticket:</strong> [Refund:Amount]</li>
    <li><strong>Bought by:</strong> [Refund:BuyerName]</li>
  </ul>
  <p>Nothing was refunded. You decide under the cancellation terms whether and how much goes back: select the cancelled registration in the applications overview (it is listed as "ANON_USER") and cancel it once more to set the amount. The money goes back to the payment method that was used.</p>
  <p>Applications overview: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Best regards,<br>The EduHub Team</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'TICKET_HOLDER_DELETED_ORGANIZER' AND "courseId" IS NULL);
