-- Takes the two paragraphs out again, only where § 7 is as the migration left it.
UPDATE "public"."MailTemplate"
SET "content" = regexp_replace("content", "changed"."section", '\1\2\3'),
    "updated_at" = NOW()
FROM (VALUES (
  '(<h2>§ 7 Stornierung</h2>)\s*<p>Bei bewerbungspflichtigen Angeboten können Bewerber:innen ihre Bewerbung bis zur Teilnahmebestätigung durch den Anbieter jederzeit kostenfrei zurückziehen\. Der bereits gezahlte Betrag wird in diesem Fall vollständig auf das ursprünglich verwendete Zahlungsmittel zurückerstattet\.</p>\s*<p>Nach Vertragsschluss richtet sich eine Stornierung durch Teilnehmende nach den beiden folgenden Absätzen\.</p>(\s*)(<p>Eine kostenfreie Stornierung ist bis 14 Tage vor Beginn des Angebots möglich\.</p>\s*<p>Bei späterer Stornierung besteht kein Anspruch auf Rückerstattung, es sei denn, es liegt ein wichtiger Grund vor \(z\. B\. Krankheit\)\.</p>\s*<p>Bei Absage durch den Anbieter wird die Teilnahmegebühr vollständig erstattet\.</p>\s*<h2>)'
)) AS "changed"("section")
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND "content" ~ "changed"."section";
