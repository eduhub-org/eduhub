UPDATE "public"."MailTemplate"
SET "subject" = REPLACE("subject", 'Deine Bewerbung auf EduHub ist eingegangen', 'Deine Bewerbung auf EduHub - Zahlung eingegangen'),
    "content" = REPLACE(
      "content",
      '<p>Du hast die Zahlung abgeschlossen. Bei einer Lastschrift wird der Betrag in den nächsten Tagen eingezogen.</p>',
      '<p>Die Zahlung wurde erfolgreich entgegengenommen.</p>'
    ),
    "updated_at" = NOW()
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL;
