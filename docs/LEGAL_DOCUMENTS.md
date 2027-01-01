# Legal Documents (Terms & Privacy Policy)

## Document Locations

The privacy policy and the imprint TEXT lives in shared components, not in the
pages. Both the EduHub and the StuJo app render them, so there is one source of
truth for wording that applies to both sites:

- **Privacy Policy (Datenschutz) text:** `frontend-nx/apps/edu-hub/components/legal/PrivacySections.tsx`
- **Imprint text:** `frontend-nx/apps/edu-hub/components/legal/ImprintContent.tsx`
- **Terms & Conditions (AGB), EduHub:** `frontend-nx/libs/legal-texts/index.js`.
  `/terms` renders them, and the mails `REGISTRATION_CONFIRMED_PAID`,
  `APPLICATION_RECEIVED_PAID` and `TICKET_ORDER_CONFIRMED` carry them in full, in the version valid when the
  mail is sent (placeholder `[System:Terms]`). A link alone would not do: buyers
  get the terms in text form. Mails customized per course do so too, unless their terms were reworded.
- **Withdrawal function (§ 356a BGB):** `/withdrawal`, linked in the footer of
  every page. The two button labels ("Vertrag widerrufen", "Widerruf
  bestätigen") are the law's; don't reword them. § 6 of the AGB, the notice on
  the buying page (`course.TicketPurchase.withdrawal_*`) and the mail
  `ORDER_REVOKED` describe the same rule (`libs/ticket-rules/withdrawal.js`):
  change them together.
- **Order button (§ 312j (3) BGB):** on the buying page it reads
  "Zahlungspflichtig bestellen" (`course.TicketPurchase.order_with_payment`),
  the wording the law names. A vaguer label can leave the buyer not bound.
- **Terms & Conditions (AGB), StuJo:** `frontend-nx/apps/stujo/pages/agb.tsx`

The pages that render them are thin frames (title, page chrome, section order):

| Route | File |
| --- | --- |
| EduHub `/privacy` (`/datenschutz` redirects here) | `frontend-nx/apps/edu-hub/pages/privacy/index.tsx` |
| EduHub `/imprint` (`/impressum` redirects here) | `frontend-nx/apps/edu-hub/pages/imprint/index.tsx` |
| StuJo `/datenschutz` | `frontend-nx/apps/stujo/pages/datenschutz.tsx` |
| StuJo `/impressum` | `frontend-nx/apps/stujo/pages/impressum.tsx` |

### Why StuJo renders fewer privacy sections

Campus Business Box e.V. runs both sites and is the controller on both, but the
sites do not process the same data. StuJo loads no Plausible or Formbricks
and has no courses, guest registrations or newsletter;
only StuJo publishes job postings. Each page therefore composes the sections
that apply to it, so neither site claims processing that does not happen there.
The organization-accounts section IS shared: a StuJo "employer account" is an
EduHub organization account (the same `OrganizationAdmin` grant, with
`canManageJobs` instead of `canManageDegrees`).

Because the two pages number their sections differently, **never
cross-reference a privacy section by number** -- name it instead. Section
numbers are passed in as a prop for exactly this reason.

## How Consent Tracking Works

When users accept terms during paid course registration:
1. The timestamp is stored in `CourseEnrollment.termsAcceptedAt`
2. Git history tracks which version of the document was active at that time

The timestamp is the server's, not the browser's: the
`course_enrollment_stamp_terms_acceptance` trigger replaces whatever a signed-in
caller sends with `now()`, and rejects an acceptance written on somebody else's
enrollment (an instructor or org admin cannot accept on a participant's behalf).
Only calls with the admin secret, such as `confirmGuestRegistration`, keep the
value they send. Changing or clearing an existing acceptance is blocked by
`course_enrollment_guard_participant_changes`.

The checkbox asks to **accept the AGB** and to **take note of** the privacy
policy. The privacy policy is information (Art. 13 GDPR), not something to
consent to, so it is never phrased as "I accept the privacy policy".

## Where people are told about the privacy policy

| Where | How |
| ----- | --- |
| Keycloak registration and login (including the SSO buttons) | Notice under the form linking `/agb` and `/datenschutz` of the portal the person came from (`template.ftl`, `legalNotice*` messages, `js/home-link.js`) |
| Course page, every non-external registration type | Notice under the registration button (`RegistrationPrivacyNotice`) |
| Paid course registration | AGB checkbox plus privacy note, recorded in `termsAcceptedAt` |
| Guest registration | Same checkbox, required by the server |
| StuJo: publishing a posting, Job-Letter | Notice linking `/datenschutz` |
| Admin-created accounts and speakers | `USER_CREATED` / `SESSION_SPEAKER_ADDED` mails link the policy |
| Policy changes | One-time in-app notice for material changes (below); the policy itself only shows its "Stand" date |

Guest registrations use the same column: `confirmGuestRegistration` sets
`termsAcceptedAt` when the double opt-in link is redeemed, so the timestamp
records the moment the registration became valid.

Job postings use their own column: `JobPosting.termsAcceptedAt` records when
the poster accepted the AGB while publishing a paid posting. The privacy policy
describes this in its job-postings section.

Newsletter consent is tracked separately in `OrganizationNewsletterSubscription`
(`status`, `source`, `updated_at`) rather than as a timestamp on the enrollment,
because it is per organization and can be withdrawn independently.

## How to Update Legal Documents

1. **Edit the document content** in the respective file
2. **Update the version date.** For the privacy policy that is
   `PRIVACY_POLICY_VERSION` in `components/legal/privacyPolicyVersion.ts`,
   which `PrivacyAsOfDate` displays; for the EduHub AGB it is `TERMS_VERSION`
   in `libs/legal-texts/index.js`; the StuJo AGB page carries its own stamp:
   ```tsx
   {isEnglish ? 'As of: [NEW DATE]' : 'Stand: [NEW DATE]'}
   ```
   Colours must come from the `--eduhub-*` token classes
   (`text-label-primary`, `text-label-secondary`). StuJo redefines those tokens
   to dark-on-light, so a literal `text-white` would be invisible there.
3. **Commit with a clear message:**
   ```bash
   git commit -m "docs: Update Terms & Conditions"
   ```
4. **Deploy the changes**

### Changing the privacy policy: who has to be told

Nobody has to accept a new version. Account holders must be **told** when a
change is material for them: new purposes, new recipients or processors, or a
new legal basis. Rewording, corrections and removing processing are not
material.

For a material change:

1. Set `PRIVACY_NOTICE_VERSION` (same file as the policy version) to the new
   `PRIVACY_POLICY_VERSION`, and add the notice text for that version at the
   top of `PRIVACY_NOTICES`: Markdown with a short intro paragraph and one `-`
   bullet per topic, each opening with a short bold lead-in (`**...:**`), in
   German and English. The notice adds the
   title, "you do not need to do anything" and the link to the policy itself.
   Word it as described under "Wording the notice" below. Never edit an entry
   whose version is already in production.

   **Not yet in production?** Then do not start a new version: change the text
   under the existing `PRIVACY_POLICY_VERSION`, extend its `PRIVACY_NOTICES`
   entry, and leave both version constants alone. One notice per production
   deploy. If the deploy happens on a later day, the date may be moved to the
   deploy day (version constants and entry together).
2. Every account created up to `PRIVACY_NOTICE_VERSION` then sees a
   dismissible notice on its next visit; the dismissal is stored in
   `User.privacyNoticeSeenVersion`. Accounts created later saw the new policy
   when they registered and are not shown it.

There is no mail for policy changes yet; the in-app notice reaches people who
log in. If one is needed (a change that matters to people who rarely visit),
add a mail template and a send script in the same PR as the policy change.

For a change that is not material, only bump `PRIVACY_POLICY_VERSION`; leave
`PRIVACY_NOTICE_VERSION` and `PRIVACY_NOTICES` alone.

### Pending for the next notice

Material changes whose notice was deliberately deferred to the next material
update (only `PRIVACY_POLICY_VERSION` was bumped). Whoever writes the next
`PRIVACY_NOTICES` entry adds an item for each of them and empties this list.

- **Expert Directory** (policy version 2026-11-17, ADR 0003): we keep dated
  notes about instructors, speakers and mentors and a "do not contact" mark,
  to contact them about future formats; org admins see these people for their
  own organization's courses. Changed practice (the notes are new), worded as
  such. The directory also finds people by meaning: course, session,
  project and achievement-option texts are turned into vectors with Google
  Cloud Vertex AI (no notes).
- **Reports through the Assistant** (policy version 2026-11-26, issue #2234): people can send
  bug reports and feature ideas through the Assistant, or join existing ones; we keep them with a
  reference to the account until 6 months after the report is closed. A weekly summary of the
  reports and of the 👎 comments and conversations is written by the IONOS AI Model Hub, without
  account data (e-mail addresses in the texts are replaced). A 👎 comment is now kept for 30 days
  even without consent to keep the conversation. Accepted reports are published as issues in the
  public GitHub repository, after an admin checked the text, without names or account references.
  Changed practice (all new), worded as such. The notice was deliberately deferred until more of
  the Assistant work ships (decided 2026-11-26).
- **Guests enrolled by organizers** (policy version 2026-12-10, ADR 0012, issue #2284): the
  organizers of a course or event (instructors, responsible org admins) and the platform admins
  can enroll a guest directly with name, email address and optional
  organization; the registration is confirmed without double opt-in and the guest gets an
  information mail with the privacy policy and their manage link, no newsletter. Legal basis
  Art. 6(1)(f), right to object. Changed practice (new), worded as such. Guests have no account,
  so the in-app notice does not reach them; the information mail is their notice. The paragraph
  still needs approval by the project owner or the data protection officer before release.
- **Funder statistics after account deletion** (policy version 2026-12-10, ADR 0010, ADR 0011,
  issue #2290): two kinds of change, worded apart. Deliberately deferred to go out together with
  the items above (decided 2026-12-10).
  - Changed practice: account deletion now keeps the course site of the first attendance (on site
    or online), the occupation status and whether and when a certificate was issued or withdrawn
    (the certificate files are still deleted); the v2 reports now also carry when a certificate
    was issued or withdrawn (#2293, same policy version, folded in before it was released). Draft:
    "**Förderstatistik:** Die Berichte an Fördermittelgeber enthalten jetzt, wann ein Zertifikat
    ausgestellt oder entzogen wurde. Löschst du dein Konto, behalten wir dafür den Kursstandort
    deiner ersten Teilnahme, deinen Beschäftigungsstatus und diese Zertifikatsangaben; die
    Zertifikate selbst löschen wir weiterhin." / "**Funder statistics:** The reports to funding
    organizations now include when a certificate was issued or withdrawn. If you delete your
    account, we keep the course site of your first attendance, your occupation status and these
    certificate details for them; the certificates themselves are still deleted."
  - More transparency: registrations of deleted accounts already stayed in the statistics, without
    name or email address, and reports were already split by course site. Draft: "Wir erklären
    außerdem genauer, dass deine Kursanmeldungen ohne Namen und E-Mail-Adresse in diesen
    Statistiken bleiben und nach Kursstandort getrennt berichtet werden." / "We also explain in
    more detail that your course registrations remain in these statistics without your name and
    email address and are reported separately for each course site."
- **Tickets** (policy version 2027-01-05, ADR 0015, issue #2358): EduHub collects the details of a
  ticket booking or application itself instead of through Formbricks, and one person can book
  tickets for others by entering their name, email address and answers. Changed practice (new),
  worded as such. Direct registrations no longer use Formbricks either (#2341); they ask for a short
  text in EduHub. Deliberately deferred (decided 2026-12-28). Guests have no account, so the in-app
  notice does not reach them; the mail `TICKET_BOUGHT_FOR_YOU` is their notice. Draft:
  "**Tickets:** Buchst du ein Ticket, erheben wir deine Angaben jetzt direkt in EduHub statt über
  einen externen Fragebogen. Außerdem können andere dich mit anmelden; wir sagen dir dann per
  E-Mail, wer das war." / "**Tickets:** When you book a ticket, we now collect your details directly
  in EduHub instead of through an external questionnaire. Others can also register you; we then tell
  you by email who did."

The policy has no public change history: GDPR asks for the current policy and
for telling users about material changes, not for a changelog. What applied
when is recovered from git (below), and what users were told from
`PRIVACY_NOTICES`.

### Wording the notice

The notice reaches every existing user, and they read each item as "this is
new". Many items in a policy update only document what already happened, so
the wording must keep two kinds of change apart:

- **Changed practice** (we started or stopped doing something): say so plainly
  in the past or present tense - "Wir verzichten auf ...", "Wir nutzen jetzt
  ...".
- **More transparency** (an existing practice is now described, named or
  explained in more detail): let the verb point at the text, not at the
  processing - "Wir nennen jetzt konkret, welche ...", "Wir erklären genauer,
  wie ...". Never "neu" or "ab sofort" next to the practice itself, and no
  "neu beschrieben".
- Format each item as a list entry with a short bold lead-in (`**Kein Meta
  Pixel mehr:**`) followed by one sentence; open with one short paragraph that
  says why and introduces the list. Avoid stacked near-synonyms
  ("transparenter und nachvollziehbarer").
- Lead with the benefit to users where there is one (data we no longer
  collect), keep a calm, informative tone, and say that nothing has to be done
  when that is true (the notice adds that line and the link to the policy
  itself). Informal "Du" in German, as everywhere.
- Name examples (e-mails, online sessions, course chat) rather than vendors;
  the policy itself names the vendors.

Example (version 2026-11-05, under the title "Unsere Datenschutzerklärung hat
sich geändert"):

> Du sollst jederzeit nachvollziehen können, was mit deinen Daten passiert.
> Deshalb haben wir unsere Datenschutzerklärung überarbeitet. Das sind die
> wichtigsten Änderungen:
>
> - **Kein Meta Pixel mehr:** Wir messen die Nutzung unserer Plattform nur
>   noch anonym und ohne Cookies.
> - **Mehr Transparenz bei Dienstleistern:** Wir nennen jetzt konkret, welche
>   Anmeldedienste und technischen Dienstleister wir nutzen, zum Beispiel für
>   E-Mails, Online-Sitzungen und den Kurs-Chat.
> - **Aufzeichnungen und Förderprojekte:** Wir erklären genauer, wie wir mit
>   Aufzeichnungen von Online-Sitzungen umgehen und welche Daten wir im Rahmen
>   unserer Förderprojekte an Fördermittelgeber weitergeben.

## How to Find Which Version a User Accepted

1. Query the user's `termsAcceptedAt` timestamp from their enrollment (or
   `JobPosting.termsAcceptedAt` for a job posting). Both are `timestamptz`:
   pass the **complete** timestamp including its time zone to `--until`, not
   just the date. A date-only bound can select a version published later that
   same day, which the user never accepted.
2. Use git to find the document version at that time:
   ```bash
   # AGB (EduHub); before the text moved to libs/legal-texts (TERMS_VERSION
   # 2027-01-05 and later) it was in frontend-nx/apps/edu-hub/pages/terms/index.tsx
   git log --until="YYYY-MM-DDTHH:MM:SSZ" -1 -- frontend-nx/libs/legal-texts/index.js
   git show <commit-hash>:frontend-nx/libs/legal-texts/index.js
   # AGB (StuJo job postings)
   git log --until="YYYY-MM-DDTHH:MM:SSZ" -1 -- frontend-nx/apps/stujo/pages/agb.tsx
   # Privacy policy (both sites; the version file carries the "Stand" date)
   git log --until="YYYY-MM-DDTHH:MM:SSZ" -1 -- frontend-nx/apps/edu-hub/components/legal/PrivacySections.tsx frontend-nx/apps/edu-hub/components/legal/privacyPolicyVersion.ts
   ```

   The whole privacy policy deliberately lives in that one file so this
   recovery stays a single `git log`. Do not split it across files. Before
   2026-09-09 the text lived in `frontend-nx/apps/edu-hub/pages/privacy/index.tsx`
   -- use `git log --follow` or query that path for older timestamps.

## Internationalization

All legal pages support both German and English translations. The language is automatically determined based on the user's locale setting (`/en/` prefix or browser language). The pages use Next.js router locale detection to conditionally render content.

## Version History

| Date       | Document        | Changes                                   |
| ---------- | --------------- | ----------------------------------------- |
| 2026-02-05 | Terms & Privacy | Initial versions with payment registration |
| 2026-08-27 | Privacy         | Added guest registration (Art. 6(1)(b), 12-month retention, self-service deletion) and the newsletter section (Art. 6(1)(a), Ghost as processor) |
| 2026-09-09 | Privacy         | Text moved into shared components so the StuJo app renders the same wording. Added company/organization accounts (Art. 6(1)(b) for the account and admin grant, Art. 6(1)(f) for the authorization check and admin notification) and, for StuJo only, job postings (Art. 6(1)(b) for publication, Art. 6(1)(f) for the aggregate view counter). Generalized "Profilinformationen" from course participants to the user account, since the section is now shared with a site that has no courses. Replaced the numeric "sections 7 and 8" cross-reference with the section names |
| 2026-11-05 | Privacy         | Removed the Meta Pixel and the Cookiebot consent banner and their sections. Plausible now runs without consent on Art. 6(1)(f) (no cookies, nothing stored on the device; right to object under Art. 21). Rewrote the tracking overview. Added "Cookies und lokale Speicherung" (strictly necessary storage only, § 25(2) Nr. 2 TDDDG) and single sign-on via Digital Learning Campus, Google, LinkedIn and GitHub (name and email only, Art. 6(1)(b), providers as independent controllers) to the shared data-collection section, so StuJo shows both too. The Art. 21 objection notice is now set in normal case inside a framed box instead of capitals (Art. 21(4) asks for a separate, explicit notice, not capitals) |
| 2026-11-05 | Privacy & AGB   | Information chain: notice with AGB and privacy links on the Keycloak registration and login pages (also covering SSO), on course registration, StuJo publishing and the Job-Letter. Paid and guest checkbox now reads "accept the AGB, take note of the privacy policy". `termsAcceptedAt` is stamped by the server and only by the participant. Policy versioning with a one-time in-app notice (`User.privacyNoticeSeenVersion`) |
| 2026-11-05 | Privacy (same version, before deploy) | Named all processors and recipients: Mailgun (email, no open/click tracking), Zoom (attendance list and name matching, camera rule for certificates, recordings by consent: announced, presentation only, camera may be off, EU cloud, deleted 3 months after course end), Matrix/Element via Scheurer Technologies UG on Hetzner in Germany, reports to funding organizations (pseudonymized, Art. 6(1)(f)), public instructor/speaker profiles, self-hosted login and attendance surveys, self-service account deletion and what is kept, SEPA direct debit and Stripe invoices; StuJo: Job-Letter and email sections. Course page states the camera, name and recording rules |
| 2026-11-25 | Privacy         | Added the AI Assistant section (edu-hub only, ADR 0005/0008): what goes to the language model (messages, role, page context, data fetched with the user's own rights), IONOS Cloud GmbH as processor in Germany (no logging or training per IONOS; DPA), search text of `search_knowledge` embedded with Google Vertex AI in the EU (index holds public content only), no stored conversations (tab-only session storage, cleared on logout; content-free metrics), 👎 conversations kept with consent for 30 days without account reference (Art. 6(1)(a)); answering on Art. 6(1)(b). The widget's privacy link now points to `/privacy#assistant`. No one-time notice: the processing is new and voluntary, and the widget links the section where it is used |
| 2026-11-26 | Privacy (same version as 2026-11-25, before deploy) | Assistant processor named as IONOS Cloud GmbH. Course chat: replaced "processed exclusively in Germany" with server and backups in Germany plus Cloudflare, Inc. (USA) as proxy in front of `matrix.opencampus.sh` (EU-US Data Privacy Framework and SCCs, DPA); added the backup rotation (deleted accounts and messages leave the backups after 6 months at the latest). The AVV with Scheurer Technologies UG rests on Annex 1 of the Start & Connect AGB, which Campus Business Box e.V. still has to accept by mail (tech-support-docs `legal/data-processing-agreements.md`) |
| 2026-12-10 | Privacy         | Guest registration: organizers (instructors, responsible org admins) and platform admins can enroll a guest directly with name, email address and optional organization (ADR 0012). No double opt-in; the registration is confirmed at once and the guest gets an information mail in the course's or event's name with date, place, privacy policy link and their manage link, no newsletter. An address with an account enrolls that account. Art. 6(1)(f) with the right to object; same retention as other guest data. Worded as changed practice. No one-time notice (deferred, see above) |
| 2027-01-05 | AGB (#2358) | Tickets (ADR 0015): § 1 open to companies and organizations, § 3 the buyer alone is the contracting party for all tickets of an order, acceptance in EduHub confirms participation, AGB come with the mail confirming the booking or application; § 4 final prices with VAT where it applies, fee includes extras, refunds go to the buyer, direct debits once received; § 5 Formbricks only for applications to free offerings (#2341); § 6 whether there is a right of withdrawal is set per ticket and shown before paying (none only for leisure events on a fixed date, § 312g (2) no. 9 BGB), online withdrawal function (§ 356a BGB) at `/withdrawal`, refund in full, the right ends early only after full performance, with consent and confirmed knowledge; § 7 proof of a lower loss, naming a substitute, retracting an application (also by deleting the account), cancelling single tickets. Text moved to `libs/legal-texts`; mails insert it when sent. Legal check completed |
| 2027-01-05 | Privacy (#2358) | Added "Tickets": details collected in EduHub (Art. 6(1)(b)); people someone else books for (Art. 6(1)(f), data from the buyer, right to object, guest retention). Formbricks only for applications to free offerings, no longer for tickets or direct registrations (#2341). No one-time notice (deferred, see above). Legal check completed |
