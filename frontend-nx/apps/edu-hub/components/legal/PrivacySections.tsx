import Link from 'next/link';
import { useRouter } from 'next/router';
import { FC, ReactNode } from 'react';

import { useRoleQuery } from '../../hooks/authedQuery';
import { GUEST_DATA_RETENTION_MONTHS } from '../../queries/guestRegistration';
import { GuestDataRetentionMonths } from '../../queries/__generated__/GuestDataRetentionMonths';
import { AuthRoles } from '../../types/enums';
import { PRIVACY_POLICY_VERSION } from './privacyPolicyVersion';

/**
 * The privacy policy, as composable sections shared by the edu-hub and StuJo
 * apps (StuJo reaches them through the `@eduhub/*` alias).
 *
 * Both sites are run by Campus Business Box e.V. and share this wording, but
 * they do NOT do the same things: StuJo loads no Plausible or Formbricks and
 * has no courses, guest registrations or newsletter,
 * while only StuJo publishes job postings. A single rendered document would
 * therefore have to claim processing that does not happen on one of the two
 * domains. Each page instead composes the sections that apply to it and passes
 * its own section number -- see `pages/privacy/index.tsx` here and
 * `apps/stujo/pages/datenschutz.tsx`.
 *
 * Consequences for anyone editing this file:
 *
 *   - Never cross-reference a section by NUMBER. The numbers differ per app.
 *     Name the section instead.
 *   - Colours must come from the `--eduhub-*` token classes
 *     (`text-label-primary`, `text-label-secondary`). StuJo redefines those
 *     tokens to dark-on-light in its own `globals.css`; a literal `text-white`
 *     would be invisible there.
 *   - The whole document lives in this one file on purpose. Consent recorded
 *     in `CourseEnrollment.termsAcceptedAt` / `JobPosting.termsAcceptedAt` is
 *     proven by recovering the accepted version with
 *     `git log --until=<timestamp> -- <this file>`, which only works while the
 *     text is in git and not spread across many files.
 *     Process: docs/LEGAL_DOCUMENTS.md.
 *   - Bump PRIVACY_POLICY_VERSION (privacyPolicyVersion.ts) whenever the text
 *     changes; it is the date `PrivacyAsOfDate` shows.
 */

type SectionProps = { n: number };

const useIsEnglish = () => useRouter().locale === 'en';

/** Matches the fallback the retention job itself uses when the setting is unreadable. */
const DEFAULT_GUEST_RETENTION_MONTHS = 12;

export const PrivacyOverview: FC<SectionProps & { imprintHref: string; children?: ReactNode }> = ({
  n,
  imprintHref,
  children,
}) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Data Protection at a Glance' : 'Datenschutz auf einen Blick'}
      </h2>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'General Information' : 'Allgemeine Hinweise'}</h3>
      <p>
        {isEnglish
          ? 'The following information provides a simple overview of what happens to your personal data when you visit this website. Personal data is any data with which you can be personally identified. Detailed information on the subject of data protection can be found in our privacy policy listed below this text.'
          : 'Die folgenden Hinweise geben einen einfachen Überblick darüber, was mit deinen personenbezogenen Daten passiert, wenn du diese Website besuchst. Personenbezogene Daten sind alle Daten, mit denen du persönlich identifiziert werden kannst. Ausführliche Informationen zum Thema Datenschutz entnimmst du unserer unter diesem Text aufgeführten Datenschutzerklärung.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Data Collection on This Website' : 'Datenerfassung auf dieser Website'}
      </h3>
      <p>
        <strong>
          {isEnglish
            ? 'Who is responsible for data collection on this website?'
            : 'Wer ist verantwortlich für die Datenerfassung auf dieser Website?'}
        </strong>
      </p>
      <p>
        {isEnglish
          ? 'Data processing on this website is carried out by Campus Business Box e.V., Fraunhoferstr. 13, 24118 Kiel.'
          : 'Die Datenverarbeitung auf dieser Website erfolgt durch den Campus Business Box e.V., Fraunhoferstr. 13, 24118 Kiel.'}
      </p>
      <p>
        <strong>{isEnglish ? 'How do we collect your data?' : 'Wie erfassen wir deine Daten?'}</strong>
      </p>
      <p>
        {isEnglish
          ? 'Your data is collected, on the one hand, by you providing it to us. This can be, for example, data that you enter into a contact form.'
          : 'Deine Daten werden zum einen dadurch erhoben, dass du uns diese mitteilst. Hierbei kann es sich z. B. um Daten handeln, die du in ein Kontaktformular eingibst.'}
      </p>
      <p>
        {isEnglish
          ? 'Other data is collected automatically or after your consent when you visit the website by our IT systems. This is mainly technical data (e.g., internet browser, operating system, or time of page access). This data is collected automatically as soon as you enter this website.'
          : 'Andere Daten werden automatisch oder nach deiner Einwilligung beim Besuch der Website durch unsere IT-Systeme erfasst. Das sind vor allem technische Daten (z. B. Internetbrowser, Betriebssystem oder Uhrzeit des Seitenaufrufs). Die Erfassung dieser Daten erfolgt automatisch, sobald du diese Website betrittst.'}
      </p>
      <p>
        <strong>{isEnglish ? 'What do we use your data for?' : 'Wofür nutzen wir deine Daten?'}</strong>
      </p>
      <p>
        {isEnglish
          ? 'Some of the data is collected to ensure error-free provision of the website. Other data may be used to analyze your user behavior.'
          : 'Ein Teil der Daten wird erhoben, um eine fehlerfreie Bereitstellung der Website zu gewährleisten. Andere Daten können zur Analyse deines Nutzerverhaltens verwendet werden.'}
      </p>
      <p>
        <strong>
          {isEnglish ? 'What rights do you have regarding your data?' : 'Welche Rechte hast du bezüglich deiner Daten?'}
        </strong>
      </p>
      <p>
        {isEnglish
          ? 'You have the right to receive information free of charge at any time about the origin, recipient, and purpose of your stored personal data. You also have the right to request the correction or deletion of this data. If you have given consent to data processing, you can revoke this consent at any time for the future. You also have the right to request the restriction of processing of your personal data under certain circumstances. Furthermore, you have the right to lodge a complaint with the competent supervisory authority.'
          : 'Du hast jederzeit das Recht unentgeltlich Auskunft über Herkunft, Empfänger und Zweck deiner gespeicherten personenbezogenen Daten zu erhalten. Du hast außerdem ein Recht, die Berichtigung oder Löschung dieser Daten zu verlangen. Wenn du eine Einwilligung zur Datenverarbeitung erteilt hast, kannst du diese Einwilligung jederzeit für die Zukunft widerrufen. Außerdem hast du das Recht, unter bestimmten Umständen die Einschränkung der Verarbeitung deiner personenbezogenen Daten zu verlangen. Des Weiteren steht dir ein Beschwerderecht bei der zuständigen Aufsichtsbehörde zu.'}
      </p>
      <p>
        {isEnglish
          ? 'For this purpose and for further questions on the subject of data protection, you can contact us at any time at the address given in the '
          : 'Hierzu sowie zu weiteren Fragen zum Thema Datenschutz kannst du dich jederzeit unter der im '}
        <Link href={imprintHref} className="underline hover:text-label-secondary">
          {isEnglish ? 'Imprint' : 'Impressum'}
        </Link>
        {isEnglish ? '.' : ' angegebenen Adresse an uns wenden.'}
      </p>
      {children}
    </>
  );
};

export const PrivacyOverviewTracking: FC = () => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Analysis Tools and Third-Party Tools' : 'Analyse-Tools und Tools von Drittanbietern'}
      </h3>
      <p>
        {isEnglish
          ? 'When you visit this website, we collect anonymous, aggregated usage statistics with Plausible Analytics. No cookies are set for this and no information is stored on your device. Details can be found in the section on web analytics of this privacy policy.'
          : 'Beim Besuch dieser Website erfassen wir mit Plausible Analytics anonyme, zusammengefasste Nutzungsstatistiken. Dabei werden keine Cookies gesetzt und keine Informationen auf deinem Endgerät gespeichert. Details findest du im Abschnitt zur Webanalyse dieser Datenschutzerklärung.'}
      </p>
    </>
  );
};

export const PrivacyHosting: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Hosting' : 'Hosting'}
      </h2>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'Google Cloud Platform' : 'Google Cloud Platform'}</h3>
      <p>
        {isEnglish
          ? 'This website is hosted on Google Cloud Platform (GCP). The provider is Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Ireland.'
          : 'Diese Website wird auf der Google Cloud Platform (GCP) gehostet. Anbieter ist die Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland.'}
      </p>
      <p>
        {isEnglish
          ? 'The personal data collected on this website is stored on Google servers. This may include IP addresses, contact requests, meta and communication data, contract data, contact details, names, website access, and other data generated via a website.'
          : 'Die personenbezogenen Daten, die auf dieser Website erfasst werden, werden auf Servern von Google gespeichert. Hierbei kann es sich v. a. um IP-Adressen, Kontaktanfragen, Meta- und Kommunikationsdaten, Vertragsdaten, Kontaktdaten, Namen, Webseitenzugriffe und sonstige Daten, die über eine Website generiert werden, handeln.'}
      </p>
      <p>
        {isEnglish
          ? 'The use of Google Cloud Platform is for the purpose of contract fulfillment towards our potential and existing customers (Art. 6 para. 1 lit. b GDPR) and in the interest of a secure, fast, and efficient provision of our online offer by a professional provider (Art. 6 para. 1 lit. f GDPR).'
          : 'Der Einsatz von Google Cloud Platform erfolgt zum Zwecke der Vertragserfüllung gegenüber unseren potenziellen und bestehenden Kunden (Art. 6 Abs. 1 lit. b DSGVO) und im Interesse einer sicheren, schnellen und effizienten Bereitstellung unseres Online-Angebots durch einen professionellen Anbieter (Art. 6 Abs. 1 lit. f DSGVO).'}
      </p>
      <p>
        {isEnglish
          ? 'Data processing takes place on servers within the European Union (EU region europe-west).'
          : 'Die Datenverarbeitung erfolgt auf Servern innerhalb der Europäischen Union (EU-Region europe-west).'}
      </p>
      <p>
        {isEnglish
          ? 'We operate further services ourselves on this infrastructure, in particular the login system and the online surveys used to record attendance. No data is passed to other providers for these.'
          : 'Weitere Dienste betreiben wir selbst auf dieser Infrastruktur, insbesondere das Anmeldesystem (Login) und die Online-Umfragen zur Erfassung der Anwesenheit. Dafür werden keine Daten an weitere Anbieter weitergegeben.'}
      </p>
      <p>
        {isEnglish
          ? 'A contract for data processing (DPA) exists with Google in accordance with Art. 28 GDPR.'
          : 'Mit Google besteht ein Vertrag zur Auftragsverarbeitung (AVV) gemäß Art. 28 DSGVO.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://cloud.google.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://cloud.google.com/privacy
        </a>
      </p>
    </>
  );
};

