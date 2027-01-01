// @ts-check
/**
 * The terms (AGB) of EduHub, in German and English.
 *
 * Exist once: the terms page (edu-hub, alias `@opencampus/legal-texts`) renders them, and the mails
 * that confirm a paid booking or application carry them in full (`[System:Terms]`, callNodeFunction's
 * `./legalTexts` symlink, which the function zips carry as a real copy). Plain ESM JavaScript, no
 * dependencies.
 *
 * The version someone accepted is recovered with `git log --until=<termsAcceptedAt> -- <this file>`,
 * so keep the whole text here. Change `TERMS_VERSION` with the text (docs/LEGAL_DOCUMENTS.md).
 *
 * The Ticket changes of 2027-01-05 passed the legal check (issue #2358).
 */

/** @typedef {{ de: string, en: string }} Localized */
/** @typedef {{ text: Localized, strong?: boolean }} Paragraph `[[…]]` in the text links to the privacy policy. */
/** @typedef {{ id?: string, title: Localized, paragraphs: Paragraph[] }} Section `id` is the anchor on the terms page. */

/** The "Stand" of the terms, as an ISO date. */
export const TERMS_VERSION = '2027-01-05';

/** @param {string} de @param {string} en @returns {Paragraph} */
const p = (de, en) => ({ text: { de, en } });
/** @param {string} de @param {string} en @returns {Paragraph} */
const strong = (de, en) => ({ text: { de, en }, strong: true });

