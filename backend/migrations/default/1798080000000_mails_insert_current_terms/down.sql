-- Puts the copies of the terms back as they were before up.sql. The course templates had the
-- shipped § 7 in both types; only the default APPLICATION_RECEIVED_PAID had the one of #2369.
UPDATE "public"."MailTemplate"
SET "content" = REPLACE("content", '[System:Terms]', '<p><strong>Allgemeine Geschäftsbedingungen (AGB)</strong></p>
    <h2>§ 1 Geltungsbereich</h2>
    <p>Diese Allgemeinen Geschäftsbedingungen gelten für alle Verträge zwischen dem Campus Business Box e.V. (nachfolgend „Anbieter") und Verbraucher:innen (§ 13 BGB) über kostenpflichtige Bildungs- und Veranstaltungsangebote (z. B. Kurse, Workshops, Events), die über die Plattform EduHub angeboten werden.</p>
    <p>Das Angebot richtet sich ausschließlich an Verbraucher.</p>
    <h2>§ 2 Vertragsgegenstand</h2>
    <p>Vertragsgegenstand ist die Teilnahme an dem jeweils gebuchten Angebot gemäß der Leistungsbeschreibung auf der Plattform.</p>
    <p>Digitale Downloads oder On-Demand-Inhalte sind nicht Bestandteil der Leistungen.</p>
    <h2>§ 3 Vertragsschluss</h2>
    <p>Die Darstellung der Angebote stellt kein rechtlich bindendes Angebot dar.</p>
    <p>Einige Angebote auf der Plattform sind bewerbungspflichtig. Das bedeutet, dass vor der Teilnahme eine Bewerbung erforderlich ist und die Auswahl der Teilnehmenden durch den Anbieter erfolgt.</p>
    <p>Bei nicht bewerbungspflichtigen Angeboten kommt der Vertrag zustande, sobald der Buchungsprozess abgeschlossen und die Zahlung erfolgreich ausgelöst wurde.</p>
    <p>Bei bewerbungspflichtigen Angeboten erfolgt zunächst eine Bewerbung. Der Vertrag kommt erst mit ausdrücklicher Teilnahmebestätigung durch den Anbieter zustande.</p>
    <p>Nach Vertragsschluss erhält der/die Teilnehmende eine Bestätigungs-E-Mail mit allen Vertragsinformationen sowie diesen AGB in Textform.</p>
    <h2>§ 4 Preise und Zahlungsbedingungen</h2>
    <p>Alle angegebenen Preise verstehen sich inklusive der gesetzlichen Mehrwertsteuer.</p>
    <p>Die Zahlung ist unmittelbar mit Vertragsschluss fällig.</p>
    <p>Die Zahlungsabwicklung erfolgt über externe Zahlungsdienstleister (z. B. Stripe).</p>
    <p>Bei bewerbungspflichtigen, kostenpflichtigen Angeboten kann die Teilnahmegebühr bereits im Rahmen der Bewerbung erhoben werden.</p>
    <p>Wird die Bewerbung nicht berücksichtigt, wird die bereits gezahlte Gebühr vollständig und unverzüglich auf das ursprünglich verwendete Zahlungsmittel zurückerstattet.</p>
    <h2>§ 5 Zahlungsabwicklung & Drittanbieter</h2>
    <p>Die Erhebung von Registrierungs- und Bewerbungsdaten erfolgt über Formulare, die innerhalb der Plattform EduHub bereitgestellt werden. Hierfür wird das Tool „Formbricks" als technischer Dienstleister eingesetzt.</p>
    <p>Zahlungsdaten werden ausschließlich über zertifizierte Zahlungsdienstleister (z. B. Stripe) verarbeitet.</p>
    <p>Der Anbieter hat keinen Zugriff auf vollständige Zahlungsdaten (z. B. Kreditkartennummern).</p>
    <p>Weitere Informationen finden sich in der Datenschutzerklärung.</p>
    <h2>§ 6 Widerrufsrecht</h2>
    <p>Verbraucher:innen haben ein gesetzliches Widerrufsrecht von 14 Tagen.</p>
    <p><strong>Widerrufsbelehrung:</strong></p>
    <p>Sie haben das Recht, binnen 14 Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Frist beginnt mit dem Tag des Vertragsschlusses.</p>
    <p>Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, E-Mail: edu@opencampus.sh) mittels einer eindeutigen Erklärung (z. B. per E-Mail) informieren.</p>
    <p><strong>Erlöschen des Widerrufsrechts:</strong></p>
    <p>Das Widerrufsrecht erlischt vorzeitig, wenn die Veranstaltung vollständig durchgeführt wurde oder wenn Sie ausdrücklich zugestimmt haben, dass der Anbieter vor Ablauf der Widerrufsfrist mit der Leistung beginnt.</p>
    <h2>§ 7 Stornierung</h2>
    <p>Eine kostenfreie Stornierung ist bis 14 Tage vor Beginn des Angebots möglich.</p>
    <p>Bei späterer Stornierung besteht kein Anspruch auf Rückerstattung, es sei denn, es liegt ein wichtiger Grund vor (z. B. Krankheit).</p>
    <p>Bei Absage durch den Anbieter wird die Teilnahmegebühr vollständig erstattet.</p>
    <h2>§ 8 Teilnahme & Ausschluss</h2>
    <p>Teilnehmende sind verpflichtet, die organisatorischen Hinweise zu beachten und sich respektvoll zu verhalten.</p>
    <p>Bei schwerwiegenden Verstößen kann ein Ausschluss erfolgen. Ein Anspruch auf Rückerstattung besteht in diesem Fall nicht.</p>
    <h2>§ 9 Haftung</h2>
    <p>Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit.</p>
    <p>Bei leichter Fahrlässigkeit haftet der Anbieter nur bei Verletzung wesentlicher Vertragspflichten und begrenzt auf den vorhersehbaren Schaden.</p>
    <h2>§ 10 Datenschutz</h2>
    <p>Die Verarbeitung personenbezogener Daten erfolgt gemäß der Datenschutzerklärung, die integraler Bestandteil dieses Vertrags ist.</p>
    <h2>§ 11 Schlussbestimmungen</h2>
    <p>Es gilt deutsches Recht.</p>
    <p>Gerichtsstand ist Kiel, soweit gesetzlich zulässig.</p>
    <p>Sollten einzelne Bestimmungen unwirksam sein, bleibt die Wirksamkeit der übrigen Regelungen unberührt.</p>'),
    "updated_at" = NOW()
WHERE ("type" = 'REGISTRATION_CONFIRMED_PAID' OR ("type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NOT NULL))
  AND "content" LIKE '%[System:Terms]%';

UPDATE "public"."MailTemplate"
SET "content" = REPLACE("content", '[System:Terms]', '<p><strong>Allgemeine Geschäftsbedingungen (AGB)</strong></p>
    <h2>§ 1 Geltungsbereich</h2>
    <p>Diese Allgemeinen Geschäftsbedingungen gelten für alle Verträge zwischen dem Campus Business Box e.V. (nachfolgend „Anbieter") und Verbraucher:innen (§ 13 BGB) über kostenpflichtige Bildungs- und Veranstaltungsangebote (z. B. Kurse, Workshops, Events), die über die Plattform EduHub angeboten werden.</p>
    <p>Das Angebot richtet sich ausschließlich an Verbraucher.</p>
    <h2>§ 2 Vertragsgegenstand</h2>
    <p>Vertragsgegenstand ist die Teilnahme an dem jeweils gebuchten Angebot gemäß der Leistungsbeschreibung auf der Plattform.</p>
    <p>Digitale Downloads oder On-Demand-Inhalte sind nicht Bestandteil der Leistungen.</p>
    <h2>§ 3 Vertragsschluss</h2>
    <p>Die Darstellung der Angebote stellt kein rechtlich bindendes Angebot dar.</p>
    <p>Einige Angebote auf der Plattform sind bewerbungspflichtig. Das bedeutet, dass vor der Teilnahme eine Bewerbung erforderlich ist und die Auswahl der Teilnehmenden durch den Anbieter erfolgt.</p>
    <p>Bei nicht bewerbungspflichtigen Angeboten kommt der Vertrag zustande, sobald der Buchungsprozess abgeschlossen und die Zahlung erfolgreich ausgelöst wurde.</p>
    <p>Bei bewerbungspflichtigen Angeboten erfolgt zunächst eine Bewerbung. Der Vertrag kommt erst mit ausdrücklicher Teilnahmebestätigung durch den Anbieter zustande.</p>
    <p>Nach Vertragsschluss erhält der/die Teilnehmende eine Bestätigungs-E-Mail mit allen Vertragsinformationen sowie diesen AGB in Textform.</p>
    <h2>§ 4 Preise und Zahlungsbedingungen</h2>
    <p>Alle angegebenen Preise verstehen sich inklusive der gesetzlichen Mehrwertsteuer.</p>
    <p>Die Zahlung ist unmittelbar mit Vertragsschluss fällig.</p>
    <p>Die Zahlungsabwicklung erfolgt über externe Zahlungsdienstleister (z. B. Stripe).</p>
    <p>Bei bewerbungspflichtigen, kostenpflichtigen Angeboten kann die Teilnahmegebühr bereits im Rahmen der Bewerbung erhoben werden.</p>
    <p>Wird die Bewerbung nicht berücksichtigt, wird die bereits gezahlte Gebühr vollständig und unverzüglich auf das ursprünglich verwendete Zahlungsmittel zurückerstattet.</p>
    <h2>§ 5 Zahlungsabwicklung & Drittanbieter</h2>
    <p>Die Erhebung von Registrierungs- und Bewerbungsdaten erfolgt über Formulare, die innerhalb der Plattform EduHub bereitgestellt werden. Hierfür wird das Tool „Formbricks" als technischer Dienstleister eingesetzt.</p>
    <p>Zahlungsdaten werden ausschließlich über zertifizierte Zahlungsdienstleister (z. B. Stripe) verarbeitet.</p>
    <p>Der Anbieter hat keinen Zugriff auf vollständige Zahlungsdaten (z. B. Kreditkartennummern).</p>
    <p>Weitere Informationen finden sich in der Datenschutzerklärung.</p>
    <h2>§ 6 Widerrufsrecht</h2>
    <p>Verbraucher:innen haben ein gesetzliches Widerrufsrecht von 14 Tagen.</p>
    <p><strong>Widerrufsbelehrung:</strong></p>
    <p>Sie haben das Recht, binnen 14 Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Frist beginnt mit dem Tag des Vertragsschlusses.</p>
    <p>Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, E-Mail: edu@opencampus.sh) mittels einer eindeutigen Erklärung (z. B. per E-Mail) informieren.</p>
    <p><strong>Erlöschen des Widerrufsrechts:</strong></p>
    <p>Das Widerrufsrecht erlischt vorzeitig, wenn die Veranstaltung vollständig durchgeführt wurde oder wenn Sie ausdrücklich zugestimmt haben, dass der Anbieter vor Ablauf der Widerrufsfrist mit der Leistung beginnt.</p>
    <h2>§ 7 Stornierung</h2>
    <p>Bei bewerbungspflichtigen Angeboten können Bewerber:innen ihre Bewerbung bis zur Teilnahmebestätigung durch den Anbieter jederzeit kostenfrei zurückziehen. Der bereits gezahlte Betrag wird in diesem Fall vollständig auf das ursprünglich verwendete Zahlungsmittel zurückerstattet.</p>
    <p>Nach Vertragsschluss richtet sich eine Stornierung durch Teilnehmende nach den beiden folgenden Absätzen.</p>
    <p>Eine kostenfreie Stornierung ist bis 14 Tage vor Beginn des Angebots möglich.</p>
    <p>Bei späterer Stornierung besteht kein Anspruch auf Rückerstattung, es sei denn, es liegt ein wichtiger Grund vor (z. B. Krankheit).</p>
    <p>Bei Absage durch den Anbieter wird die Teilnahmegebühr vollständig erstattet.</p>
    <h2>§ 8 Teilnahme & Ausschluss</h2>
    <p>Teilnehmende sind verpflichtet, die organisatorischen Hinweise zu beachten und sich respektvoll zu verhalten.</p>
    <p>Bei schwerwiegenden Verstößen kann ein Ausschluss erfolgen. Ein Anspruch auf Rückerstattung besteht in diesem Fall nicht.</p>
    <h2>§ 9 Haftung</h2>
    <p>Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit.</p>
    <p>Bei leichter Fahrlässigkeit haftet der Anbieter nur bei Verletzung wesentlicher Vertragspflichten und begrenzt auf den vorhersehbaren Schaden.</p>
    <h2>§ 10 Datenschutz</h2>
    <p>Die Verarbeitung personenbezogener Daten erfolgt gemäß der Datenschutzerklärung, die integraler Bestandteil dieses Vertrags ist.</p>
    <h2>§ 11 Schlussbestimmungen</h2>
    <p>Es gilt deutsches Recht.</p>
    <p>Gerichtsstand ist Kiel, soweit gesetzlich zulässig.</p>
    <p>Sollten einzelne Bestimmungen unwirksam sein, bleibt die Wirksamkeit der übrigen Regelungen unberührt.</p>'),
    "updated_at" = NOW()
WHERE "type" = 'APPLICATION_RECEIVED_PAID' AND "courseId" IS NULL
  AND "content" LIKE '%[System:Terms]%';

UPDATE "public"."MailTemplate"
SET "content" = REPLACE(REPLACE("content",
      '[Course:BasePrice] €', '[Course:BasePrice] € inkl. MwSt.'),
      '[Enrollment:TotalCost] €', '[Enrollment:TotalCost] € inkl. MwSt.'),
    "updated_at" = NOW()
WHERE "type" IN ('REGISTRATION_CONFIRMED_PAID', 'APPLICATION_RECEIVED_PAID')
  AND "content" NOT LIKE '%€ inkl. MwSt.%';

UPDATE "public"."MailTemplate"
SET "content" = REPLACE(REPLACE("content",
      'Für die Anmeldung hat [Order:BuyerName] in EduHub Deinen Namen, Deine E-Mail-Adresse und Dein Ticket angegeben und, falls der Kurs Fragen stellt, sie für Dich beantwortet. Wir verwenden diese Angaben nur, um',
      'Für die Anmeldung hat [Order:BuyerName] Deinen Namen und Deine E-Mail-Adresse in EduHub eingetragen. Wir verwenden sie nur, um'),
      'To register you, [Order:BuyerName] entered your name, your email address and your ticket in EduHub and, if the course asks questions, answered them for you. We use these details only to',
      'To register you, [Order:BuyerName] entered your name and your email address in EduHub. We use them only to'),
    "updated_at" = NOW()
WHERE "type" = 'TICKET_BOUGHT_FOR_YOU' AND "courseId" IS NULL
  AND ("content" LIKE '%Für die Anmeldung hat [Order:BuyerName] in EduHub Deinen Namen, Deine E-Mail-Adresse und Dein Ticket angegeben und, falls der Kurs Fragen stellt, sie für Dich beantwortet. Wir verwenden diese Angaben nur, um%' OR "content" LIKE '%To register you, [Order:BuyerName] entered your name, your email address and your ticket in EduHub and, if the course asks questions, answered them for you. We use these details only to%');