export const PrivacyGeneralInfo: FC<SectionProps & { imprintHref: string }> = ({ n, imprintHref }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}.{' '}
        {isEnglish ? 'General Information and Mandatory Information' : 'Allgemeine Hinweise und Pflichtinformationen'}
      </h2>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'Data Protection' : 'Datenschutz'}</h3>
      <p>
        {isEnglish
          ? 'The operators of these pages take the protection of your personal data very seriously. We treat your personal data confidentially and in accordance with the statutory data protection regulations and this privacy policy.'
          : 'Die Betreiber dieser Seiten nehmen den Schutz deiner persönlichen Daten sehr ernst. Wir behandeln deine personenbezogenen Daten vertraulich und entsprechend der gesetzlichen Datenschutzvorschriften sowie dieser Datenschutzerklärung.'}
      </p>
      <p>
        {isEnglish
          ? 'When you use this website, various personal data is collected. Personal data is data with which you can be personally identified. This privacy policy explains what data we collect and what we use it for. It also explains how and for what purpose this happens.'
          : 'Wenn du diese Website benutzt, werden verschiedene personenbezogene Daten erhoben. Personenbezogene Daten sind Daten, mit denen du persönlich identifiziert werden kannst. Die vorliegende Datenschutzerklärung erläutert, welche Daten wir erheben und wofür wir sie nutzen. Sie erläutert auch, wie und zu welchem Zweck das geschieht.'}
      </p>
      <p>
        {isEnglish
          ? 'We point out that data transmission on the Internet (e.g., when communicating by email) can have security gaps. Complete protection of data against access by third parties is not possible.'
          : 'Wir weisen darauf hin, dass die Datenübertragung im Internet (z. B. bei der Kommunikation per E-Mail) Sicherheitslücken aufweisen kann. Ein lückenloser Schutz der Daten vor dem Zugriff durch Dritte ist nicht möglich.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Note on the Responsible Party' : 'Hinweis zur verantwortlichen Stelle'}
      </h3>
      <p>
        {isEnglish
          ? 'The responsible party for data processing on this website is:'
          : 'Die verantwortliche Stelle für die Datenverarbeitung auf dieser Website ist:'}
      </p>
      <p>
        Campus Business Box e.V.
        <br />
        Fraunhoferstr. 13
        <br />
        24118 Kiel
      </p>
      <p>
        {isEnglish ? 'Phone' : 'Telefon'}: +49 (0) 431 9089 4380
        <br />
        Email: <a href="mailto:edu@opencampus.sh">edu @ opencampus.sh</a>
      </p>
      <p>
        {isEnglish
          ? 'The responsible party is the natural or legal person who alone or jointly with others decides on the purposes and means of processing personal data (e.g., names, email addresses, etc.).'
          : 'Verantwortliche Stelle ist die natürliche oder juristische Person, die allein oder gemeinsam mit anderen über die Zwecke und Mittel der Verarbeitung von personenbezogenen Daten (z. B. Namen, E-Mail-Adressen o. Ä.) entscheidet.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish
          ? 'Revocation of Your Consent to Data Processing'
          : 'Widerruf deiner Einwilligung zur Datenverarbeitung'}
      </h3>
      <p>
        {isEnglish
          ? 'Many data processing operations are only possible with your express consent. You can revoke consent you have already given at any time. An informal email to us is sufficient for this. The lawfulness of the data processing carried out until the revocation remains unaffected by the revocation.'
          : 'Viele Datenverarbeitungsvorgänge sind nur mit deiner ausdrücklichen Einwilligung möglich. Du kannst eine bereits erteilte Einwilligung jederzeit widerrufen. Dazu reicht eine formlose Mitteilung per E-Mail an uns. Die Rechtmäßigkeit der bis zum Widerruf erfolgten Datenverarbeitung bleibt vom Widerruf unberührt.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish
          ? 'Right to Object to Data Collection in Special Cases and to Direct Advertising (Art. 21 GDPR)'
          : 'Widerspruchsrecht gegen die Datenerhebung in besonderen Fällen sowie gegen Direktwerbung (Art. 21 DSGVO)'}
      </h3>
      {/* Art. 21(4) GDPR: the right to object must be pointed out explicitly and
          separately from other information. A framed box does that and stays
          readable; the template text used to set it in capitals instead.
          border-solid: StuJo runs without Tailwind preflight. */}
      <div className="my-3 p-4 rounded-lg border-2 border-solid border-border-primary">
        <p className="font-semibold">
          {isEnglish ? 'Important: you can object.' : 'Wichtig: Du kannst widersprechen.'}
        </p>
        <p className="mt-2">
          {isEnglish
            ? 'If data processing is carried out on the basis of Art. 6 para. 1 lit. e or f GDPR, you have the right to object to the processing of your personal data at any time for reasons arising from your particular situation; this also applies to profiling based on these provisions. The respective legal basis on which processing is based can be found in this privacy policy. If you object, we will no longer process your affected personal data unless we can demonstrate compelling legitimate grounds for processing that override your interests, rights, and freedoms, or the processing serves to assert, exercise, or defend legal claims (objection pursuant to Art. 21 para. 1 GDPR).'
            : 'Wenn die Datenverarbeitung auf Grundlage von Art. 6 Abs. 1 lit. e oder f DSGVO erfolgt, hast du jederzeit das Recht, aus Gründen, die sich aus deiner besonderen Situation ergeben, gegen die Verarbeitung deiner personenbezogenen Daten Widerspruch einzulegen; dies gilt auch für ein auf diese Bestimmungen gestütztes Profiling. Die jeweilige Rechtsgrundlage, auf der eine Verarbeitung beruht, entnimmst du dieser Datenschutzerklärung. Wenn du Widerspruch einlegst, werden wir deine betroffenen personenbezogenen Daten nicht mehr verarbeiten, es sei denn, wir können zwingende schutzwürdige Gründe für die Verarbeitung nachweisen, die deine Interessen, Rechte und Freiheiten überwiegen, oder die Verarbeitung dient der Geltendmachung, Ausübung oder Verteidigung von Rechtsansprüchen (Widerspruch nach Art. 21 Abs. 1 DSGVO).'}
        </p>
        <p className="mt-2">
          {isEnglish
            ? 'If your personal data is processed for the purpose of direct advertising, you have the right to object at any time to the processing of personal data concerning you for the purpose of such advertising; this also applies to profiling insofar as it is related to such direct advertising. If you object, your personal data will subsequently no longer be used for the purpose of direct advertising (objection pursuant to Art. 21 para. 2 GDPR).'
            : 'Werden deine personenbezogenen Daten verarbeitet, um Direktwerbung zu betreiben, so hast du das Recht, jederzeit Widerspruch gegen die Verarbeitung dich betreffender personenbezogener Daten zum Zwecke derartiger Werbung einzulegen; dies gilt auch für das Profiling, soweit es mit solcher Direktwerbung in Verbindung steht. Wenn du widersprichst, werden deine personenbezogenen Daten anschließend nicht mehr zum Zwecke der Direktwerbung verwendet (Widerspruch nach Art. 21 Abs. 2 DSGVO).'}
        </p>
      </div>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish
          ? 'Right to Lodge a Complaint with the Competent Supervisory Authority'
          : 'Beschwerderecht bei der zuständigen Aufsichtsbehörde'}
      </h3>
      <p>
        {isEnglish
          ? 'In the event of violations of the GDPR, data subjects have the right to lodge a complaint with a supervisory authority, in particular in the member state of their habitual residence, their place of work, or the place of the alleged violation. The right to lodge a complaint exists without prejudice to other administrative or judicial remedies.'
          : 'Im Falle von Verstößen gegen die DSGVO steht den Betroffenen ein Beschwerderecht bei einer Aufsichtsbehörde, insbesondere in dem Mitgliedstaat ihres gewöhnlichen Aufenthalts, ihres Arbeitsplatzes oder des Orts des mutmaßlichen Verstoßes zu. Das Beschwerderecht besteht unbeschadet anderweitiger verwaltungsrechtlicher oder gerichtlicher Rechtsbehelfe.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Right to Data Portability' : 'Recht auf Datenübertragbarkeit'}
      </h3>
      <p>
        {isEnglish
          ? 'You have the right to have data that we process automatically on the basis of your consent or in fulfillment of a contract handed over to you or to a third party in a common, machine-readable format. If you request the direct transfer of data to another responsible party, this will only be done insofar as it is technically feasible.'
          : 'Du hast das Recht, Daten, die wir auf Grundlage deiner Einwilligung oder in Erfüllung eines Vertrags automatisiert verarbeiten, an dich oder an einen Dritten in einem gängigen, maschinenlesbaren Format aushändigen zu lassen. Sofern du die direkte Übertragung der Daten an einen anderen Verantwortlichen verlangst, erfolgt dies nur, soweit es technisch machbar ist.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'SSL or TLS Encryption' : 'SSL- bzw. TLS-Verschlüsselung'}
      </h3>
      <p>
        {isEnglish
          ? 'This site uses SSL or TLS encryption for security reasons and to protect the transmission of confidential content, such as orders or requests that you send to us as the site operator. You can recognize an encrypted connection by the fact that the address line of the browser changes from "http://" to "https://" and by the lock symbol in your browser line.'
          : 'Diese Seite nutzt aus Sicherheitsgründen und zum Schutz der Übertragung vertraulicher Inhalte, wie zum Beispiel Bestellungen oder Anfragen, die du an uns als Seitenbetreiber sendest, eine SSL- bzw. TLS-Verschlüsselung. Eine verschlüsselte Verbindung erkennst du daran, dass die Adresszeile des Browsers von „http://" auf „https://" wechselt und an dem Schloss-Symbol in deiner Browserzeile.'}
      </p>
      <p>
        {isEnglish
          ? 'If SSL or TLS encryption is activated, the data you transmit to us cannot be read by third parties.'
          : 'Wenn die SSL- bzw. TLS-Verschlüsselung aktiviert ist, können die Daten, die du an uns übermittelst, nicht von Dritten mitgelesen werden.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Information, Deletion, and Correction' : 'Auskunft, Löschung und Berichtigung'}
      </h3>
      <p>
        {isEnglish
          ? 'Within the framework of the applicable legal provisions, you have the right to free information about your stored personal data, its origin and recipient, and the purpose of data processing and, if applicable, a right to correction or deletion of this data at any time. For this purpose and for further questions on the subject of personal data, you can contact us at any time at the address given in the '
          : 'Du hast im Rahmen der geltenden gesetzlichen Bestimmungen jederzeit das Recht auf unentgeltliche Auskunft über deine gespeicherten personenbezogenen Daten, deren Herkunft und Empfänger und den Zweck der Datenverarbeitung und ggf. ein Recht auf Berichtigung oder Löschung dieser Daten. Hierzu sowie zu weiteren Fragen zum Thema personenbezogene Daten kannst du dich jederzeit unter der im '}
        <Link href={imprintHref} className="underline hover:text-label-secondary">
          {isEnglish ? 'Imprint' : 'Impressum'}
        </Link>
        {isEnglish ? '.' : ' angegebenen Adresse an uns wenden.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Deleting Your Account' : 'Löschen deines Kontos'}
      </h3>
      <p>
        {isEnglish
          ? 'You can delete your account yourself at any time at the end of your profile. We then delete or anonymize your profile data, your profile picture, your certificates (please download them beforehand), your motivation letters and questionnaire answers, your newsletter subscriptions and job alerts, and the emails sent to you. Your login account is removed and your chat account is deactivated.'
          : 'Du kannst dein Konto jederzeit selbst am Ende deines Profils löschen. Wir löschen bzw. anonymisieren dann deine Profildaten, dein Profilbild, deine Zertifikate (bitte lade sie vorher herunter), deine Motivationsschreiben und Fragebogenantworten, deine Newsletter-Abonnements und Job-Benachrichtigungen sowie die an dich versandten E-Mails. Dein Login-Konto wird entfernt und dein Chat-Konto deaktiviert.'}
      </p>
      <p>
        {isEnglish
          ? 'We keep invoices and payment records for the statutory retention periods (section 147 AO, section 257 HGB), anonymous statistics on participation, and content you created together with others (e.g. shared projects). Chat messages you have already sent remain in the course rooms but are hidden from people who join later. Data held by external services (e.g. Zoom or the email service) is deleted on request; please contact us for this. For the reports to funding organizations, your course registrations remain without your name and email address, together with the course site of your first attendance (e.g. Kiel or online), your occupation status, and whether and when a certificate was issued to you or withdrawn; the certificates themselves are deleted.'
          : 'Wir behalten Rechnungen und Zahlungsbelege für die gesetzlichen Aufbewahrungsfristen (§ 147 AO, § 257 HGB), anonyme Statistiken zur Teilnahme sowie Inhalte, die du gemeinsam mit anderen erstellt hast (z. B. gemeinsame Projekte). Bereits gesendete Chat-Nachrichten bleiben in den Kursräumen, werden aber für später Hinzukommende ausgeblendet. Daten bei externen Diensten (z. B. Zoom oder dem E-Mail-Dienst) löschen wir auf Anfrage; wende dich dazu an uns. Für die Berichte an Fördermittelgeber bleiben deine Kursanmeldungen ohne Namen und E-Mail-Adresse erhalten, zusammen mit dem Kursstandort deiner ersten Teilnahme (z. B. Kiel oder online), deinem Beschäftigungsstatus sowie der Angabe, ob und wann dir ein Zertifikat ausgestellt oder entzogen wurde; die Zertifikate selbst löschen wir.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Right to Restriction of Processing' : 'Recht auf Einschränkung der Verarbeitung'}
      </h3>
      <p>
        {isEnglish
          ? 'You have the right to request the restriction of processing of your personal data. For this purpose, you can contact us at any time at the address given in the '
          : 'Du hast das Recht, die Einschränkung der Verarbeitung deiner personenbezogenen Daten zu verlangen. Hierzu kannst du dich jederzeit unter der im '}
        <Link href={imprintHref} className="underline hover:text-label-secondary">
          {isEnglish ? 'Imprint' : 'Impressum'}
        </Link>
        {isEnglish
          ? '. The right to restriction of processing exists in the following cases:'
          : ' angegebenen Adresse an uns wenden. Das Recht auf Einschränkung der Verarbeitung besteht in folgenden Fällen:'}
      </p>
      <ul className="list-disc list-inside pl-5">
        <li>
          {isEnglish
            ? 'If you dispute the accuracy of your personal data stored with us, we usually need time to verify this. For the duration of the verification, you have the right to request the restriction of processing of your personal data.'
            : 'Wenn du die Richtigkeit deiner bei uns gespeicherten personenbezogenen Daten bestreitest, benötigen wir in der Regel Zeit, um dies zu überprüfen. Für die Dauer der Prüfung hast du das Recht, die Einschränkung der Verarbeitung deiner personenbezogenen Daten zu verlangen.'}
        </li>
        <li>
          {isEnglish
            ? 'If the processing of your personal data happened/is happening unlawfully, you can request the restriction of data processing instead of deletion.'
            : 'Wenn die Verarbeitung deiner personenbezogenen Daten unrechtmäßig geschah/geschieht, kannst du statt der Löschung die Einschränkung der Datenverarbeitung verlangen.'}
        </li>
        <li>
          {isEnglish
            ? 'If we no longer need your personal data, but you need it to exercise, defend, or assert legal claims, you have the right to request the restriction of processing of your personal data instead of deletion.'
            : 'Wenn wir deine personenbezogenen Daten nicht mehr benötigen, du sie jedoch zur Ausübung, Verteidigung oder Geltendmachung von Rechtsansprüchen benötigst, hast du das Recht, statt der Löschung die Einschränkung der Verarbeitung deiner personenbezogenen Daten zu verlangen.'}
        </li>
        <li>
          {isEnglish
            ? 'If you have lodged an objection pursuant to Art. 21 para. 1 GDPR, a balancing of interests between your and our interests must be carried out. As long as it has not yet been determined whose interests prevail, you have the right to request the restriction of processing of your personal data.'
            : 'Wenn du einen Widerspruch nach Art. 21 Abs. 1 DSGVO eingelegt hast, muss eine Abwägung zwischen deinen und unseren Interessen vorgenommen werden. Solange noch nicht feststeht, wessen Interessen überwiegen, hast du das Recht, die Einschränkung der Verarbeitung deiner personenbezogenen Daten zu verlangen.'}
        </li>
      </ul>
      <p>
        {isEnglish
          ? 'If you have restricted the processing of your personal data, this data may only be processed—apart from its storage—with your consent or for the assertion, exercise, or defense of legal claims or for the protection of the rights of another natural or legal person or for reasons of an important public interest of the European Union or a member state.'
          : 'Wenn du die Verarbeitung deiner personenbezogenen Daten eingeschränkt hast, dürfen diese Daten – von ihrer Speicherung abgesehen – nur mit deiner Einwilligung oder zur Geltendmachung, Ausübung oder Verteidigung von Rechtsansprüchen oder zum Schutz der Rechte einer anderen natürlichen oder juristischen Person oder aus Gründen eines wichtigen öffentlichen Interesses der Europäischen Union oder eines Mitgliedstaats verarbeitet werden.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Objection to Advertising Emails' : 'Widerspruch gegen Werbe-E-Mails'}
      </h3>
      <p>
        {isEnglish
          ? 'The use of contact data published within the framework of the imprint obligation for sending unsolicited advertising and information materials is hereby objected to. The operators of the pages expressly reserve the right to take legal action in the event of unsolicited sending of advertising information, such as spam emails.'
          : 'Der Nutzung von im Rahmen der Impressumspflicht veröffentlichten Kontaktdaten zur Übersendung von nicht ausdrücklich angeforderter Werbung und Informationsmaterialien wird hiermit widersprochen. Die Betreiber der Seiten behalten sich ausdrücklich rechtliche Schritte im Falle der unverlangten Zusendung von Werbeinformationen, etwa durch Spam-E-Mails, vor.'}
      </p>
    </>
  );
};

