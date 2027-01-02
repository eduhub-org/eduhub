UPDATE "public"."MailTemplate"
SET "content" = REPLACE(
      "content",
      '<p>Du hast die Zahlung abgeschlossen. Bei einer Lastschrift wird der Betrag in den nächsten Tagen eingezogen.</p>',
      '<p>Die Zahlung wurde erfolgreich über den gewählten Zahlungsdienstleister abgewickelt.</p>'
    ),
    "updated_at" = NOW()
WHERE "type" = 'REGISTRATION_CONFIRMED_PAID' AND "courseId" IS NULL;