/** Numbered in this order: § 1, § 2, … @type {Section[]} */
export const TERMS_SECTIONS = [
  {
    title: { de: 'Geltungsbereich', en: 'Scope' },
    paragraphs: [
      p(
        'Diese Allgemeinen Geschäftsbedingungen gelten für alle Verträge zwischen dem Campus Business Box e.V. (nachfolgend „Anbieter“) und seinen Kund:innen über kostenpflichtige Bildungs- und Veranstaltungsangebote (z. B. Kurse, Workshops, Events), die über die Plattform EduHub angeboten werden.',
        'These Terms and Conditions apply to all contracts between Campus Business Box e.V. (hereinafter "Provider") and its customers regarding paid educational and event offerings (e.g., courses, workshops, events) offered through the EduHub platform.'
      ),
      p(
        'Das Angebot richtet sich an Verbraucher:innen (§ 13 BGB) sowie an Unternehmen und andere Organisationen, zum Beispiel wenn sie Tickets für ihre Beschäftigten buchen.',
        'The offer is open to consumers (§ 13 BGB) as well as to companies and other organizations, for example when they book tickets for their employees.'
      ),
    ],
  },
  {
    title: { de: 'Vertragsgegenstand', en: 'Subject Matter' },
    paragraphs: [
      p(
        'Vertragsgegenstand ist die Teilnahme an dem jeweils gebuchten Angebot gemäß der Leistungsbeschreibung auf der Plattform. Wird ein Ticket gebucht, umfasst es die gewählte Ticketart und die dazu gewählten Extras.',
        'The subject matter is participation in the respective booked offering according to the service description on the platform. Where a ticket is booked, it comprises the chosen ticket type and the extras chosen with it.'
      ),
      p(
        'Digitale Downloads oder On-Demand-Inhalte sind nicht Bestandteil der Leistungen.',
        'Digital downloads or on-demand content are not part of the services.'
      ),
    ],
  },
  {
    title: { de: 'Vertragsschluss und Vertragsparteien', en: 'Contract Formation and Parties' },
    paragraphs: [
      p(
        'Die Darstellung der Angebote stellt kein rechtlich bindendes Angebot dar.',
        'The presentation of offerings does not constitute a legally binding offer.'
      ),
      p(
        'Einige Angebote auf der Plattform sind bewerbungspflichtig. Das bedeutet, dass vor der Teilnahme eine Bewerbung erforderlich ist und die Auswahl der Teilnehmenden durch den Anbieter erfolgt.',
        'Some offerings on the platform require an application. This means that an application is required before participation and the selection of participants is made by the provider.'
      ),
      p(
        'Bei nicht bewerbungspflichtigen Angeboten kommt der Vertrag zustande, sobald der Buchungsprozess abgeschlossen ist. Bei kostenpflichtigen Angeboten muss zusätzlich die Zahlung erfolgreich ausgelöst worden sein.',
        'For offerings that do not require an application, the contract is formed as soon as the booking process is completed. For paid offerings, payment must also be successfully initiated.'
      ),
      p(
        'Bei bewerbungspflichtigen Angeboten erfolgt zunächst eine Bewerbung. Der Vertrag kommt erst mit ausdrücklicher Teilnahmebestätigung durch den Anbieter zustande. Die Teilnahme ist bestätigt, sobald der Anbieter die Bewerbung in EduHub annimmt; darüber informiert er zusätzlich per E-Mail.',
        'For offerings that require an application, an application is submitted first. The contract is only formed upon explicit confirmation of participation by the provider. Participation is confirmed as soon as the provider accepts the application in EduHub; the provider also gives notice of this by email.'
      ),
      p(
        'Vertragspartner:in des Anbieters ist, wer das Angebot bucht oder sich darauf bewirbt (nachfolgend „Käufer:in“). Wer im Namen eines Unternehmens oder einer anderen Organisation bucht, muss dazu berechtigt sein; Vertragspartnerin ist dann die Organisation.',
        'The provider\'s contracting party is whoever books the offering or applies for it (hereinafter "Buyer"). Anyone booking on behalf of a company or another organization must be authorized to do so; the contracting party is then the organization.'
      ),
      p(
        'Bei nicht bewerbungspflichtigen Angeboten können in einer Bestellung auch Tickets für andere Personen gebucht werden. Vertragspartner:in für alle Tickets der Bestellung ist allein der/die Käufer:in. Die anderen Personen erhalten das Recht, an dem Angebot teilzunehmen, werden aber nicht selbst Vertragspartner:innen und schulden keine Zahlung.',
        'For offerings that do not require an application, tickets for other people can be booked in the same order. The Buyer alone is the contracting party for all tickets in the order. The other people receive the right to take part in the offering, but do not become contracting parties themselves and owe no payment.'
      ),
      p(
        'Wer Tickets für andere Personen bucht, stellt sicher, dass diese mit der Anmeldung und der Angabe ihrer Daten einverstanden sind, dass die Angaben richtig sind und dass sie die Regeln für die Teilnahme (§ 8) kennen.',
        'Anyone booking tickets for other people ensures that they agree to being registered and to their data being provided, that the details are correct, and that they know the rules for taking part (§ 8).'
      ),
      p(
        'Bei kostenpflichtigen Angeboten erhält der/die Käufer:in alle Vertragsinformationen sowie diese AGB in Textform mit der E-Mail, die die Buchung oder den Eingang der Bewerbung bestätigt.',
        'For paid offerings, the Buyer receives all contract information as well as these Terms and Conditions in text form with the email that confirms the booking or the receipt of the application.'
      ),
    ],
  },
  {
    title: { de: 'Preise und Zahlungsbedingungen', en: 'Prices and Payment Terms' },
    paragraphs: [
      p(
        'Alle angegebenen Preise sind Endpreise. Sie enthalten die gesetzliche Mehrwertsteuer, soweit sie anfällt. Die Rechnung weist sie für jede Leistung aus.',
        'All prices stated are final prices. They include statutory value-added tax where it applies. The invoice shows it for each service.'
      ),
      p(
        'Die Teilnahmegebühr umfasst den Preis der gewählten Ticketart und aller dazu gewählten Extras.',
        'The participation fee comprises the price of the chosen ticket type and of all extras chosen with it.'
      ),
      p(
        'Die Zahlung ist mit Abschluss der Buchung fällig. Bei bewerbungspflichtigen, kostenpflichtigen Angeboten kann die Teilnahmegebühr bereits im Rahmen der Bewerbung erhoben werden.',
        'Payment is due upon completion of the booking. For paid offerings that require an application, the participation fee may already be collected as part of the application.'
      ),
      p(
        'Die Zahlungsabwicklung erfolgt über externe Zahlungsdienstleister (z. B. Stripe).',
        'Payment processing is handled through external payment service providers (e.g., Stripe).'
      ),
      p(
        'Wird die Bewerbung nicht berücksichtigt, wird die bereits gezahlte Teilnahmegebühr vollständig und unverzüglich zurückerstattet.',
        'If the application is not considered, the participation fee already paid will be fully and immediately refunded.'
      ),
      p(
        'Erstattungen gehen immer an den/die Käufer:in, und zwar auf das ursprünglich verwendete Zahlungsmittel. Wurde per Lastschrift bezahlt und ist der Betrag noch nicht beim Anbieter eingegangen, erfolgt die Erstattung unverzüglich nach dem Eingang.',
        'Refunds always go to the Buyer, to the original payment method used. If payment was made by direct debit and the provider has not yet received the amount, the refund is made immediately after it is received.'
      ),
    ],
  },
  {
    title: { de: 'Datenerhebung, Zahlungsabwicklung & Drittanbieter', en: 'Data Collection, Payment Processing & Third Parties' },
    paragraphs: [
      p(
        'Bei Buchungen über ein Ticket und bei Anmeldungen ohne Bewerbung erhebt EduHub die Angaben zur Buchung oder Bewerbung selbst, einschließlich der Antworten auf Fragen zum Angebot.',
        'For bookings with a ticket and for registrations without an application, EduHub itself collects the details of the booking or application, including the answers to questions about the offering.'
      ),
      p(
        'Fragebögen für Bewerbungen auf kostenfreie Angebote sowie für Onboarding und Evaluation werden innerhalb der Plattform EduHub bereitgestellt. Hierfür wird das Tool „Formbricks“ als technischer Dienstleister eingesetzt.',
        'Questionnaires for applications to free offerings as well as for onboarding and evaluation are provided within the EduHub platform. For this purpose, the tool "Formbricks" is used as a technical service provider.'
      ),
      p(
        'Zahlungsdaten werden ausschließlich über zertifizierte Zahlungsdienstleister (z. B. Stripe) verarbeitet.',
        'Payment data is processed exclusively through certified payment service providers (e.g., Stripe).'
      ),
      p(
        'Der Anbieter hat keinen Zugriff auf vollständige Zahlungsdaten (z. B. Kreditkartennummern).',
        'The provider does not have access to complete payment data (e.g., credit card numbers).'
      ),
      p('Weitere Informationen finden sich in der [[Datenschutzerklärung]].', 'Further information can be found in the [[Privacy Policy]].'),
    ],
  },
  {
    // Statutory model text (Anlage 1 zu Art. 246a § 1 Abs. 2 EGBGB) with the "Du" of EduHub.
    id: 'withdrawal',
    title: { de: 'Widerrufsrecht', en: 'Right of Withdrawal' },
    paragraphs: [
      p(
        'Käufer:innen, die Verbraucher:innen sind, haben bei kostenpflichtigen Angeboten ein gesetzliches Widerrufsrecht von 14 Tagen. Es besteht unabhängig von der Stornierung nach § 7.',
        'Buyers who are consumers have a statutory right of withdrawal of 14 days for paid offerings. It exists independently of cancellation under § 7.'
      ),
      p(
        'Das Widerrufsrecht besteht nicht bei Verträgen über Dienstleistungen im Zusammenhang mit Freizeitbetätigungen, wenn der Vertrag dafür einen bestimmten Termin oder Zeitraum vorsieht (§ 312g Abs. 2 Nr. 9 BGB), zum Beispiel bei einem Konzert. Ob das Widerrufsrecht für ein Angebot besteht, steht vor der Bezahlung bei der Bestellung und in der Bestätigung per E-Mail.',
        'There is no right of withdrawal for contracts on services related to leisure activities if the contract provides for a specific date or period of performance (§ 312g para. 2 no. 9 BGB), for example a concert. Whether the right of withdrawal applies to an offering is stated with the order before payment and in the confirmation by email.'
      ),
      strong('Widerrufsbelehrung', 'Withdrawal Instructions'),
      strong('Widerrufsrecht:', 'Right of withdrawal:'),
      p(
        'Du hast das Recht, binnen 14 Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt 14 Tage ab dem Tag des Vertragsschlusses (§ 3).',
        'You have the right to withdraw from this contract within 14 days without giving any reason. The withdrawal period is 14 days from the day the contract is formed (§ 3).'
      ),
      p(
        'Um dein Widerrufsrecht auszuüben, musst du uns (Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, E-Mail: edu@opencampus.sh) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über deinen Entschluss, diesen Vertrag zu widerrufen, informieren. Du kannst dafür das Muster-Widerrufsformular unten verwenden, das jedoch nicht vorgeschrieben ist.',
        'To exercise your right of withdrawal, you must inform us (Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, Germany, email: edu@opencampus.sh) of your decision to withdraw from this contract by a clear statement (e.g., a letter sent by post or an email). You can use the model withdrawal form below, but it is not obligatory.'
      ),
      p(
        'Du kannst deinen Widerruf auch online erklären: Am Ende jeder Seite von EduHub findest du die Funktion „Vertrag widerrufen“ (edu.opencampus.sh/withdrawal). Nutzt du sie, bestätigen wir dir unverzüglich per E-Mail den Eingang mit Inhalt, Datum und Uhrzeit deines Widerrufs. Sie zeigt Bestellungen von Tickets, die du mit deinem Nutzerkonto bezahlt hast; für alle anderen Buchungen genügt eine E-Mail.',
        'You can also withdraw online: at the bottom of every EduHub page you will find the function "Withdraw from contract" (edu.opencampus.sh/en/withdrawal). If you use it, we confirm receipt by email without delay, with the content, date and time of your withdrawal. It shows ticket orders you paid for with your user account; for all other bookings an email is enough.'
      ),
      p(
        'Zur Wahrung der Widerrufsfrist reicht es aus, dass du die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absendest.',
        'To meet the withdrawal deadline, it is sufficient to send your communication concerning the exercise of the right of withdrawal before the withdrawal period has expired.'
      ),
      strong('Folgen des Widerrufs:', 'Effects of withdrawal:'),
      p(
        'Wenn du diesen Vertrag widerrufst, haben wir dir alle Zahlungen, die wir von dir erhalten haben, unverzüglich und spätestens binnen 14 Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über deinen Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das du bei der ursprünglichen Transaktion eingesetzt hast, es sei denn, mit dir wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden dir wegen dieser Rückzahlung Entgelte berechnet.',
        'If you withdraw from this contract, we shall reimburse all payments received from you without undue delay and in any event not later than 14 days from the day on which we are informed of your decision to withdraw from this contract. We will use the same means of payment that you used for the initial transaction, unless expressly agreed otherwise with you; in any event, you will not incur any fees as a result of this reimbursement.'
      ),
      p(
        'Der Widerruf gilt für alle Tickets der Bestellung. Hat das Angebot schon begonnen, ziehen wir dafür nichts ab.',
        'The withdrawal covers all tickets of the order. If the offering has already started, we do not deduct anything for that.'
      ),
      strong('Vorzeitiges Erlöschen des Widerrufsrechts:', 'Early expiry of the right of withdrawal:'),
      p(
        'Das Widerrufsrecht erlischt vorzeitig, wenn der Anbieter die Leistung vollständig erbracht hat und du vor Beginn der Leistung ausdrücklich zugestimmt hast, dass er vor Ablauf der Widerrufsfrist damit beginnt, und bestätigt hast, dass du weißt, dass dein Widerrufsrecht mit der vollständigen Erbringung erlischt.',
        'The right of withdrawal expires early if the provider has fully performed the service and, before performance began, you expressly agreed that it may begin before the withdrawal period expires and confirmed that you know your right of withdrawal ends once the service is fully performed.'
      ),
      strong('Muster-Widerrufsformular:', 'Model withdrawal form:'),
      p(
        '(Wenn du den Vertrag widerrufen willst, fülle bitte dieses Formular aus und sende es zurück.) An Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, E-Mail: edu@opencampus.sh: Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung (*) – Bestellt am (*) – Name des/der Verbraucher(s) – Anschrift des/der Verbraucher(s) – Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier) – Datum – (*) Unzutreffendes streichen.',
        '(Complete and return this form only if you wish to withdraw from the contract.) To Campus Business Box e.V., Fraunhoferstraße 13, 24118 Kiel, Germany, email: edu@opencampus.sh: I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract for the provision of the following service (*) – Ordered on (*) – Name of consumer(s) – Address of consumer(s) – Signature of consumer(s) (only if this form is notified on paper) – Date – (*) Delete as appropriate.'
      ),
    ],
  },
  {
    title: { de: 'Zurückziehen einer Bewerbung und Stornierung', en: 'Retracting an Application and Cancellation' },
    paragraphs: [
      p(
        'Bei bewerbungspflichtigen Angeboten können Bewerber:innen ihre Bewerbung bis zur Teilnahmebestätigung durch den Anbieter (§ 3) jederzeit kostenfrei zurückziehen. Die bereits gezahlte Teilnahmegebühr wird in diesem Fall vollständig zurückerstattet. Wer vor der Entscheidung sein Nutzerkonto löscht, zieht damit auch die Bewerbung zurück.',
        'For offerings that require an application, applicants may retract their application free of charge at any time until the provider confirms their participation (§ 3). In this case, the participation fee already paid will be fully refunded. Anyone who deletes their user account before the decision thereby also retracts the application.'
      ),
      p(
        'Nach Vertragsschluss kann der/die Käufer:in jedes Ticket einer Bestellung einzeln stornieren. Eine Person, für die ein Ticket gebucht wurde, kann beim Anbieter die Stornierung ihres Tickets anfragen; eine Erstattung geht auch dann an den/die Käufer:in. Dafür gelten die beiden folgenden Absätze.',
        'After contract formation, the Buyer can cancel each ticket of an order individually. A person for whom a ticket was booked can ask the provider to cancel their ticket; any refund still goes to the Buyer. The following two paragraphs apply.'
      ),
      p(
        'Eine kostenfreie Stornierung ist bis 14 Tage vor Beginn des Angebots möglich.',
        'Free cancellation is possible up to 14 days before the start of the offering.'
      ),
      p(
        'Bei späterer Stornierung besteht kein Anspruch auf Rückerstattung, es sei denn, es liegt ein wichtiger Grund vor (z. B. Krankheit). Dem/der Käufer:in bleibt der Nachweis gestattet, dass dem Anbieter durch die Stornierung kein oder ein wesentlich geringerer Schaden entstanden ist als die Teilnahmegebühr; erstattet wird dann der Unterschied.',
        'For later cancellations, there is no right to a refund unless there is an important reason (e.g., illness). The Buyer may prove that the cancellation caused the provider no damage, or substantially less damage than the participation fee; the difference is then refunded.'
      ),
      p(
        'Statt zu stornieren, kann der/die Käufer:in bis zum Beginn des Angebots ohne Mehrkosten eine andere Person benennen, die das Ticket übernimmt. Dafür genügt eine E-Mail an den Anbieter. Bei bewerbungspflichtigen Angeboten muss der Anbieter der Person zustimmen.',
        'Instead of cancelling, the Buyer can name another person to take over the ticket until the offering starts, at no extra cost. An email to the provider is enough. For offerings that require an application, the provider must agree to the person.'
      ),
      p(
        'Bei Absage durch den Anbieter wird die Teilnahmegebühr vollständig erstattet.',
        'If cancelled by the provider, the participation fee will be fully refunded.'
      ),
    ],
  },
  {
    title: { de: 'Teilnahme & Ausschluss', en: 'Participation & Exclusion' },
    paragraphs: [
      p(
        'Teilnehmende sind verpflichtet, die organisatorischen Hinweise zu beachten und sich respektvoll zu verhalten.',
        'Participants are required to observe organizational instructions and behave respectfully.'
      ),
      p(
        'Bei schwerwiegenden Verstößen kann ein Ausschluss erfolgen. Ein Anspruch auf Rückerstattung besteht in diesem Fall nicht.',
        'In case of serious violations, exclusion may occur. There is no right to a refund in this case.'
      ),
    ],
  },
  {
    title: { de: 'Haftung', en: 'Liability' },
    paragraphs: [
      p(
        'Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit.',
        'The provider is liable without limitation for intent and gross negligence as well as for injury to life, body, or health.'
      ),
      p(
        'Bei leichter Fahrlässigkeit haftet der Anbieter nur bei Verletzung wesentlicher Vertragspflichten und begrenzt auf den vorhersehbaren Schaden.',
        'For slight negligence, the provider is only liable for breach of essential contractual obligations and limited to foreseeable damage.'
      ),
    ],
  },
  {
    title: { de: 'Datenschutz', en: 'Data Protection' },
    paragraphs: [
      p(
        'Die Verarbeitung personenbezogener Daten erfolgt gemäß der [[Datenschutzerklärung]], die integraler Bestandteil dieses Vertrags ist.',
        'The processing of personal data is carried out in accordance with the [[Privacy Policy]], which is an integral part of this contract.'
      ),
    ],
  },
  {
    title: { de: 'Schlussbestimmungen', en: 'Final Provisions' },
    paragraphs: [
      p('Es gilt deutsches Recht.', 'German law applies.'),
      p('Gerichtsstand ist Kiel, soweit gesetzlich zulässig.', 'The place of jurisdiction is Kiel, insofar as legally permissible.'),
      p(
        'Sollten einzelne Bestimmungen unwirksam sein, bleibt die Wirksamkeit der übrigen Regelungen unberührt.',
        'Should individual provisions be invalid, the validity of the remaining provisions shall remain unaffected.'
      ),
    ],
  },
];

