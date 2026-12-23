-- Until the organizers accept an application, applicants can withdraw it and get
-- the full amount back (issue #2369, ADR 0015). The copy of the terms (AGB) in the
-- mail that an application with payment was received now says so in § 7, like the
-- terms page (pages/terms/index.tsx in edu-hub); a test there compares the two.
-- The wording is a draft for the legal check (issue #2358): not for production before it.
-- Only the global default (courseId IS NULL), and only where § 7 is still the
-- shipped one, whatever the white space between its tags (the editor in the
-- settings removes it). The rules for cancelling stay word for word.
UPDATE "public"."MailTemplate"
SET "content" = regexp_replace("content", "shipped"."section",
      '\1\2<p>Bei bewerbungspflichtigen Angeboten können Bewerber:innen ihre Bewerbung bis zur Teilnahmebestätigung durch den Anbieter jederzeit kostenfrei zurückziehen. Der bereits gezahlte Betrag wird in diesem Fall vollständig auf das ursprünglich verwendete Zahlungsmittel zurückerstattet.</p>\2<p>Nach Vertragsschluss richtet sich eine Stornierung durch Teilnehmende nach den beiden folgenden Absätzen.</p>\2\3'),
    "updated_at" = NOW()
FROM (VALUES (
  '(<h2>§ 7 Stornierung</h2>)(\s*)(<p>Eine kostenfreie Stornierung ist bis 14 Tage vor Beginn des Angebots möglich\.</p>\s*<p>Bei späterer Stornierung besteht kein Anspruch auf Rückerstattung, es sei denn, es liegt ein wichtiger Grund vor \(z\. B\. Krankheit\)\.</p>\s*<p>Bei Absage durch den Anbieter wird die Teilnahmegebühr vollständig erstattet\.</p>\s*<h2>)'
)) AS "shipped"("section")
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND "content" ~ "shipped"."section";
