-- The two mails about a paid booking or application held a copy of the terms (AGB)
-- each, which had drifted from the terms page. They now insert the current terms
-- when they are sent (issue #2358, placeholder [System:Terms], text in
-- frontend-nx/libs/legal-texts). The templates customized per course too: on
-- production all 7 still held the shipped copy (checked 2026-12-28), and only the
-- copy and the two price lines change. One whose terms were reworded is left alone.
UPDATE "public"."MailTemplate"
SET "content" = regexp_replace("content",
      '<p>\s*<strong>Allgemeine Geschäftsbedingungen \(AGB\)</strong>\s*</p>.*bleibt die Wirksamkeit der übrigen Regelungen unberührt\.\s*</p>',
      '[System:Terms]'),
    "updated_at" = NOW()
WHERE "type" IN ('REGISTRATION_CONFIRMED_PAID', 'APPLICATION_RECEIVED_PAID')
  AND "content" ~ '<p>\s*<strong>Allgemeine Geschäftsbedingungen \(AGB\)</strong>\s*</p>.*bleibt die Wirksamkeit der übrigen Regelungen unberührt\.\s*</p>';

-- Some Tickets are exempt from VAT; the invoice shows it per item.
UPDATE "public"."MailTemplate"
SET "content" = REPLACE(REPLACE("content",
      '[Course:BasePrice] € inkl. MwSt.', '[Course:BasePrice] €'),
      '[Enrollment:TotalCost] € inkl. MwSt.', '[Enrollment:TotalCost] €'),
    "updated_at" = NOW()
WHERE "type" IN ('REGISTRATION_CONFIRMED_PAID', 'APPLICATION_RECEIVED_PAID')
  AND "content" LIKE '%€ inkl. MwSt.%';

-- Someone whose Ticket another person bought learns about everything that person entered.
UPDATE "public"."MailTemplate"
SET "content" = REPLACE(REPLACE("content",
      'Für die Anmeldung hat [Order:BuyerName] Deinen Namen und Deine E-Mail-Adresse in EduHub eingetragen. Wir verwenden sie nur, um',
      'Für die Anmeldung hat [Order:BuyerName] in EduHub Deinen Namen, Deine E-Mail-Adresse und Dein Ticket angegeben und, falls der Kurs Fragen stellt, sie für Dich beantwortet. Wir verwenden diese Angaben nur, um'),
      'To register you, [Order:BuyerName] entered your name and your email address in EduHub. We use them only to',
      'To register you, [Order:BuyerName] entered your name, your email address and your ticket in EduHub and, if the course asks questions, answered them for you. We use these details only to'),
    "updated_at" = NOW()
WHERE "type" = 'TICKET_BOUGHT_FOR_YOU' AND "courseId" IS NULL
  AND ("content" LIKE '%Für die Anmeldung hat [Order:BuyerName] Deinen Namen und Deine E-Mail-Adresse in EduHub eingetragen. Wir verwenden sie nur, um%' OR "content" LIKE '%To register you, [Order:BuyerName] entered your name and your email address in EduHub. We use them only to%');