/**
 * "Stand: 28. Dezember 2026" / "As of: December 28, 2026".
 * @param {'de' | 'en'} locale
 */
export const termsAsOf = (locale) => {
  const date = new Date(`${TERMS_VERSION}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
  return locale === 'en' ? `As of: ${date}` : `Stand: ${date}`;
};

/** @param {string} text */
const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * The whole terms as HTML for a mail, with their date.
 * @param {'de' | 'en'} locale
 * @param {string} privacyUrl
 */
export const termsHtml = (locale, privacyUrl) =>
  [
    `<p><strong>${locale === 'en' ? 'Terms and Conditions' : 'Allgemeine Geschäftsbedingungen (AGB)'}</strong></p>`,
    ...TERMS_SECTIONS.flatMap(({ title, paragraphs }, index) => [
      `<h2>§ ${index + 1} ${escapeHtml(title[locale])}</h2>`,
      ...paragraphs.map(({ text, strong: isStrong }) => {
        const html = escapeHtml(text[locale]).replace(/\[\[(.+?)\]\]/g, `<a href="${privacyUrl}">$1</a>`);
        return isStrong ? `<p><strong>${html}</strong></p>` : `<p>${html}</p>`;
      }),
    ]),
    `<p>${termsAsOf(locale)}</p>`,
  ].join('\n');

/**
 * Whether an order can be withdrawn from, in German and English, for the mail that confirms it: § 6
 * of the terms refers to it. Empty when it was not recorded (a booking without a Ticket).
 * @param {{ rightOfWithdrawal?: boolean | null, earlyStartAcceptedAt?: string | null } | null | undefined} order
 * @param {string} portalUrl
 */
export const withdrawalNoteHtml = (order, portalUrl) => {
  if (order?.rightOfWithdrawal == null) return '';
  if (!order.rightOfWithdrawal) {
    return (
      '<p><strong>Widerrufsrecht:</strong> Für diese Bestellung besteht kein Widerrufsrecht, weil es um eine Freizeitveranstaltung mit festem Termin geht (§ 312g Abs. 2 Nr. 9 BGB).</p>\n' +
      '<p><strong>Right of withdrawal:</strong> There is no right of withdrawal for this order, because it is for a leisure event on a fixed date (§ 312g para. 2 no. 9 BGB).</p>\n'
    );
  }
  const early = {
    de: ' Du hast verlangt, dass das Angebot schon vor Ablauf der Widerrufsfrist beginnt, und bestätigt, dass Dein Widerrufsrecht erlischt, sobald es vollständig erbracht ist.',
    en: ' You asked for the offering to start before the withdrawal period ends and confirmed that your right of withdrawal ends once it has been fully provided.',
  };
  /** @param {'de' | 'en'} locale */
  const consent = (locale) => (order.earlyStartAcceptedAt ? early[locale] : '');
  return (
    `<p><strong>Widerrufsrecht:</strong> Als Verbraucher:in kannst Du diese Bestellung binnen 14 Tagen ab Vertragsschluss widerrufen, zum Beispiel hier: <a href="${portalUrl}/withdrawal">Vertrag widerrufen</a>. Die Widerrufsbelehrung steht unten in § 6 der AGB.${consent('de')}</p>\n` +
    `<p><strong>Right of withdrawal:</strong> As a consumer you can withdraw from this order within 14 days of the contract being formed, for example here: <a href="${portalUrl}/en/withdrawal">Withdraw from contract</a>. The withdrawal instructions are in § 6 of the terms.${consent('en')}</p>\n`
  );
};