export const PrivacyDataCollection: FC<SectionProps & { children?: ReactNode }> = ({ n, children }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Data Collection on This Website' : 'Datenerfassung auf dieser Website'}
      </h2>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'Server Log Files' : 'Server-Log-Dateien'}</h3>
      <p>
        {isEnglish
          ? 'The provider of the pages automatically collects and stores information in so-called server log files, which your browser automatically transmits to us. These are:'
          : 'Der Provider der Seiten erhebt und speichert automatisch Informationen in so genannten Server-Log-Dateien, die dein Browser automatisch an uns übermittelt. Dies sind:'}
      </p>
      <ul className="list-disc list-inside pl-5">
        <li>{isEnglish ? 'Browser type and browser version' : 'Browsertyp und Browserversion'}</li>
        <li>{isEnglish ? 'Operating system used' : 'verwendetes Betriebssystem'}</li>
        <li>{isEnglish ? 'Referrer URL' : 'Referrer URL'}</li>
        <li>{isEnglish ? 'Hostname of the accessing computer' : 'Hostname des zugreifenden Rechners'}</li>
        <li>{isEnglish ? 'Time of server request' : 'Uhrzeit der Serveranfrage'}</li>
        <li>{isEnglish ? 'IP address' : 'IP-Adresse'}</li>
      </ul>
      <p>
        {isEnglish
          ? 'A combination of this data with other data sources is not carried out.'
          : 'Eine Zusammenführung dieser Daten mit anderen Datenquellen wird nicht vorgenommen.'}
      </p>
      <p>
        {isEnglish
          ? 'The collection of this data is based on Art. 6 para. 1 lit. f GDPR. The website operator has a legitimate interest in the technically error-free presentation and optimization of its website—for this purpose, the server log files must be collected.'
          : 'Die Erfassung dieser Daten erfolgt auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO. Der Websitebetreiber hat ein berechtigtes Interesse an der technisch fehlerfreien Darstellung und der Optimierung seiner Website – hierzu müssen die Server-Log-Files erfasst werden.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Request by Email, Phone, or Fax' : 'Anfrage per E-Mail, Telefon oder Telefax'}
      </h3>
      <p>
        {isEnglish
          ? 'If you contact us by email, phone, or fax, your request including all resulting personal data (name, request) will be stored and processed by us for the purpose of processing your request. We do not pass on this data without your consent.'
          : 'Wenn du uns per E-Mail, Telefon oder Telefax kontaktierst, wird deine Anfrage inklusive aller daraus hervorgehenden personenbezogenen Daten (Name, Anfrage) zum Zwecke der Bearbeitung deines Anliegens bei uns gespeichert und verarbeitet. Diese Daten geben wir nicht ohne deine Einwilligung weiter.'}
      </p>
      <p>
        {isEnglish
          ? 'The processing of this data is based on Art. 6 para. 1 lit. b GDPR if your request is related to the fulfillment of a contract or is necessary for the implementation of pre-contractual measures. In all other cases, the processing is based on our legitimate interest in the effective processing of the requests addressed to us (Art. 6 para. 1 lit. f GDPR) or on your consent (Art. 6 para. 1 lit. a GDPR) if this has been requested.'
          : 'Die Verarbeitung dieser Daten erfolgt auf Grundlage von Art. 6 Abs. 1 lit. b DSGVO, sofern deine Anfrage mit der Erfüllung eines Vertrags zusammenhängt oder zur Durchführung vorvertraglicher Maßnahmen erforderlich ist. In allen übrigen Fällen beruht die Verarbeitung auf unserem berechtigten Interesse an der effektiven Bearbeitung der an uns gerichteten Anfragen (Art. 6 Abs. 1 lit. f DSGVO) oder auf deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO) sofern diese abgefragt wurde.'}
      </p>
      <p>
        {isEnglish
          ? 'The data you send to us via contact requests will remain with us until you request deletion, revoke your consent to storage, or the purpose for data storage no longer applies (e.g., after your request has been processed). Mandatory legal provisions—in particular statutory retention periods—remain unaffected.'
          : 'Die von dir an uns per Kontaktanfragen übersandten Daten verbleiben bei uns, bis du uns zur Löschung aufforderst, deine Einwilligung zur Speicherung widerrufst oder der Zweck für die Datenspeicherung entfällt (z. B. nach abgeschlossener Bearbeitung deines Anliegens). Zwingende gesetzliche Bestimmungen – insbesondere gesetzliche Aufbewahrungsfristen – bleiben unberührt.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'Profile Information' : 'Profilinformationen'}</h3>
      <p>
        {isEnglish
          ? 'The website operator stores the profile data of your user account (name, email address and, where applicable, student status and university) in order to provide and support the services you use (Art. 6 para. 1 lit. f GDPR).'
          : 'Der Websitebetreiber speichert die Profildaten deines Nutzerkontos (Name, E-Mail-Adresse sowie ggf. Studentenstatus und Hochschule), um die von dir genutzten Angebote bereitzustellen und zu unterstützen (Art. 6 Abs. 1 lit. f DSGVO).'}
      </p>
      <p>
        {isEnglish
          ? 'Registration, login and password reset run through a login system that we operate ourselves (see "Hosting").'
          : 'Registrierung, Anmeldung und das Zurücksetzen des Passworts laufen über ein Anmeldesystem, das wir selbst betreiben (siehe „Hosting“).'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Registration and Login via Third-Party Providers (Single Sign-On)' : 'Registrierung und Login über Drittanbieter (Single Sign-On)'}
      </h3>
      <p>
        {isEnglish
          ? 'Instead of registering with your email address, you can register and log in with an existing account from one of the providers listed below. This only happens if you actively select the respective button. You are then redirected to the provider, log in there and are sent back to us. We only receive your name and email address as well as a technical identifier of your account with the provider, which we use to link the two accounts. The provider learns that you are logging in to our website.'
          : 'Statt dich mit deiner E-Mail-Adresse zu registrieren, kannst du dich mit einem bestehenden Konto eines der unten genannten Anbieter registrieren und anmelden. Das geschieht nur, wenn du den jeweiligen Button aktiv auswählst. Du wirst dann zum Anbieter weitergeleitet, meldest dich dort an und wirst zu uns zurückgeleitet. Wir erhalten dabei nur deinen Namen und deine E-Mail-Adresse sowie eine technische Kennung deines Kontos beim Anbieter, mit der wir die beiden Konten verknüpfen. Der Anbieter erfährt, dass du dich auf unserer Website anmeldest.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. b GDPR, as you choose this login method to create and use your user account. You can always register and log in with your email address instead. The providers process the data on their side under their own responsibility; their privacy policies apply to this processing:'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, da du diesen Anmeldeweg wählst, um dein Nutzerkonto anzulegen und zu nutzen. Du kannst dich stattdessen jederzeit mit deiner E-Mail-Adresse registrieren und anmelden. Die Anbieter verarbeiten die Daten auf ihrer Seite in eigener Verantwortung; für diese Verarbeitung gelten ihre Datenschutzerklärungen:'}
      </p>
      <ul className="list-disc list-inside pl-5">
        <li>
          <strong>Digital Learning Campus (DLC)</strong>: {isEnglish ? 'Wissenschaftszentrum Kiel GmbH, Geschäftsstelle Digital Learning Campus, Fraunhoferstraße 13, 24118 Kiel, Germany' : 'Wissenschaftszentrum Kiel GmbH, Geschäftsstelle Digital Learning Campus, Fraunhoferstraße 13, 24118 Kiel'} –{' '}
          <a
            href="https://dlc.sh/datenschutz"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-label-secondary"
          >
            https://dlc.sh/datenschutz
          </a>
        </li>
        <li>
          <strong>Google</strong>: {isEnglish ? 'Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Ireland' : 'Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland'} –{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-label-secondary"
          >
            https://policies.google.com/privacy
          </a>
        </li>
        <li>
          <strong>LinkedIn</strong>: {isEnglish ? 'LinkedIn Ireland Unlimited Company, Wilton Plaza, Wilton Place, Dublin 2, Ireland' : 'LinkedIn Ireland Unlimited Company, Wilton Plaza, Wilton Place, Dublin 2, Irland'} –{' '}
          <a
            href="https://www.linkedin.com/legal/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-label-secondary"
          >
            https://www.linkedin.com/legal/privacy-policy
          </a>
        </li>
        <li>
          <strong>GitHub</strong>: {isEnglish ? 'GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA' : 'GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA'} –{' '}
          <a
            href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-label-secondary"
          >
            https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement
          </a>
        </li>
      </ul>
      <p>
        {isEnglish
          ? 'Google and LinkedIn may transfer data to their parent companies in the USA, and GitHub is based in the USA. Such transfers are based on the EU-US Data Privacy Framework, under which these companies are certified.'
          : 'Google und LinkedIn können Daten an ihre Muttergesellschaften in den USA übermitteln, GitHub hat seinen Sitz in den USA. Diese Übermittlungen erfolgen auf Grundlage des EU-US Data Privacy Framework, unter dem diese Unternehmen zertifiziert sind.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Cookies and Local Storage' : 'Cookies und lokale Speicherung'}
      </h3>
      <p>
        {isEnglish
          ? 'This website only stores information on your device that is strictly necessary to provide the service you have requested. These are cookies for your login session (and its security), as well as settings in your browser\'s local storage, for example that you have closed a notice or which tab you last opened. We do not use cookies for advertising or tracking.'
          : 'Diese Website speichert auf deinem Endgerät nur Informationen, die für die Bereitstellung des von dir gewünschten Dienstes unbedingt erforderlich sind. Das sind Cookies für deine Anmeldesitzung (und deren Absicherung) sowie Einstellungen im lokalen Speicher deines Browsers, z. B. dass du einen Hinweis geschlossen hast oder welchen Reiter du zuletzt geöffnet hattest. Cookies zu Werbe- oder Trackingzwecken setzen wir nicht ein.'}
      </p>
      <p>
        {isEnglish
          ? 'The storage is based on Section 25 para. 2 no. 2 TDDDG and does not require consent; any processing of personal data in this context is based on Art. 6 para. 1 lit. b and f GDPR. Session cookies are deleted when you log out or after the session expires. You can delete stored information at any time in your browser settings; you may then have to log in again.'
          : 'Die Speicherung erfolgt auf Grundlage von § 25 Abs. 2 Nr. 2 TDDDG und bedarf keiner Einwilligung; eine damit verbundene Verarbeitung personenbezogener Daten erfolgt auf Grundlage von Art. 6 Abs. 1 lit. b und f DSGVO. Sitzungs-Cookies werden beim Abmelden bzw. nach Ablauf der Sitzung gelöscht. Gespeicherte Informationen kannst du jederzeit in deinen Browsereinstellungen löschen; danach musst du dich gegebenenfalls neu anmelden.'}
      </p>
      {children}
    </>
  );
};

/** Shared: StuJo employer accounts ARE edu-hub organization accounts (same
 * Organization / OrganizationAdmin grant, `canManageJobs` instead of
 * `canManageDegrees`), so both apps render this. */
export const PrivacyOrganizationAccounts: FC = () => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Company and Organization Accounts' : 'Unternehmens- und Organisationskonten'}
      </h3>
      <p>
        {isEnglish
          ? 'Your user account can be linked to an organization, for example your company or your university. That link is a management permission which records which areas of the organization you may administer.'
          : 'Dein Nutzerkonto kann mit einer Organisation verknüpft werden, etwa mit deinem Unternehmen oder deiner Hochschule. Diese Verknüpfung ist eine Verwaltungsberechtigung und legt fest, welche Bereiche der Organisation du verwalten darfst.'}
      </p>
      <p>
        {isEnglish
          ? 'For an organization we store its name and any alternative spellings of that name, a logo, a description and - where paid services are used - the details required for invoicing. We also store who holds a management permission for the organization and how far that permission reaches.'
          : 'Zu einer Organisation speichern wir ihren Namen sowie ggf. abweichende Namensschreibweisen, ein Logo, eine Beschreibung und - bei kostenpflichtigen Leistungen - die zur Rechnungsstellung erforderlichen Angaben. Außerdem speichern wir, welche Personen eine Verwaltungsberechtigung für die Organisation besitzen und welchen Umfang diese hat.'}
      </p>
      <p>
        {isEnglish
          ? 'When you claim an organization, you confirm that you are authorized to act for it; that confirmation is recorded. If you request access to an organization that someone else already administers, we notify that person about your request.'
          : 'Wenn du eine Organisation für dich beanspruchst, bestätigst du dabei, dass du berechtigt bist, für diese Organisation zu handeln. Diese Bestätigung wird gespeichert. Beantragst du Zugriff auf eine Organisation, die bereits von einer anderen Person verwaltet wird, informieren wir diese Person über deine Anfrage.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis for the account and the management permission is Art. 6 para. 1 lit. b GDPR (establishing and carrying out the use relationship). Checking the authorization and notifying the person already registered are based on Art. 6 para. 1 lit. f GDPR; our legitimate interest is to prevent unauthorized people from gaining access to a company account.'
          : 'Rechtsgrundlage für das Konto und die Verwaltungsberechtigung ist Art. 6 Abs. 1 lit. b DSGVO (Begründung und Durchführung des Nutzungsverhältnisses). Die Prüfung der Berechtigung und die Benachrichtigung der bereits eingetragenen Person erfolgen auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse liegt darin zu verhindern, dass Unbefugte Zugriff auf das Konto eines Unternehmens erhalten.'}
      </p>
      <p>
        {isEnglish
          ? 'We keep this data for as long as the management permission exists. Invoice data is retained for the statutory periods regardless (section 147 AO, section 257 HGB).'
          : 'Wir speichern diese Daten, solange die Verwaltungsberechtigung besteht. Rechnungsdaten bewahren wir unabhängig davon für die gesetzlichen Aufbewahrungsfristen auf (§ 147 AO, § 257 HGB).'}
      </p>
      <p>
        {isEnglish
          ? 'Organization names are visible to other signed-in users so that they can pick their own company when linking their account.'
          : 'Namen von Organisationen sind für andere angemeldete Nutzende sichtbar, damit diese bei der Zuordnung ihres Kontos ihr eigenes Unternehmen auswählen können.'}
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyCourseParticipation: FC = () => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Course Participation Information' : 'Informationen zur Kursteilnahme'}
      </h3>
      <p>
        {isEnglish
          ? 'The website operator stores data on courses for which registered users have applied or participated, as well as related information about the fulfillment of the set performance criteria for the courses that are needed for certificate issuance (Art. 6 para. 1 lit. f GDPR).'
          : 'Der Websitebetreiber speichert Daten zu Kursen, für die sich registrierte Nutzer:innen beworben haben bzw. an denen sie teilgenommen haben sowie zugehörige Informationen über die Erfüllung der angesetzten Leistungskriterien für die Kurse, die zur Ausstellung der Zertifikate benötigt werden (Art. 6 Abs. 1 lit. f DSGVO).'}
      </p>
      <p>
        {isEnglish
          ? 'One of the criteria is attendance at the mandatory sessions. For online sessions, attendance only counts if your camera is on and you take part with the same email address or name as in EduHub (see "Online Sessions"). For on-site sessions, attendance is recorded by scanning a QR code; for some courses we also ask about attendance and location in short online surveys that we operate ourselves.'
          : 'Eines der Kriterien ist die Anwesenheit bei den Pflichtterminen. Bei Online-Terminen zählt die Anwesenheit nur, wenn deine Kamera eingeschaltet ist und du mit derselben E-Mail-Adresse bzw. demselben Namen wie in EduHub teilnimmst (siehe „Online-Sitzungen“). Bei Präsenzterminen wird die Anwesenheit über einen QR-Code erfasst; bei einigen Kursen fragen wir Anwesenheit und Ort außerdem über kurze Online-Umfragen ab, die wir selbst betreiben.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Public Profiles of Instructors and Speakers' : 'Öffentliche Profile von Kursleitungen und Referent:innen'}
      </h3>
      <p>
        {isEnglish
          ? 'If you lead a course or speak at an event, your name and, if you have uploaded one, your profile picture are shown publicly on the page of the course or event. For instructors the legal basis is Art. 6 para. 1 lit. b GDPR, for speakers our legitimate interest in presenting the event (Art. 6 para. 1 lit. f GDPR). The profile picture is voluntary; you can remove it in your profile at any time.'
          : 'Wenn du einen Kurs leitest oder bei einer Veranstaltung sprichst, werden dein Name und, falls du eines hochgeladen hast, dein Profilbild öffentlich auf der Seite des Kurses bzw. der Veranstaltung angezeigt. Rechtsgrundlage ist für Kursleitungen Art. 6 Abs. 1 lit. b DSGVO, für Referent:innen unser berechtigtes Interesse an der Vorstellung der Veranstaltung (Art. 6 Abs. 1 lit. f DSGVO). Das Profilbild ist freiwillig; du kannst es jederzeit in deinem Profil entfernen.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Expert Directory' : 'Verzeichnis der Expert:innen'}
      </h3>
      <p>
        {isEnglish
          ? 'If you lead a course, speak at a session or mentor a project, we list you in an internal directory so that we can contact you about future courses and events. It shows your name, profile picture, organization, contact details and the courses, sessions and projects you were part of. Our admins can add dated notes, for example on topics you could cover or when you are available, and can mark that you do not want to be contacted. The admins of a partner organization see the people of their own organization\'s courses, and only the notes of their organization. To find people for related topics too, we turn the titles and descriptions of courses, sessions, projects and achievement options - never the notes - into numerical vectors with Google Cloud Vertex AI, operated in the EU by Google, which already hosts our platform.'
          : 'Wenn du einen Kurs leitest, bei einem Termin sprichst oder ein Projekt betreust, führen wir dich in einem internen Verzeichnis, damit wir dich für künftige Kurse und Veranstaltungen ansprechen können. Es zeigt deinen Namen, dein Profilbild, deine Organisation, deine Kontaktdaten und die Kurse, Termine und Projekte, an denen du beteiligt warst. Unsere Admins können datierte Notizen ergänzen, etwa zu Themen, die du abdecken könntest, oder wann du verfügbar bist, und vermerken, dass du nicht kontaktiert werden möchtest. Die Admins einer Partnerorganisation sehen die Personen der Kurse ihrer eigenen Organisation und nur die Notizen ihrer Organisation. Um auch Personen zu verwandten Themen zu finden, wandeln wir Titel und Beschreibungen von Kursen, Terminen, Projekten und Leistungsnachweisoptionen - nie die Notizen - mit Google Cloud Vertex AI in Zahlenvektoren um; der Dienst wird von Google in der EU betrieben, das bereits unsere Plattform hostet.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. f GDPR; our legitimate interest is to find and contact suitable people for our courses and events. You can object at any time, for example by replying to one of our e-mails; we then mark you as not to be contacted. On request we tell you which notes we keep about you. We keep the entries for as long as your user account exists.'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse liegt darin, passende Personen für unsere Kurse und Veranstaltungen zu finden und anzusprechen. Du kannst dem jederzeit widersprechen, etwa indem du auf eine unserer E-Mails antwortest; wir vermerken dann, dass du nicht kontaktiert werden möchtest. Auf Anfrage teilen wir dir mit, welche Notizen wir zu dir führen. Wir speichern die Einträge, solange dein Nutzerkonto besteht.'}
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyGuestRegistration: FC = () => {
  const isEnglish = useIsEnglish();

  // Read rather than hardcoded: this paragraph is a statement about what we
  // actually do, and the period is configurable.
  const {
    data: retentionData,
    loading: retentionLoading,
    error: retentionError,
  } = useRoleQuery<GuestDataRetentionMonths>(GUEST_DATA_RETENTION_MONTHS, {
    context: { role: AuthRoles.anonymous },
  });
  // Only a successful response tells us the period. While the query is in
  // flight -- which includes the statically prerendered HTML -- or after it
  // errored, we do not know it, and a legal document must not assert a number
  // it has not confirmed. The default applies only when the answer came back
  // without a setting.
  const retentionKnown = !retentionLoading && !retentionError && !!retentionData;
  const retentionMonths = retentionData?.AppSettings?.[0]?.guestDataRetentionMonths ?? DEFAULT_GUEST_RETENTION_MONTHS;
  const retentionPeriod = isEnglish
    ? `${retentionMonths} ${retentionMonths === 1 ? 'month' : 'months'}`
    : `${retentionMonths} ${retentionMonths === 1 ? 'Monat' : 'Monaten'}`;

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Guest Registration for Events' : 'Gast-Anmeldung zu Veranstaltungen'}
      </h3>
      <p>
        {isEnglish
          ? 'For some events you can register without creating a user account ("guest registration"). In that case we only collect your first name, last name, and email address, plus your organization if you choose to provide it. We use this data solely to run the event you registered for: to confirm your registration, to keep the participant list and print name tags, and to inform you about changes to that event (for example a change of date or its cancellation).'
          : 'Für manche Veranstaltungen kannst du dich anmelden, ohne ein Nutzerkonto anzulegen („Gast-Anmeldung"). Dabei erheben wir ausschließlich deinen Vornamen, deinen Nachnamen und deine E-Mail-Adresse sowie – falls du sie angibst – deine Organisation. Wir verwenden diese Daten allein zur Durchführung der Veranstaltung, für die du dich angemeldet hast: zur Bestätigung deiner Anmeldung, für die Teilnahmeliste und Namensschilder und um dich über Änderungen an dieser Veranstaltung zu informieren (etwa eine Terminverschiebung oder den Ausfall).'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. b GDPR (performance of a contract and pre-contractual measures). Providing the data is voluntary, but without it we cannot register you for the event.'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung und vorvertragliche Maßnahmen). Die Angabe der Daten ist freiwillig, ohne sie können wir dich aber nicht zur Veranstaltung anmelden.'}
      </p>
      <p>
        {isEnglish
          ? 'To make sure the email address really belongs to you, a guest registration only becomes valid once you confirm it via a link we send you (double opt-in). If you do not confirm within 7 days, we delete the data you entered.'
          : 'Damit sichergestellt ist, dass die E-Mail-Adresse wirklich dir gehört, wird eine Gast-Anmeldung erst gültig, wenn du sie über einen Link bestätigst, den wir dir zusenden (Double-Opt-in). Bestätigst du nicht innerhalb von 7 Tagen, löschen wir die von dir eingegebenen Daten.'}
      </p>
      {/* Changed practice (ADR 0012, policy version 2026-12-10): worded as something we now do, not as
          newly documented existing practice. Needs approval by the project owner or the data protection
          officer before release. */}
      <p>
        {isEnglish
          ? 'Besides registering yourself, there is a second way: the organizers of a course or event (its instructors and the admins of the organizing organization responsible for it) and the EduHub platform admins can enroll you as a guest directly, for example when you come along without having registered. To do so, they enter your first name, last name and email address, and your organization if given. In this case there is no double opt-in: your registration is confirmed at once, and we send you an information email in the name of the course or event with its date and place, a link to this privacy policy and your personal link through which you can cancel the registration and have your data deleted. If the email address already belongs to a user account, that account is enrolled and no second record is created. We do not sign you up for any newsletter. The legal basis is our and the organizers\' legitimate interest in keeping the people taking part in a course or event on its participant list and name tags (Art. 6 para. 1 lit. f GDPR). You can object to this at any time (Art. 21 GDPR), most easily by cancelling the registration through the link in the email and having your data deleted. Data entered this way is deleted on the same schedule as other guest data.'
          : 'Neben der eigenen Anmeldung gibt es einen zweiten Weg: Die Veranstalter:innen eines Kurses oder einer Veranstaltung (die Kursleitung und die zuständigen Admins der veranstaltenden Organisation) sowie die Admins der EduHub-Plattform können dich direkt als Gast anmelden, etwa wenn du ohne vorherige Anmeldung vorbeikommst. Dafür tragen sie deinen Vornamen, deinen Nachnamen und deine E-Mail-Adresse sowie gegebenenfalls deine Organisation ein. In diesem Fall gibt es kein Double-Opt-in: Deine Anmeldung ist sofort bestätigt, und wir schicken dir im Namen des Kurses oder der Veranstaltung eine Info-E-Mail mit Datum und Ort, einem Link auf diese Datenschutzerklärung und deinem persönlichen Link, über den du die Anmeldung stornieren und deine Daten löschen lassen kannst. Gehört die E-Mail-Adresse schon zu einem Nutzerkonto, wird dieses Konto angemeldet, und es entsteht kein zweiter Datensatz. Für einen Newsletter tragen wir dich dabei nicht ein. Rechtsgrundlage ist unser berechtigtes Interesse und das der Veranstalter:innen, die Personen, die an einem Kurs oder einer Veranstaltung teilnehmen, auf der Teilnahmeliste und den Namensschildern zu führen (Art. 6 Abs. 1 lit. f DSGVO). Du kannst dem jederzeit widersprechen (Art. 21 DSGVO), am einfachsten, indem du die Anmeldung über den Link in der E-Mail stornierst und deine Daten löschen lässt. Für so eingetragene Daten gelten dieselben Löschfristen wie für andere Gast-Daten.'}
      </p>
      {retentionKnown && (
        <p>
          {isEnglish
            ? `We delete guest data automatically ${retentionPeriod} after the event has ended.`
            : `Wir löschen Gast-Daten automatisch ${retentionPeriod} nach dem Ende der Veranstaltung.`}
        </p>
      )}
      <p>
        {isEnglish
          ? 'Independently of that, every email you receive from us about the event contains a link through which you can view your stored data, cancel your registration, or have your data deleted at any time - no account or login required.'
          : 'Unabhängig davon enthält jede E-Mail, die du von uns zu der Veranstaltung erhältst, einen Link, über den du deine gespeicherten Daten jederzeit einsehen, deine Anmeldung stornieren oder deine Daten löschen lassen kannst - ohne Konto und ohne Anmeldung.'}
      </p>
      <p>
        {isEnglish
          ? 'We do not use guest data to advertise other events unless you have separately and explicitly consented to that (see "Newsletter" below).'
          : 'Wir nutzen Gast-Daten nicht, um für andere Veranstaltungen zu werben, es sei denn, du hast dem gesondert und ausdrücklich zugestimmt (siehe „Newsletter" unten).'}
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyNewsletter: FC = () => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">{isEnglish ? 'Newsletter' : 'Newsletter'}</h3>
      <p>
        {isEnglish
          ? 'When registering for an event, or in your profile, you can separately consent to being informed by email about future events and offers from the respective organizer. This consent is optional: your registration and your use of the platform never depend on it.'
          : 'Bei der Anmeldung zu einer Veranstaltung oder in deinem Profil kannst du gesondert einwilligen, per E-Mail über künftige Veranstaltungen und Angebote des jeweiligen Veranstalters informiert zu werden. Diese Einwilligung ist freiwillig: Deine Anmeldung und die Nutzung der Plattform hängen nie davon ab.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is your consent under Art. 6 para. 1 lit. a GDPR and Section 7 (2) no. 2 UWG. After you consent, you receive a confirmation email and are only added to the distribution list once you confirm (double opt-in). We store your email address and the subscription status for this purpose.'
          : 'Rechtsgrundlage ist deine Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO und § 7 Abs. 2 Nr. 2 UWG. Nach deiner Einwilligung erhältst du eine Bestätigungs-E-Mail und wirst erst in den Verteiler aufgenommen, wenn du bestätigst (Double-Opt-in). Wir speichern hierfür deine E-Mail-Adresse und den Status des Abonnements.'}
      </p>
      <p>
        {isEnglish
          ? 'You can withdraw your consent at any time with effect for the future - via the unsubscribe link in every newsletter, in your profile, or by an informal message to us. Withdrawal does not affect the lawfulness of processing carried out before it. After withdrawal we remove your address from the distribution list.'
          : 'Du kannst deine Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen - über den Abmeldelink in jedem Newsletter, in deinem Profil oder durch eine formlose Mitteilung an uns. Der Widerruf berührt nicht die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung. Nach dem Widerruf entfernen wir deine Adresse aus dem Verteiler.'}
      </p>
      <p>
        {isEnglish
          ? 'We use "Ghost" (Ghost Foundation) to send the newsletter. Ghost is used exclusively as a technical service provider and data processor in accordance with Art. 28 GDPR and processes the data only on our instructions.'
          : 'Für den Versand des Newsletters setzen wir „Ghost" (Ghost Foundation) ein. Ghost wird ausschließlich als technischer Dienstleister und Auftragsverarbeiter gemäß Art. 28 DSGVO eingesetzt und verarbeitet die Daten nur auf unsere Weisung.'}
      </p>
    </>
  );
};

/** StuJo only -- edu-hub has no job board. */
export const PrivacyJobPostings: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Job Postings' : 'Stellenanzeigen'}
      </h2>
      <p>
        {isEnglish
          ? 'When you create a posting, we store the details you enter: category, field of work, region, title, description and short description, requirements, location, information on pay, start and duration, application deadline, hours per week, language, the company - or a freely entered company name when you post on behalf of another company - and optionally a PDF file. The person creating the posting is also stored as its contact.'
          : 'Wenn du eine Anzeige erstellst, speichern wir die von dir eingegebenen Angaben: Kategorie, Berufsfeld, Region, Titel, Beschreibung und Kurzbeschreibung, Anforderungen, Einsatzort, Angaben zu Vergütung, Beginn und Dauer, Bewerbungsfrist, Stundenumfang, Sprache, das Unternehmen - oder einen frei eingegebenen Unternehmensnamen, wenn du für ein anderes Unternehmen ausschreibst - sowie optional eine PDF-Datei. Zusätzlich wird die erstellende Person als Ansprechperson zur Anzeige gespeichert.'}
      </p>
      <p>
        {isEnglish
          ? 'A published posting is public: it is visible to every visitor of this site, can be opened directly via its address and may be indexed by search engines. Everything you enter into a posting is intended for publication, so please do not enter personal data there that should not be published. Postings restricted to one university are only visible to members of that university.'
          : 'Eine veröffentlichte Anzeige ist öffentlich: Sie ist für alle Besuchenden dieser Seite sichtbar, über ihre Adresse direkt aufrufbar und kann von Suchmaschinen erfasst werden. Alles, was du in eine Anzeige einträgst, ist zur Veröffentlichung bestimmt - trage dort daher keine personenbezogenen Daten ein, die nicht veröffentlicht werden sollen. Anzeigen, die auf eine Hochschule beschränkt sind, sind nur für Angehörige dieser Hochschule sichtbar.'}
      </p>
      <p>
        {isEnglish
          ? 'A posting is published for the period stated during ordering and archived afterwards; archived postings no longer appear in the job list. You can archive your posting earlier at any time.'
          : 'Eine Anzeige wird für die im Bestellvorgang angegebene Laufzeit veröffentlicht und danach archiviert; archivierte Anzeigen werden nicht mehr in der Stellenübersicht angezeigt. Du kannst deine Anzeige jederzeit vorzeitig archivieren.'}
      </p>
      <p>
        {isEnglish
          ? 'When a paid posting is published, we store the time at which you accepted the terms and conditions, as proof of the posting contract that came into being.'
          : 'Beim Veröffentlichen einer kostenpflichtigen Anzeige speichern wir den Zeitpunkt, zu dem du die AGB akzeptiert hast, als Nachweis des zustande gekommenen Schaltungsvertrages.'}
      </p>
      <p>
        {isEnglish
          ? 'We keep a view counter for each posting. It is a plain total; individual views are not attributed to people.'
          : 'Zu jeder Anzeige führen wir einen Zähler der Seitenaufrufe. Es handelt sich um einen reinen Summenwert; die einzelnen Aufrufe werden nicht Personen zugeordnet.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis for creating, publishing and archiving a posting is Art. 6 para. 1 lit. b GDPR (performance of the posting contract under our terms and conditions). The view counter is based on Art. 6 para. 1 lit. f GDPR; our legitimate interest is in assessing the reach of the job board.'
          : 'Rechtsgrundlage für das Erstellen, Veröffentlichen und Archivieren einer Anzeige ist Art. 6 Abs. 1 lit. b DSGVO (Erfüllung des Schaltungsvertrages nach unseren AGB). Der Aufrufzähler erfolgt auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse liegt in der Auswertung der Reichweite der Stellenbörse.'}
      </p>
      <p>
        {isEnglish
          ? 'PDF files you upload are stored in our storage on Google Cloud Platform; see the section on hosting.'
          : 'Von dir hochgeladene PDF-Dateien werden in unserem Speicher bei der Google Cloud Platform abgelegt; siehe dazu den Abschnitt zum Hosting.'}
      </p>
    </>
  );
};

