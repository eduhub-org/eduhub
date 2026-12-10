# ADR 0011: Keep funder-relevant facts when an account is deleted, and record Certificate withdrawal

## Status
Proposed (2026-12-10)

## Context

Funder Reports (see `CONTEXT.md`, ADR 0010) must keep counting people who
later delete their account, just as EduHub's own statistics do: the
Registration rows stay, the user is marked `DELETED`, and the participant id
stays the same.

Account deletion (`functions/callNodeFunction/anonymizeUser/`) however also
sets, on every Registration of the person, `achievementCertificateURL`,
`attendanceCertificateURL`, `location` and the user's `occupation` to `null`.
Afterwards a report can no longer say whether the person received a
Certificate, may move them to another Course Instance through the location
fallback, and loses their occupation for the statistics.

Separately, an Organizer removing a Certificate
(`REMOVE_ACHIEVEMENT_CERTIFICATES` / `REMOVE_ATTENDANCE_CERTIFICATES`) sets the
same link to `null`, so a withdrawal cannot be told apart from never having
been issued, and EduHub records no issue date at all. The DLC asked for an
issue date and an optional withdrawal date.

Alternatives considered for the Certificate data:

- **A separate certificate table** with one row per issuing. Keeps a full
  history, which funders do not need.
- **No new data**, reporting only what exists now. Loses withdrawals and
  dates.
- **Two timestamps per Certificate kind on the Registration.** Chosen.

## Decision

- Each Registration gets `achievementCertificateIssuedAt`,
  `achievementCertificateWithdrawnAt`, `attendanceCertificateIssuedAt` and
  `attendanceCertificateWithdrawnAt`.
  - Creating the PDF the first time sets `IssuedAt`.
  - Regenerating an existing Certificate keeps `IssuedAt`.
  - Removing a Certificate sets `WithdrawnAt` and deletes the PDF.
  - Issuing it again after a withdrawal clears `WithdrawnAt` and sets a new
    `IssuedAt`.
- Account deletion keeps `location`, `occupation` and the four timestamps. It
  still deletes the Certificate PDFs, the links to them and all other
  personal data.
- Existing Certificates are backfilled once, by the migration that adds the
  timestamps, so the deployment that starts keeping them on account deletion
  already has them: `IssuedAt` is the project submission deadline that
  applies to the Course (`Course.projectSubmissionDeadline`, else
  `Program.defaultProjectSubmissionDeadline`); where both are empty, the end
  of the Course's last Session; where there is none, when the Registration
  was last changed. The PDF's creation time in Cloud Storage would be more
  precise, but a migration cannot read it; refining the dates from it later
  is optional.
- Accounts deleted before this change are not reconstructed: their
  Certificates and locations stay unknown.
- Instructor certificates (`CourseInstructor.certificateURL`) are not
  affected.

## Consequences

- The privacy notice must say that deleted accounts remain in funder
  statistics with location, occupation and the fact and dates of Certificates.
  The notice text has to separate what changes in practice (keeping location,
  occupation and Certificate dates) from what was already done but is newly
  documented (Registrations of deleted accounts staying in statistics).
- Funder Reports are complete for deletions from this change on; for earlier
  ones they lack Certificates, and the Course Instance comes from the
  fallback rule.
- Every place that creates, regenerates or removes Certificates has to
  maintain the timestamps, including the degree participations tab.
- The backfilled dates are approximate.
