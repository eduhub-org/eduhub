-- On a direct registration the paid confirmation goes out when the checkout is
-- completed. For a direct debit the money arrives days later, so the default
-- template no longer says that the payment has been processed. Same sentence as
-- in APPLICATION_RECEIVED_PAID (1797970000000).
-- Only the global default (courseId IS NULL) and only this sentence: a text
-- changed in the settings and the terms (AGB) in it stay as they are.
UPDATE "public"."MailTemplate"
SET "content" = REPLACE(
      "content",
      '<p>Die Zahlung wurde erfolgreich über den gewählten Zahlungsdienstleister abgewickelt.</p>',
      '<p>Du hast die Zahlung abgeschlossen. Bei einer Lastschrift wird der Betrag in den nächsten Tagen eingezogen.</p>'
    ),
    "updated_at" = NOW()
WHERE "type" = 'REGISTRATION_CONFIRMED_PAID' AND "courseId" IS NULL
  AND "content" LIKE '%<p>Die Zahlung wurde erfolgreich über den gewählten Zahlungsdienstleister abgewickelt.</p>%';