/** Shared: both sites send their mails through Mailgun. */
export const PrivacyEmail: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Sending Emails' : 'E-Mail-Versand'}
      </h2>
      <p>
        {isEnglish
          ? 'We send emails (e.g. registration confirmations, reminders, certificates) via the service Mailgun. The provider is Mailgun Technologies, Inc., San Antonio, Texas, USA. Mailgun processes your email address, your name and the content of the email; we use an EU data center.'
          : 'E-Mails (z. B. Anmeldebestätigungen, Erinnerungen, Zertifikate) versenden wir über den Dienst Mailgun. Anbieter ist die Mailgun Technologies, Inc., San Antonio, Texas, USA. Mailgun verarbeitet dafür deine E-Mail-Adresse, deinen Namen und den Inhalt der E-Mail; wir nutzen ein Rechenzentrum in der EU.'}
      </p>
      <p>
        {isEnglish
          ? 'We only evaluate whether an email was delivered, could not be delivered or was marked as spam, so that we can correct invalid addresses. Our emails contain no tracking pixels and no tracked links; we do not record whether you open an email or click a link.'
          : 'Wir werten nur aus, ob eine E-Mail zugestellt wurde, nicht zugestellt werden konnte oder als Spam markiert wurde, um ungültige Adressen korrigieren zu können. Unsere E-Mails enthalten keine Zählpixel und keine nachverfolgten Links; ob du eine E-Mail öffnest oder einen Link anklickst, erfassen wir nicht.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. b GDPR, for the delivery status our legitimate interest in reliable delivery (Art. 6 para. 1 lit. f GDPR). A contract for data processing (DPA) exists with the provider. Any access from the USA is covered by the EU-US Data Privacy Framework or standard contractual clauses.'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für den Zustellstatus unser berechtigtes Interesse an einer zuverlässigen Zustellung (Art. 6 Abs. 1 lit. f DSGVO). Mit dem Anbieter besteht ein Vertrag zur Auftragsverarbeitung (AVV). Ein möglicher Zugriff aus den USA ist durch das EU-US Data Privacy Framework bzw. Standardvertragsklauseln abgesichert.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://www.mailgun.com/legal/privacy-policy/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://www.mailgun.com/legal/privacy-policy/
        </a>
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyOnlineSessions: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Online Sessions (Zoom)' : 'Online-Sitzungen (Zoom)'}
      </h2>
      <p>
        {isEnglish
          ? 'Online sessions take place via Zoom. The provider is Zoom Communications, Inc., 55 Almaden Boulevard, Suite 600, San Jose, CA 95113, USA. All sessions run on our Zoom account; we have set the data region to the EU. Zoom processes in particular your name, your email address if you are signed in to Zoom, your image and voice if you switch on camera or microphone, chat messages in the session, and technical connection data.'
          : 'Online-Sitzungen finden über Zoom statt. Anbieter ist die Zoom Communications, Inc., 55 Almaden Boulevard, Suite 600, San Jose, CA 95113, USA. Alle Sitzungen laufen über unser Zoom-Konto; als Datenregion haben wir die EU eingestellt. Zoom verarbeitet dabei insbesondere deinen Namen, deine E-Mail-Adresse, wenn du bei Zoom angemeldet bist, Bild und Ton, wenn du Kamera bzw. Mikrofon einschaltest, Chatnachrichten in der Sitzung sowie technische Verbindungsdaten.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Attendance' : 'Anwesenheit'}
      </h3>
      <p>
        {isEnglish
          ? 'After each session we retrieve the list of participants from Zoom (name, email address of the Zoom account if signed in, joining and leaving times) and match it with the participants of the course: first by email address, otherwise by name. Please therefore take part with the same email address or name as in EduHub; otherwise your attendance cannot be recognized and counts as missed until the organizers correct it.'
          : 'Nach jeder Sitzung rufen wir bei Zoom die Teilnehmendenliste ab (Name, E-Mail-Adresse des Zoom-Kontos, falls angemeldet, Beitritts- und Austrittszeiten) und gleichen sie mit den Teilnehmenden des Kurses ab: zuerst über die E-Mail-Adresse, sonst über den Namen. Nimm deshalb bitte mit derselben E-Mail-Adresse bzw. demselben Namen wie in EduHub teil; sonst kann deine Anwesenheit nicht erkannt werden und gilt als verpasst, bis die Organisator:innen sie korrigieren.'}
      </p>
      <p>
        {isEnglish
          ? 'For courses with a certificate, attendance at an online session only counts if your camera is on, so that the organizers can confirm your participation. The video is only transmitted live and not stored (except for recordings, see below). The legal basis is Art. 6 para. 1 lit. b GDPR, as attendance is one of the certificate criteria.'
          : 'Bei Kursen mit Zertifikat zählt die Anwesenheit in einer Online-Sitzung nur, wenn deine Kamera eingeschaltet ist, damit die Organisator:innen deine Teilnahme bestätigen können. Das Video wird nur live übertragen und nicht gespeichert (außer bei Aufzeichnungen, siehe unten). Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, da die Anwesenheit zu den Kriterien für das Zertifikat gehört.'}
      </p>
      <h3 className="text-lg mt-2 mb-2 italic">
        {isEnglish ? 'Recordings' : 'Aufzeichnungen'}
      </h3>
      <p>
        {isEnglish
          ? 'Sessions are recorded only in exceptional cases, for example so that participants can watch a presentation again. A recording is announced in advance, and Zoom asks for your consent when it starts. If anyone objects, the session is not recorded. Only the presentation is recorded (active speaker and shared screen), not discussions or group work. During a recording you may switch off your camera and microphone without this counting as an absence.'
          : 'Sitzungen werden nur in Ausnahmefällen aufgezeichnet, etwa damit Teilnehmende einen Vortrag noch einmal ansehen können. Eine Aufzeichnung wird vorher angekündigt, und Zoom fragt beim Start nach deinem Einverständnis. Widerspricht jemand, wird nicht aufgezeichnet. Aufgezeichnet wird nur der Vortrag (aktive:r Sprecher:in und geteilter Bildschirm), nicht Diskussionen oder Gruppenarbeit. Während einer Aufzeichnung darfst du Kamera und Mikrofon ausschalten, ohne dass das als Fehlzeit zählt.'}
      </p>
      <p>
        {isEnglish
          ? 'Recordings are stored in the Zoom cloud in the EU, shared only with the participants of the course and not published. They are deleted no later than three months after the end of the course. The legal basis is your consent (Art. 6 para. 1 lit. a GDPR), which you can revoke at any time with effect for the future.'
          : 'Aufzeichnungen werden in der Zoom-Cloud in der EU gespeichert, nur mit den Teilnehmenden des Kurses geteilt und nicht veröffentlicht. Sie werden spätestens drei Monate nach Kursende gelöscht. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du jederzeit mit Wirkung für die Zukunft widerrufen kannst.'}
      </p>
      <p>
        {isEnglish
          ? 'A contract for data processing (DPA) exists with Zoom. Any access from the USA is covered by the EU-US Data Privacy Framework, under which Zoom is certified, and standard contractual clauses.'
          : 'Mit Zoom besteht ein Vertrag zur Auftragsverarbeitung (AVV). Ein möglicher Zugriff aus den USA ist durch das EU-US Data Privacy Framework, unter dem Zoom zertifiziert ist, sowie Standardvertragsklauseln abgesichert.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://www.zoom.com/de/trust/privacy/privacy-statement/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://www.zoom.com/de/trust/privacy/privacy-statement/
        </a>
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyCourseChat: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Course Chat (Matrix/Element)' : 'Kurs-Chat (Matrix/Element)'}
      </h2>
      <p>
        {isEnglish
          ? 'For exchanges within a course we provide chat rooms based on the open Matrix protocol, which you can use e.g. with the Element app. For this we create a chat account for you, whose user name is derived from your name, and add you to the rooms of your courses. The chat server is operated for us by Scheurer Technologies UG (haftungsbeschränkt), Kuhnkestraße 6, 24118 Kiel, on servers of Hetzner Online GmbH in Germany.'
          : 'Für den Austausch innerhalb eines Kurses stellen wir Chat-Räume auf Basis des offenen Matrix-Protokolls bereit, die du z. B. mit der App Element nutzen kannst. Dafür legen wir dir ein Chat-Konto an, dessen Benutzername aus deinem Namen gebildet wird, und fügen dich den Räumen deiner Kurse hinzu. Den Chat-Server betreibt für uns die Scheurer Technologies UG (haftungsbeschränkt), Kuhnkestraße 6, 24118 Kiel, auf Servern der Hetzner Online GmbH in Deutschland.'}
      </p>
      <p>
        {isEnglish
          ? 'Processed are your user name, display name and, if set, profile picture, your room memberships and the messages and files you send. Messages remain in a course room as long as the room exists. If you delete your EduHub account, your chat account is deactivated: you leave all rooms, your name and picture are removed, and your messages are hidden from people who join later.'
          : 'Verarbeitet werden dein Benutzername, dein Anzeigename und ggf. dein Profilbild, deine Raum-Mitgliedschaften sowie die Nachrichten und Dateien, die du sendest. Nachrichten bleiben in einem Kursraum, solange der Raum besteht. Löschst du dein EduHub-Konto, wird dein Chat-Konto deaktiviert: Du verlässt alle Räume, Name und Bild werden entfernt, und deine Nachrichten werden für später Hinzukommende ausgeblendet.'}
      </p>
      <p>
        {isEnglish
          ? 'The operator backs up the chat server daily, weekly and monthly; the backups are kept for at most 6 months. Deleted accounts and messages are not removed from existing backups individually, but disappear when the backups are rotated, after 6 months at the latest.'
          : 'Der Betreiber sichert den Chat-Server täglich, wöchentlich und monatlich; die Sicherungen werden höchstens 6 Monate aufbewahrt. Gelöschte Konten und Nachrichten werden nicht einzeln aus bestehenden Sicherungen entfernt, sondern fallen mit deren Rotation weg, spätestens nach 6 Monaten.'}
      </p>
      <p>
        {isEnglish
          ? 'The chat server and its backups are located in Germany. Connections between your app and the chat server pass through the network of Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA, which protects the server against attacks and decrypts and re-encrypts the transmission for this purpose. Cloudflare is certified under the EU-US Data Privacy Framework; in addition, the EU standard contractual clauses have been agreed.'
          : 'Der Chat-Server und seine Sicherungen stehen in Deutschland. Verbindungen zwischen deiner App und dem Chat-Server laufen über das Netzwerk der Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA, die den Server vor Angriffen schützt und die Übertragung dafür entschlüsselt und neu verschlüsselt. Cloudflare ist nach dem EU-US Data Privacy Framework zertifiziert; zusätzlich sind die EU-Standardvertragsklauseln vereinbart.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. b GDPR. Contracts for data processing (DPA) exist with the operator and with Cloudflare.'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Mit dem Betreiber und mit Cloudflare bestehen Verträge zur Auftragsverarbeitung (AVV).'}
      </p>
    </>
  );
};

/** edu-hub only: the AI Assistant (ADR 0005, ADR 0008). The widget links to `#assistant`. */
export const PrivacyAssistant: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 id="assistant" className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'AI Assistant' : 'KI-Assistent'}
      </h2>
      <p>
        {isEnglish
          ? 'Once logged in, you can ask our AI Assistant questions about the platform and your courses. If you organize courses, it can also help you set them up. Its answers are generated by an AI language model and can contain mistakes. Using the Assistant is voluntary.'
          : 'Wenn du angemeldet bist, kannst du unserem KI-Assistenten Fragen zur Plattform und zu deinen Kursen stellen. Wenn du Kurse organisierst, hilft er dir auch, sie einzurichten. Seine Antworten erzeugt ein KI-Sprachmodell; sie können Fehler enthalten. Die Nutzung des Assistenten ist freiwillig.'}
      </p>
      <p>
        {isEnglish
          ? 'To answer you, we send the following to the language model: your messages, your role on the platform, the page you are on (its address, the course or session shown there and any error message displayed), and the data the Assistant retrieves for your question. The Assistant acts only with your own access rights. It can retrieve your registrations and invitations, your attendance and public course information, and, if you organize courses, the details, sessions and emails of the courses you manage. It does not change anything by itself: it proposes changes, and you decide whether to apply them.'
          : 'Um dir zu antworten, übermitteln wir an das Sprachmodell: deine Nachrichten, deine Rolle auf der Plattform, die Seite, auf der du dich befindest (ihre Adresse, den dort gezeigten Kurs oder Termin und eine ggf. angezeigte Fehlermeldung), sowie die Daten, die der Assistent für deine Frage abruft. Der Assistent handelt nur mit deinen eigenen Zugriffsrechten. Er kann deine Anmeldungen und Einladungen, deine Anwesenheiten und öffentliche Kursinformationen abrufen und, wenn du Kurse organisierst, die Angaben, Termine und E-Mails der Kurse, die du verwaltest. Er ändert nichts selbst: Er schlägt Änderungen vor, und du entscheidest, ob du sie übernimmst.'}
      </p>
      <p>
        {isEnglish
          ? 'The language model is run for us by IONOS Cloud GmbH, Elgendorfer Str. 57, 56410 Montabaur, on its AI Model Hub in Germany. According to IONOS, inputs and outputs are neither logged nor used to train models. A contract for data processing (DPA) exists with IONOS.'
          : 'Das Sprachmodell betreibt für uns die IONOS Cloud GmbH, Elgendorfer Str. 57, 56410 Montabaur, in ihrem AI Model Hub in Deutschland. Nach Angaben von IONOS werden Eingaben und Ausgaben weder protokolliert noch zum Training von Modellen verwendet. Mit IONOS besteht ein Vertrag zur Auftragsverarbeitung (AVV).'}
      </p>
      <p>
        {isEnglish
          ? 'To find matching passages of our manual and help texts, the Assistant searches them with a short search text that it derives from your question (at most 500 characters). For this search, the search text, but not the rest of the conversation, is turned into a numerical vector with Google Cloud Vertex AI, operated in the EU by Google, which already hosts our platform (see the section on hosting). The manual and help texts searched contain only publicly available content.'
          : 'Um passende Stellen in unserem Handbuch und unseren Hilfetexten zu finden, durchsucht der Assistent sie mit einem kurzen Suchtext, den er aus deiner Frage bildet (höchstens 500 Zeichen). Für diese Suche wird der Suchtext, nicht aber der übrige Gesprächsverlauf, mit Google Cloud Vertex AI in einen Zahlenvektor umgewandelt; der Dienst wird von Google in der EU betrieben, das bereits unsere Plattform hostet (siehe den Abschnitt zum Hosting). Das durchsuchte Handbuch und die Hilfetexte enthalten nur öffentlich zugängliche Inhalte.'}
      </p>
      <p>
        {isEnglish
          ? 'We do not store your conversations. A conversation is kept only in the browser tab in which you have it (session storage) and is deleted when you close the tab or log out. Our server logs contain no content of the conversations, only anonymous counts such as the number of requests and errors. To prevent misuse, we count your requests for a limited time in the server\'s memory.'
          : 'Wir speichern deine Gespräche nicht. Ein Gespräch liegt nur in dem Browser-Tab, in dem du es führst (Sitzungsspeicher), und wird gelöscht, wenn du den Tab schließt oder dich abmeldest. Unsere Server-Protokolle enthalten keine Inhalte der Gespräche, nur anonyme Zählungen, etwa die Zahl der Anfragen und Fehler. Um Missbrauch zu verhindern, zählen wir deine Anfragen für begrenzte Zeit im Arbeitsspeicher des Servers.'}
      </p>
      <p>
        {isEnglish
          ? 'You can rate an answer. If you rate it as not helpful, you can write in an optional comment what was wrong, and we ask whether we may keep the conversation for 30 days to improve the Assistant. We store your comment, if you write one, and, only if you agree, the conversation, together with the page it was about, but without a reference to your account. Only our admins can read them, and they are deleted automatically after 30 days. Without a comment and without your consent, we only count the rating. Since what is stored contains no reference to your account, we can usually no longer assign it to you once it has been sent; you can still contact us at any time.'
          : 'Du kannst eine Antwort bewerten. Bewertest du sie als nicht hilfreich, kannst du in einem optionalen Kommentar schreiben, was nicht gepasst hat, und wir fragen, ob wir das Gespräch 30 Tage lang aufbewahren dürfen, um den Assistenten zu verbessern. Wir speichern deinen Kommentar, wenn du einen schreibst, und nur wenn du zustimmst auch das Gespräch, jeweils zusammen mit der Seite, um die es ging, aber ohne Bezug zu deinem Konto. Lesen können sie nur unsere Admins, und sie werden nach 30 Tagen automatisch gelöscht. Ohne Kommentar und ohne deine Zustimmung zählen wir nur die Bewertung. Da das Gespeicherte keinen Bezug zu deinem Konto hat, können wir es dir nach dem Absenden in der Regel nicht mehr zuordnen; du kannst dich trotzdem jederzeit an uns wenden.'}
      </p>
      <p>
        {isEnglish
          ? 'Through the Assistant you can also report bugs and suggest ideas for the platform. The Assistant drafts the report; it is only sent when you click the button. We store the report (type, title and description), the page and role you sent it from, your language and a reference to your account, so that we can ask you about it and you can ask the Assistant what became of it. If someone has already reported the same, you can join that report instead; we then store that you joined, with a short summary written by the Assistant, again with a reference to your account. Other users of the platform never see your report text. Our admins read the reports, set their status and can add a note that everyone who sent or joined the report sees. When our admins accept a report for implementation, they publish its content as an issue in our public code repository on GitHub, after checking and if needed rewording it; the issue contains neither your name nor a reference to your account. Six months after a report is closed, we remove the reference to your account from it and from the joins. You can withdraw a report as long as it still has the status new and nobody has joined it.'
          : 'Über den Assistenten kannst du auch Fehler melden und Ideen für die Plattform vorschlagen. Der Assistent entwirft die Meldung; gesendet wird sie erst, wenn du auf den Button klickst. Wir speichern die Meldung (Art, Titel und Beschreibung), die Seite und Rolle, von der du sie geschickt hast, deine Sprache und einen Bezug zu deinem Konto, damit wir dich dazu fragen können und du den Assistenten fragen kannst, was aus ihr geworden ist. Hat jemand dasselbe schon gemeldet, kannst du dich stattdessen anschließen; dann speichern wir, dass du dich angeschlossen hast, mit einer kurzen Zusammenfassung des Assistenten, ebenfalls mit Bezug zu deinem Konto. Andere Nutzende der Plattform sehen deinen Meldungstext nie. Unsere Admins lesen die Meldungen, setzen ihren Stand und können eine Notiz hinzufügen, die alle sehen, die die Meldung geschickt oder sich angeschlossen haben. Nehmen unsere Admins eine Meldung zur Umsetzung an, veröffentlichen sie ihren Inhalt als Issue in unserem öffentlichen Code-Repository auf GitHub, nachdem sie ihn geprüft und bei Bedarf umformuliert haben; das Issue enthält weder deinen Namen noch einen Bezug zu deinem Konto. Sechs Monate nach dem Abschluss einer Meldung entfernen wir den Bezug zu deinem Konto aus ihr und aus den Anschlüssen. Du kannst eine Meldung zurückziehen, solange sie noch den Stand neu hat und sich niemand angeschlossen hat.'}
      </p>
      <p>
        {isEnglish
          ? 'Once a week, a language model of the IONOS AI Model Hub in Germany (see above) writes a summary of the reports and of the comments and conversations kept after a thumbs-down rating, so that we can prioritize our work. For this we send the texts of the reports with their status, page and role, and the comments, questions and answers, but no data from your account, such as your name, email address or account reference. Email addresses in the texts are replaced; other personal details that someone wrote into a text themselves can still be sent. Only our admins read the summary.'
          : 'Einmal pro Woche erstellt ein Sprachmodell des IONOS AI Model Hub in Deutschland (siehe oben) eine Zusammenfassung der Meldungen und der nach einer Daumen-runter-Bewertung aufbewahrten Kommentare und Gespräche, damit wir unsere Arbeit priorisieren können. Dafür übermitteln wir die Texte der Meldungen mit Stand, Seite und Rolle sowie die Kommentare, Fragen und Antworten, aber keine Daten aus deinem Konto wie Name, E-Mail-Adresse oder Kontobezug. E-Mail-Adressen in den Texten werden ersetzt; andere persönliche Angaben, die jemand selbst in einen Text geschrieben hat, können trotzdem übermittelt werden. Die Zusammenfassung lesen nur unsere Admins.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis for answering your questions is Art. 6 para. 1 lit. b GDPR, since you use the Assistant as part of your use of the platform. Keeping a conversation rated as not helpful is based on your consent (Art. 6 para. 1 lit. a GDPR), which you can withdraw at any time with effect for the future. Storing your reports and joins is part of your use of the platform (Art. 6 para. 1 lit. b GDPR). Storing a comment on a thumbs-down rating, writing the weekly summary and publishing accepted reports on GitHub are based on our legitimate interest in improving the platform and the Assistant (Art. 6 para. 1 lit. f GDPR). Storing the conversation in your browser tab is strictly necessary for the Assistant you requested (Section 25 para. 2 no. 2 TDDDG).'
          : 'Rechtsgrundlage für die Beantwortung deiner Fragen ist Art. 6 Abs. 1 lit. b DSGVO, da du den Assistenten im Rahmen deiner Nutzung der Plattform verwendest. Das Aufbewahren eines als nicht hilfreich bewerteten Gesprächs beruht auf deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du jederzeit mit Wirkung für die Zukunft widerrufen kannst. Das Speichern deiner Meldungen und Anschlüsse gehört zu deiner Nutzung der Plattform (Art. 6 Abs. 1 lit. b DSGVO). Das Speichern eines Kommentars zu einer Daumen-runter-Bewertung, die wöchentliche Zusammenfassung und das Veröffentlichen angenommener Meldungen auf GitHub beruhen auf unserem berechtigten Interesse, die Plattform und den Assistenten zu verbessern (Art. 6 Abs. 1 lit. f DSGVO). Das Speichern des Gesprächs in deinem Browser-Tab ist für den von dir gewünschten Assistenten unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).'}
      </p>
    </>
  );
};

