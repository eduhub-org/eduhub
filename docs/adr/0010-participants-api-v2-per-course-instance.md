# ADR 0010: Participants API v2 reports per Course Instance

## Status
Proposed (2026-12-10). Agreed in principle with the Digital Learning Campus
(DLC, TH Lübeck); the certificate list below still has to be proposed to them.

## Context

Funders such as the DLC import our courses from the MOOChub feed and fetch the
people taking part through the Participants API (`functions/apiProxy/`). With
MOOChub v4, a course has several bookable `CourseInstance`s (e.g. on site in
Kiel and online), and the DLC has to assign each person to the instance they
booked. A course id alone does not say which one.

v1 already builds one id per Course and location
(`generate_course_hash_id(course_id, location_id)`), the same id the MOOChub
feed uses, so v1's "course" is in fact a **Course Instance** (see
`CONTEXT.md`). Registrations without a stored location (common before the
summer term 2026) are placed by the rule the platform itself uses: ONLINE,
then KIEL, then HEIDE, then any other location.

The DLC proposed a v2 (December 2026): one report per Course Instance, each a
complete snapshot that replaces the previous one, keyed by
`(provider id, courseInstanceId, participant id)`.

## Decision

v2 runs under `/v2/participants`:

- `GET /v2/participants` lists the funder's Course Instances with their
  parent course id and the endpoint of each report. The instance id stays the
  v1 id. The parent course id is a new stable id, derived so that it can never
  equal an instance id (today a Course without locations has the same id in
  both roles). Both are written as `urn:uuid:<uuid>`, the form of the ids in
  the MOOChub v4 feed and of the DLC's schema, so the DLC can match them to
  the feed exactly; the report endpoint path keeps the bare UUID.
- `GET /v2/participants/course-instances/:key` returns the complete,
  unpaginated list of Registrations of one Course Instance.
- Every Registration belongs to exactly one Course Instance: its stored
  location, or else the platform's fallback rule above. A stored location
  the Course no longer offers also falls back, so no Registration is left
  out (v1 leaves such Registrations out of every report).
- Statuses are mapped to the DLC's four values; outcomes travel only through
  Certificates:

  | EduHub | v2 |
  |---|---|
  | APPLIED, INVITED | PENDING |
  | WAITLIST | WAITLISTED |
  | REGISTERED, CONFIRMED, COMPLETED, ABORTED | CONFIRMED |
  | CANCELLED, REJECTED, EXPIRED | CANCELLED |

- Per participant: the salted participant id, `enrollmentStatus`,
  `occupationStatus` (kept for the funder's statistics) and optionally
  `enrollmentDate`. The schema allows additional properties.
- Certificates are a list of issued Certificates only:
  `certificates: [{ "type": "ATTENDANCE" | "ACHIEVEMENT", "issuedAt", "withdrawnAt"? }]`.
  A withdrawn Certificate stays in the list with its withdrawal date (see
  ADR 0011). This replaces v1's `completionStatus` flags and
  `learningAchievements`.
- Course data (title, description, language, credits) is no longer in the
  report; the funder takes it from the MOOChub v4 feed, which must carry the
  credits.
- Degrees are left out of v2 for now. The courses belonging to a degree are
  reported as usual. A degree is to become a MOOChub v4 program with its own
  report endpoint and a `DEGREE` certificate type, once the DLC can represent
  course bundles.
- v1 keeps running unchanged until the DLC has moved to v2; it is then
  switched off on a date agreed with them.

## Consequences

- Assignments to Course Instances are only as good as the stored locations:
  for Registrations before the summer term 2026 in Courses with several
  locations, the instance is the one the platform shows, not necessarily the
  one the person attended.
- The report depends on ADR 0011: without it, deleting an account would make
  issued Certificates and the person's instance disappear from reports.
- The MOOChub v4 feed must use the same instance ids as v2 and include the
  credits; the v4 import is to be finished before v2 is built.
- Adding the degree endpoint later is an extension of v2, not a new version.
