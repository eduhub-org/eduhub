-- The application-received mail of a paid application now goes out when the
-- checkout is completed (issue #2362). For a direct debit the money arrives
-- days later, so the default template no longer says that it has arrived.
-- Only the global default (courseId IS NULL) and only these two phrases: a
-- text changed in the settings and the terms (AGB) in it stay as they are.
UPDATE "public"."MailTemplate"
SET "subject" = REPLACE("subject", 'Deine Bewerbung auf EduHub - Zahlung eingegangen', 'Deine Bewerbung auf EduHub ist eingegangen'),
    "content" = REPLACE(
      "content",
      '<p>Die Zahlung wurde erfolgreich entgegengenommen.</p>',
      '<p>Du hast die Zahlung abgeschlossen. Bei einer Lastschrift wird der Betrag in den nächsten Tagen eingezogen.</p>'
    ),
    "updated_at" = NOW()
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND ("subject" LIKE '%Zahlung eingegangen%' OR "content" LIKE '%<p>Die Zahlung wurde erfolgreich entgegengenommen.</p>%');