/** edu-hub only: the participants API (functions/apiProxy). */
export const PrivacyFunderReports: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Reports to Funding Organizations' : 'Berichte an Fördermittelgeber'}
      </h2>
      <p>
        {isEnglish
          ? 'Some courses are financed by funding organizations. To show how the funding was used, the funder of a course can retrieve a report on its participants via an interface, separately for each course site (e.g. Kiel or online). Each participant is assigned to the course site of their first attendance or, without one, to the course site EduHub shows for the course. The report contains no names or email addresses, only a pseudonymized identifier per participant, the enrollment status and date, the occupation status (e.g. student) and which certificates were issued, with the date of issue and, if a certificate was withdrawn, the date of withdrawal. Registrations of deleted accounts remain in the report with these details; the certificates themselves are deleted with the account (see "Deleting Your Account").'
          : 'Einige Kurse werden von Fördermittelgebern finanziert. Um die Verwendung der Fördermittel nachzuweisen, kann der Fördermittelgeber eines Kurses über eine Schnittstelle einen Bericht zu dessen Teilnehmenden abrufen, getrennt nach Kursstandort (z. B. Kiel oder online). Jede:r Teilnehmende wird dem Kursstandort der ersten Teilnahme zugeordnet oder, ohne Teilnahme, dem Kursstandort, den EduHub für den Kurs anzeigt. Der Bericht enthält keine Namen oder E-Mail-Adressen, sondern nur eine pseudonymisierte Kennung je Teilnehmer:in, Anmeldestatus und -datum, den Beschäftigungsstatus (z. B. Studierende:r) sowie, welche Zertifikate ausgestellt wurden, mit Ausstellungsdatum und, falls ein Zertifikat entzogen wurde, dem Datum des Entzugs. Anmeldungen gelöschter Konten bleiben mit diesen Angaben im Bericht; die Zertifikate selbst werden mit dem Konto gelöscht (siehe „Löschen deines Kontos“).'}
      </p>
      <p>
        {isEnglish
          ? 'Each funder only receives data on the courses it funds. The legal basis is our legitimate interest in proving the proper use of the funding (Art. 6 para. 1 lit. f GDPR). The funders process the data under their own responsibility; their own privacy policies apply. You can object to this processing (Art. 21 GDPR).'
          : 'Jeder Fördermittelgeber erhält nur Daten zu den Kursen, die er fördert. Rechtsgrundlage ist unser berechtigtes Interesse am Nachweis der ordnungsgemäßen Verwendung der Fördermittel (Art. 6 Abs. 1 lit. f DSGVO). Die Fördermittelgeber verarbeiten die Daten in eigener Verantwortung; es gelten ihre eigenen Datenschutzerklärungen. Du kannst dieser Verarbeitung widersprechen (Art. 21 DSGVO).'}
      </p>
    </>
  );
};

