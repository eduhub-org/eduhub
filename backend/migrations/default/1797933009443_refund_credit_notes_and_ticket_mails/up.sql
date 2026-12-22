-- Refund follow-ups to #2338.

-- The credit note (Gutschrift) of a Ticket refund. Ticket invoices are Stripe
-- invoices (Checkout with invoice_creation), so the credit note is a Stripe
-- credit note on that invoice, linked to the refund: Stripe numbers it, shows
-- the VAT per rate and keeps the PDF.
ALTER TABLE "public"."Refund"
  ADD COLUMN "stripeCreditNoteId" text,
  ADD COLUMN "creditNoteNumber" text,
  ADD COLUMN "creditNotePdfUrl" text,
  ADD CONSTRAINT "Refund_stripeCreditNoteId_key" UNIQUE ("stripeCreditNoteId");
COMMENT ON COLUMN "public"."Refund"."amount" IS E'Gross amount paid back, cents: at most what the Ticket cost; the organizer may keep a cancellation fee.';
COMMENT ON COLUMN "public"."Refund"."stripeCreditNoteId" IS E'The Stripe credit note on the Order''s invoice that documents this refund.';
COMMENT ON COLUMN "public"."Refund"."creditNoteNumber" IS E'The credit note''s number, as printed on it.';
COMMENT ON COLUMN "public"."Refund"."creditNotePdfUrl" IS E'Stripe''s link to the credit note PDF.';

INSERT INTO "public"."MailTemplateType" ("value", "comment")
VALUES
  ('REFUND_FAILED_ORGANIZER', 'Mail to the organizers of a course when Stripe reports that a Ticket refund failed after accepting it'),
  ('TICKET_CANCELLED_BUYER_NOTICE', 'Mail to the buyer when the person they bought a Ticket for cancels it themself'),
  ('TICKET_PAYMENT_FAILED', 'Mail to each person of an Order whose direct debit failed after their place was confirmed')
ON CONFLICT ("value") DO NOTHING;

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'REFUND_FAILED_ORGANIZER', NULL,
  'Erstattung fehlgeschlagen / Refund failed - [Enrollment:CourseId--Course:Name]',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Hallo [User:FirstName],</p>
  <p>Stripe konnte eine Erstattung für <strong>[Enrollment:CourseId--Course:Name]</strong> nicht ausführen. Das Geld ist nicht zurückgegangen.</p>
  <ul>
    <li><strong>Käufer:in:</strong> [Refund:BuyerName] ([Refund:BuyerEmail])</li>
    <li><strong>Ticket von:</strong> [Refund:ParticipantName]</li>
    <li><strong>Betrag:</strong> [Refund:Amount]</li>
    <li><strong>Grund laut Stripe:</strong> [Refund:FailureReason]</li>
  </ul>
  <p>Bitte kläre mit der Käuferin bzw. dem Käufer, wie das Geld zurückkommen soll (z. B. per Überweisung), und storniere eine schon ausgestellte Gutschrift in Stripe, falls nötig.</p>
  <p>Zur Bewerbungsübersicht: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Viele Grüße,<br>Dein EduHub Team</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p>Stripe could not carry out a refund for <strong>[Enrollment:CourseId--Course:Name]</strong>. The money has not gone back.</p>
  <ul>
    <li><strong>Buyer:</strong> [Refund:BuyerName] ([Refund:BuyerEmail])</li>
    <li><strong>Ticket of:</strong> [Refund:ParticipantName]</li>
    <li><strong>Amount:</strong> [Refund:Amount]</li>
    <li><strong>Reason given by Stripe:</strong> [Refund:FailureReason]</li>
  </ul>
  <p>Please agree with the buyer how the money gets back to them (e.g. by bank transfer), and void a credit note already issued in Stripe if needed.</p>
  <p>Applications overview: <a href="[Refund:ManageLink]">[Refund:ManageLink]</a></p>
  <p>Best regards,<br>The EduHub Team</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'REFUND_FAILED_ORGANIZER' AND "courseId" IS NULL);

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'TICKET_CANCELLED_BUYER_NOTICE', NULL,
  '[Enrollment:CourseId--Course:Name]: [Refund:ParticipantName] hat storniert / has cancelled',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName],</p>
  <p><strong>[Refund:ParticipantName]</strong> hat die Anmeldung für <strong>[Enrollment:CourseId--Course:Name]</strong> storniert, die Du für sie bzw. ihn gekauft hast. Die anderen Tickets Deiner Bestellung bleiben gültig.</p>
  <p>Das Geld für dieses Ticket wird nicht automatisch erstattet. Ob Du etwas zurückbekommst, entscheiden die Organisator:innen nach den Stornobedingungen; wende Dich dafür bitte an sie.</p>
  <p>Zum Kurs: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName],</p>
  <p><strong>[Refund:ParticipantName]</strong> has cancelled the registration for <strong>[Enrollment:CourseId--Course:Name]</strong> that you bought for them. The other Tickets of your order stay valid.</p>
  <p>The money for this Ticket is not refunded automatically. Whether you get anything back is up to the organizers under the cancellation terms; please contact them about it.</p>
  <p>The course: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'TICKET_CANCELLED_BUYER_NOTICE' AND "courseId" IS NULL);

INSERT INTO "public"."MailTemplate" ("type", "courseId", "subject", "content", "from", "created_at", "updated_at")
SELECT
  'TICKET_PAYMENT_FAILED', NULL,
  '[Enrollment:CourseId--Course:Name]: Zahlung fehlgeschlagen / Payment failed',
  '<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <!-- Deutsch -->
  <p>Moin [User:FirstName] [User:LastName],</p>
  <p>die Lastschrift für das Ticket für <strong>[Enrollment:CourseId--Course:Name]</strong>, das [Order:BuyerName] gekauft hat, ist geplatzt. Deshalb ist Deine Anmeldung leider storniert, auch wenn sie Dir schon bestätigt wurde.</p>
  <p>Wenn Du trotzdem teilnehmen möchtest, kann ein neues Ticket gekauft werden, solange Plätze frei sind: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Viele Grüße<br>Das Team von [Enrollment:CourseId--Course:Name]</p>
  <hr style="margin: 2em 0; border: none; border-top: 1px solid #ccc;" />
  <!-- English -->
  <p>Hello [User:FirstName] [User:LastName],</p>
  <p>the direct debit for the Ticket for <strong>[Enrollment:CourseId--Course:Name]</strong> that [Order:BuyerName] bought has bounced. Your registration is therefore cancelled, even though it had been confirmed.</p>
  <p>If you still want to take part, a new Ticket can be bought while places are free: <a href="[Enrollment:CourseLink]">[Enrollment:CourseLink]</a></p>
  <p>Best regards<br>The team of [Enrollment:CourseId--Course:Name]</p>
</body>
</html>',
  'noreply@opencampus.sh', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "public"."MailTemplate" WHERE "type" = 'TICKET_PAYMENT_FAILED' AND "courseId" IS NULL);