/** StuJo only. */
export const PrivacyJobLetter: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Job-Letter' : 'Job-Letter'}
      </h2>
      <p>
        {isEnglish
          ? 'If you subscribe to the Job-Letter, we store your selected filters (category, region) with your account and send you new job postings by email once a week, to the email address of your account (see "Sending Emails"). The legal basis is your consent (Art. 6 para. 1 lit. a GDPR), which you give by subscribing.'
          : 'Wenn du den Job-Letter abonnierst, speichern wir die gewählten Filter (Kategorie, Region) zu deinem Konto und schicken dir einmal pro Woche neue Stellenangebote per E-Mail an die E-Mail-Adresse deines Kontos (siehe „E-Mail-Versand“). Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du mit dem Abonnieren erteilst.'}
      </p>
      <p>
        {isEnglish
          ? 'You can unsubscribe at any time on the Job-Letter page; the emails then stop. Your filters stay stored so that you can resume the subscription later, and are deleted with your account.'
          : 'Du kannst den Job-Letter jederzeit auf der Job-Letter-Seite abbestellen; dann endet der Versand. Deine Filter bleiben gespeichert, damit du das Abo später fortsetzen kannst, und werden mit deinem Konto gelöscht.'}
      </p>
    </>
  );
};

/**
 * edu-hub only. Changed practice (ADR 0015, policy version 2026-12-29): Tickets replace the external
 * questionnaire, and one person can book for others. DRAFT for the legal check (issue #2358): not for
 * production before it.
 */
export const PrivacyTickets: FC = () => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h3 className="text-lg mt-2 mb-2 italic">Tickets</h3>
      <p>
        {isEnglish
          ? 'When you book a ticket or apply for an offering with one, we store the ticket type and extras you chose, their prices, your answers to the questions about the offering, and the time and status of the order. EduHub collects these details itself; no external questionnaire tool is involved. We use them to process your booking or application and to run the offering. The instructors and the responsible admins of the organizing organization can see them. The legal basis is Art. 6 para. 1 lit. b GDPR (performance of a contract and pre-contractual measures).'
          : 'Wenn du ein Ticket buchst oder dich mit einem Ticket auf ein Angebot bewirbst, speichern wir die gewählte Ticketart und die Extras, ihre Preise, deine Antworten auf die Fragen zum Angebot sowie Zeitpunkt und Status der Bestellung. Diese Angaben erhebt EduHub selbst; ein externes Umfragewerkzeug ist nicht beteiligt. Wir verwenden sie, um deine Buchung oder Bewerbung zu bearbeiten und das Angebot durchzuführen. Die Kursleitung und die zuständigen Admins der veranstaltenden Organisation können sie einsehen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung und vorvertragliche Maßnahmen).'}
      </p>
      <p>
        {isEnglish
          ? 'For some offerings, someone else can book a ticket for you. In that case we receive your data from the person who books: your name, your email address, the ticket type and extras chosen for you, and the answers to the questions about the offering. If the email address already belongs to a user account, we register that account; otherwise we create a guest record without an account. There is no double opt-in. Once the order is completed, we send you an email saying who registered you, with the date and place of the offering and a link to this privacy policy. The instructors and the responsible admins of the organizing organization see your details and the name and email address of the person who booked. We do not sign you up for any newsletter. We do not pass your details on to the payment service provider when the ticket is bought; if it is refunded, your name appears on the credit note that Stripe issues to the person who booked.'
          : 'Bei manchen Angeboten kann jemand anderes ein Ticket für dich buchen. Dann erhalten wir deine Daten von der Person, die bucht: deinen Namen, deine E-Mail-Adresse, die für dich gewählte Ticketart und die Extras sowie die Antworten auf die Fragen zum Angebot. Gehört die E-Mail-Adresse schon zu einem Nutzerkonto, melden wir dieses Konto an; sonst legen wir einen Gast-Datensatz ohne Konto an. Ein Double-Opt-in gibt es dabei nicht. Sobald die Bestellung abgeschlossen ist, schicken wir dir eine E-Mail, in der steht, wer dich angemeldet hat, mit Datum und Ort des Angebots und einem Link auf diese Datenschutzerklärung. Die Kursleitung und die zuständigen Admins der veranstaltenden Organisation sehen deine Angaben sowie Namen und E-Mail-Adresse der Person, die gebucht hat. Für einen Newsletter tragen wir dich nicht ein. An den Zahlungsdienstleister geben wir deine Angaben beim Kauf nicht weiter; wird das Ticket erstattet, steht dein Name auf der Gutschrift, die Stripe für die Person ausstellt, die gebucht hat.'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis for this is Art. 6 para. 1 lit. f GDPR. The legitimate interest of the person who books, of the organizers and of us is to carry out the booking and to know who is taking part. You can object to this at any time (Art. 21 GDPR), for example by email to us; as a guest you can also have your data deleted yourself through the personal link in our emails. If your ticket is cancelled, we inform the person who booked it, who also receives any refund.'
          : 'Rechtsgrundlage dafür ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse der Person, die bucht, der Veranstalter:innen und von uns liegt darin, die Buchung durchzuführen und zu wissen, wer teilnimmt. Du kannst dem jederzeit widersprechen (Art. 21 DSGVO), zum Beispiel per E-Mail an uns; als Gast kannst du deine Daten auch selbst über den persönlichen Link in unseren E-Mails löschen lassen. Wird dein Ticket storniert, informieren wir die Person, die es gebucht hat; sie erhält auch eine eventuelle Erstattung.'}
      </p>
      <p>
        {isEnglish
          ? 'We delete the details of guests on the same schedule as other guest data (see "Guest Registration for Events"), even if the order was not completed. If you have a user account, we delete your answers together with the account. Invoices are kept as described under "Payment Processing". If you book tickets for other people, please only enter people who have agreed to this.'
          : 'Die Angaben von Gästen löschen wir nach denselben Fristen wie andere Gast-Daten (siehe „Gast-Anmeldung zu Veranstaltungen“), auch wenn die Bestellung nicht abgeschlossen wurde. Hast du ein Nutzerkonto, löschen wir deine Antworten zusammen mit dem Konto. Rechnungen bewahren wir auf wie unter „Zahlungsabwicklung“ beschrieben. Wenn du Tickets für andere buchst, trage bitte nur Personen ein, die damit einverstanden sind.'}
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyFormbricks: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Data Collection via Formbricks' : 'Datenerfassung über Formbricks'}
      </h2>
      <p>
        {isEnglish
          ? 'We collect personal data through forms and surveys that are integrated within the EduHub platform. This includes:'
          : 'Wir erheben personenbezogene Daten über Formulare und Umfragen, die innerhalb der Plattform EduHub eingebunden sind. Dies umfasst:'}
      </p>
      <ul className="list-disc list-inside pl-5">
        <li>
          {isEnglish
            ? 'Registration and applications for courses, events, and other educational offerings, unless they are booked with a ticket (see "Tickets")'
            : 'Registrierung und Bewerbungen für Kurse, Veranstaltungen und andere Bildungsangebote, soweit sie nicht über ein Ticket gebucht werden (siehe „Tickets“)'}
        </li>
        <li>
          {isEnglish
            ? 'Onboarding processes for courses, events, and new instructors'
            : 'Onboarding-Prozesse für Kurse, Veranstaltungen und neue Dozent:innen'}
        </li>
        <li>
          {isEnglish
            ? 'Evaluation surveys for past courses and events to improve our offerings and the platform'
            : 'Evaluationsumfragen zu vergangenen Kursen und Veranstaltungen zur Verbesserung unserer Angebote und der Plattform'}
        </li>
      </ul>
      <p>
        {isEnglish
          ? 'For this purpose, we use the tool "Formbricks" from Formbricks GmbH. Formbricks is used exclusively as a technical service provider and data processor in accordance with Art. 28 GDPR.'
          : 'Hierfür setzen wir das Tool „Formbricks" der Formbricks GmbH ein. Formbricks wird ausschließlich als technischer Dienstleister und Auftragsverarbeiter gemäß Art. 28 DSGVO eingesetzt.'}
      </p>
      <p>
        {isEnglish
          ? 'The processing of data is carried out exclusively on our instructions. For registration, applications, and onboarding processes, the data processing serves the purpose of carrying out pre-contractual measures as well as fulfilling the contract (Art. 6 para. 1 lit. b GDPR). For evaluation surveys, the data processing is based on our legitimate interest in improving our educational offerings and the platform (Art. 6 para. 1 lit. f GDPR).'
          : 'Die Verarbeitung der Daten erfolgt ausschließlich auf unsere Weisung. Für Registrierung, Bewerbungen und Onboarding-Prozesse dient die Datenverarbeitung dem Zweck der Durchführung vorvertraglicher Maßnahmen sowie der Erfüllung des Vertrags (Art. 6 Abs. 1 lit. b DSGVO). Für Evaluationsumfragen beruht die Datenverarbeitung auf unserem berechtigten Interesse an der Verbesserung unserer Bildungsangebote und der Plattform (Art. 6 Abs. 1 lit. f DSGVO).'}
      </p>
      <p>
        {isEnglish
          ? 'A contract for data processing (DPA) exists with the provider.'
          : 'Mit dem Anbieter besteht ein Vertrag zur Auftragsverarbeitung (AVV).'}
      </p>
      <p>
        {isEnglish
          ? 'The data is processed on servers within the European Union.'
          : 'Die Daten werden auf Servern innerhalb der Europäischen Union verarbeitet.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://formbricks.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://formbricks.com/privacy
        </a>
      </p>
    </>
  );
};

export const PrivacyPayments: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Payment Processing' : 'Zahlungsabwicklung'}
      </h2>
      <p>
        {isEnglish
          ? 'For the processing of paid offerings, we use external payment service providers, currently Stripe.'
          : 'Für die Abwicklung kostenpflichtiger Angebote nutzen wir externe Zahlungsdienstleister, derzeit Stripe.'}
      </p>
      <p>
        {isEnglish
          ? 'Stripe is used as an independent responsible party for payment processing and as a data processor within the meaning of Art. 28 GDPR for certain processing operations.'
          : 'Stripe wird als eigenständiger Verantwortlicher für die Zahlungsabwicklung sowie als Auftragsverarbeiter im Sinne des Art. 28 DSGVO für bestimmte Verarbeitungsvorgänge eingesetzt.'}
      </p>
      <p>
        {isEnglish
          ? 'A contract for data processing (DPA) exists with the provider.'
          : 'Mit dem Anbieter besteht ein Vertrag zur Auftragsverarbeitung (AVV).'}
      </p>
      <p>
        {isEnglish
          ? 'The provider only receives the data necessary for payment processing. The platform operator does not have access to complete payment data (e.g., credit card numbers).'
          : 'Der Anbieter erhält nur die für die Zahlungsabwicklung erforderlichen Daten. Der Plattformbetreiber erhält keinen Zugriff auf vollständige Zahlungsdaten (z. B. Kreditkartennummern).'}
      </p>
      <p>
        {isEnglish
          ? 'You can pay by card or by SEPA direct debit. Stripe also creates the invoice and provides it as a PDF and online; for this it processes your name, email address and, where provided, your billing address. We keep invoices for the statutory retention periods (section 147 AO, section 257 HGB).'
          : 'Du kannst per Karte oder per SEPA-Lastschrift bezahlen. Stripe erstellt außerdem die Rechnung und stellt sie als PDF und online bereit; dafür verarbeitet Stripe deinen Namen, deine E-Mail-Adresse und ggf. deine Rechnungsadresse. Rechnungen bewahren wir für die gesetzlichen Aufbewahrungsfristen auf (§ 147 AO, § 257 HGB).'}
      </p>
      <p>
        {isEnglish
          ? 'The legal basis is Art. 6 para. 1 lit. b GDPR.'
          : 'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://stripe.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://stripe.com/privacy
        </a>
      </p>
    </>
  );
};

/** edu-hub only. */
export const PrivacyAnalytics: FC<SectionProps> = ({ n }) => {
  const isEnglish = useIsEnglish();

  return (
    <>
      <h2 className="text-xl mt-6 mb-2">
        {n}. {isEnglish ? 'Web Analytics' : 'Webanalyse'}
      </h2>
      <h3 className="text-lg mt-2 mb-2 italic">Plausible Analytics</h3>
      <p>
        {isEnglish
          ? 'This website uses Plausible Analytics, a privacy-friendly web analytics service. The provider is Plausible Insights OÜ, Västriku tn 2, 50403 Tartu, Estonia.'
          : 'Diese Website nutzt Plausible Analytics, einen datenschutzfreundlichen Webanalysedienst. Anbieter ist Plausible Insights OÜ, Västriku tn 2, 50403 Tartu, Estland.'}
      </p>
      <p>
        {isEnglish
          ? 'Plausible Analytics does not use cookies and does not store any personal data. Only aggregated data is collected that cannot be traced back to individual persons. The data is processed exclusively on servers within the European Union.'
          : 'Plausible Analytics verwendet keine Cookies und speichert keine personenbezogenen Daten. Es werden ausschließlich aggregierte Daten erhoben, die nicht auf einzelne Personen zurückgeführt werden können. Die Verarbeitung erfolgt ausschließlich auf Servern innerhalb der Europäischen Union.'}
      </p>
      <p>
        {isEnglish
          ? 'Plausible Analytics stores nothing on your device (no cookies, no local storage). With each page view the script transmits the page visited, the referring page (referrer) and the width of your browser window. To count visits without recognizing you, Plausible derives an anonymous identifier from your IP address and browser that changes every day; the IP address itself is not stored. The use is based on our legitimate interest in anonymous reach measurement to improve our offering (Art. 6 para. 1 lit. f GDPR). You can object to this at any time (Art. 21 GDPR), for example by blocking the loading of the script in your browser with a content blocker.'
          : 'Plausible Analytics speichert nichts auf deinem Endgerät (keine Cookies, kein lokaler Speicher). Bei jedem Seitenaufruf übermittelt das Skript die aufgerufene Seite, die verweisende Seite (Referrer) und die Breite deines Browserfensters. Um Besuche zu zählen, ohne dich wiederzuerkennen, bildet Plausible aus deiner IP-Adresse und deinem Browser eine anonyme Kennung, die sich täglich ändert; die IP-Adresse selbst wird nicht gespeichert. Die Nutzung erfolgt auf Grundlage unseres berechtigten Interesses an einer anonymen Reichweitenmessung zur Verbesserung unseres Angebots (Art. 6 Abs. 1 lit. f DSGVO). Du kannst dem jederzeit widersprechen (Art. 21 DSGVO), z. B. indem du das Laden des Skripts in deinem Browser mit einem Content-Blocker unterbindest.'}
      </p>
      <p>
        {isEnglish ? 'Further information: ' : 'Weitere Informationen: '}
        <a
          href="https://plausible.io/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-label-secondary"
        >
          https://plausible.io/privacy
        </a>
      </p>
    </>
  );
};

/** A policy version (ISO date) as the long date the policy shows, e.g. "5. November 2026". */
const formatVersionDate = (version: string, isEnglish: boolean) =>
  new Date(`${version}T12:00:00Z`).toLocaleDateString(isEnglish ? 'en-US' : 'de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });

export const PrivacyAsOfDate: FC = () => {
  const isEnglish = useIsEnglish();
  const asOf = formatVersionDate(PRIVACY_POLICY_VERSION, isEnglish);

  return (
    <>
      <div className="mt-12 mb-8">
        <p className="text-sm text-label-secondary">
          {isEnglish ? `As of: ${asOf}` : `Stand: ${asOf}`}
        </p>
      </div>
    </>
  );
};
