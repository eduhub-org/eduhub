#!/usr/bin/env python3
"""Refine backfilled Certificate issue dates from Cloud Storage (ADR 0011).

The migration that added the certificate timestamps dated every existing
Certificate from the Course's project submission deadline (else the Program's
default, else the end of the last Session, else the Registration's last
change). This one-off script replaces such
a backfilled `IssuedAt` with the creation time of the Certificate PDF, but
only where that time is plausible for the Course. Dry run by default; see
README.md next to this file for how to run it against staging and production.
"""

import argparse
import os
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Callable, Optional

# How far a PDF's creation time may lie after the backfilled date (and, for a
# Course without Sessions, before it) to be taken as the issue date.
PLAUSIBILITY_LIMIT = timedelta(days=183)  # about 6 months

# A PDF creation day shared by more Certificates than this is listed in the
# report as a likely bulk event (import from the previous platform, mass
# regeneration).
BULK_DAY_THRESHOLD = 50

KINDS = ("achievement", "attendance")
UPDATES_PER_REQUEST = 50

REGISTRATIONS_QUERY = """
query RegistrationsWithCertificates {
  CourseEnrollment(
    where: {_or: [
      {achievementCertificateURL: {_is_null: false, _neq: ""}},
      {attendanceCertificateURL: {_is_null: false, _neq: ""}}
    ]}
    order_by: {id: asc}
  ) {
    id
    achievementCertificateURL
    attendanceCertificateURL
    achievementCertificateIssuedAt
    attendanceCertificateIssuedAt
    Course {
      projectSubmissionDeadline
      Program { defaultProjectSubmissionDeadline }
      Sessions_aggregate {
        aggregate {
          min { startDateTime }
          max { endDateTime }
        }
      }
    }
  }
}
"""


@dataclass(frozen=True)
class Certificate:
    registration_id: int
    kind: str  # "achievement" or "attendance"
    object_name: str
    issued_at: Optional[datetime]
    # The date the migration backfilled: project submission deadline, else
    # the Program's default, else the end of the last Session.
    reference_date: Optional[datetime]
    first_session_start: Optional[datetime]


@dataclass(frozen=True)
class Decision:
    certificate: Certificate
    action: str  # "update", "unchanged" or "skip"
    reason: str = ""
    pdf_created_at: Optional[datetime] = None
    new_issued_at: Optional[datetime] = None

    @property
    def plausible(self):
        return self.action in ("update", "unchanged")


def _timestamp(value):
    return datetime.fromisoformat(value) if value else None


def certificates_from_registrations(rows):
    certificates = []
    for row in rows:
        course = row["Course"]
        aggregate = course["Sessions_aggregate"]["aggregate"]
        program = course.get("Program") or {}
        reference = (
            _timestamp(course.get("projectSubmissionDeadline"))
            or _timestamp(program.get("defaultProjectSubmissionDeadline"))
            or _timestamp(aggregate["max"]["endDateTime"])
        )
        for kind in KINDS:
            link = row[f"{kind}CertificateURL"]
            if not link:
                continue
            certificates.append(
                Certificate(
                    registration_id=row["id"],
                    kind=kind,
                    object_name=link,
                    issued_at=_timestamp(row[f"{kind}CertificateIssuedAt"]),
                    reference_date=reference,
                    first_session_start=_timestamp(aggregate["min"]["startDateTime"]),
                )
            )
    return certificates


def _from_backfill(certificate, migrated_at):
    # The trigger sets IssuedAt to the time of issue, so anything later than
    # the migration came from it, unless it is the backfilled date itself (a
    # deadline that lay in the future when it ran).
    issued = certificate.issued_at
    return issued is None or issued <= migrated_at or issued == certificate.reference_date


def _read(pdf_created, object_name):
    try:
        return pdf_created(object_name)
    except Exception as error:  # noqa: BLE001 - an unreadable time keeps the backfilled date
        print(f"warning: cannot read {object_name}: {error}", file=sys.stderr)
        return None


def _decide(certificate, pdf_created, migrated_at):
    if not _from_backfill(certificate, migrated_at):
        return Decision(certificate, "skip", "issued after the migration")
    if certificate.reference_date is None:
        return Decision(certificate, "skip", "no reference date")
    created = _read(pdf_created, certificate.object_name)
    if created is None:
        return Decision(certificate, "skip", "missing PDF")
    if created > migrated_at:
        # Regenerated since: the object's creation time is not the issue date.
        return Decision(certificate, "skip", "PDF created after the migration", created)
    earliest = certificate.first_session_start or certificate.reference_date - PLAUSIBILITY_LIMIT
    if not earliest <= created <= certificate.reference_date + PLAUSIBILITY_LIMIT:
        return Decision(certificate, "skip", "implausible", created)
    if created == certificate.issued_at:
        return Decision(certificate, "unchanged", pdf_created_at=created)
    return Decision(certificate, "update", pdf_created_at=created, new_issued_at=created)


def plan(certificates, pdf_created: Callable[[str], Optional[datetime]], migrated_at):
    """Decide per Certificate whether the PDF creation time replaces IssuedAt."""
    return [_decide(certificate, pdf_created, migrated_at) for certificate in certificates]


def bulk_days(decisions, threshold=BULK_DAY_THRESHOLD):
    """(UTC day, Certificates with a PDF created that day, how many plausible)
    for every day shared by more than `threshold` Certificates."""
    counts, plausible = Counter(), Counter()
    for decision in decisions:
        if decision.pdf_created_at is None:
            continue
        day = decision.pdf_created_at.date()
        counts[day] += 1
        plausible[day] += decision.plausible
    return [(day, counts[day], plausible[day]) for day in sorted(counts) if counts[day] > threshold]


def _update_mutation(batch):
    """One aliased update per decision; values go in variables."""
    declarations, fields, variables = [], [], {}
    for index, decision in enumerate(batch):
        certificate = decision.certificate
        column = f"{certificate.kind}CertificateIssuedAt"
        current = (
            {"_is_null": True} if certificate.issued_at is None else {"_eq": certificate.issued_at.isoformat()}
        )
        declarations.append(f"$where{index}: CourseEnrollment_bool_exp!, $set{index}: CourseEnrollment_set_input!")
        fields.append(
            f"  u{index}: update_CourseEnrollment(where: $where{index}, _set: $set{index}) {{ affected_rows }}"
        )
        variables[f"where{index}"] = {"id": {"_eq": certificate.registration_id}, column: current}
        variables[f"set{index}"] = {column: decision.new_issued_at.isoformat()}
    query = "mutation RefineCertificateIssueDates(" + ", ".join(declarations) + ") {\n" + "\n".join(fields) + "\n}"
    return query, variables


def apply_updates(decisions, hasura):
    """Write the new IssuedAt of every "update" decision, only where the row
    still holds the date the decision was made from. Returns (written,
    conflicts)."""
    updates = [decision for decision in decisions if decision.action == "update"]
    written, conflicts = 0, []
    for start in range(0, len(updates), UPDATES_PER_REQUEST):
        batch = updates[start : start + UPDATES_PER_REQUEST]
        result = hasura(*_update_mutation(batch))
        for index, decision in enumerate(batch):
            if result[f"u{index}"]["affected_rows"] == 1:
                written += 1
            else:
                conflicts.append(decision)
    return written, conflicts


def _iso(value):
    return value.isoformat() if value else ""


def write_report(decisions, days, threshold, out):
    """Tab-separated list of every update and skip, then a summary and the
    bulk days. Unchanged Certificates are only counted."""
    print("registration\tkind\taction\tcurrent\tnew\tobject\tpdfCreated\treason", file=out)
    for decision in decisions:
        if decision.action == "unchanged":
            continue
        certificate = decision.certificate
        print(
            "\t".join(
                [
                    str(certificate.registration_id),
                    certificate.kind,
                    decision.action,
                    _iso(certificate.issued_at),
                    _iso(decision.new_issued_at),
                    certificate.object_name,
                    _iso(decision.pdf_created_at),
                    decision.reason,
                ]
            ),
            file=out,
        )
    actions = Counter(decision.action for decision in decisions)
    reasons = Counter(decision.reason for decision in decisions if decision.action == "skip")
    print(file=out)
    print(f"update: {actions['update']}, unchanged: {actions['unchanged']}, skip: {actions['skip']}", file=out)
    for reason, count in sorted(reasons.items()):
        print(f"  skip, {reason}: {count}", file=out)
    print(file=out)
    print(f"PDF creation days (UTC) shared by more than {threshold} Certificates:", file=out)
    if not days:
        print("  none", file=out)
    for day, count, plausible in days:
        print(f"  {day.isoformat()}\t{count} Certificates\t{plausible} plausible", file=out)


def _hasura_client(url, admin_secret):
    import requests

    session = requests.Session()
    session.headers["x-hasura-admin-secret"] = admin_secret

    def run(query, variables=None):
        response = session.post(url, json={"query": query, "variables": variables or {}}, timeout=120)
        response.raise_for_status()
        body = response.json()
        if body.get("errors"):
            raise RuntimeError(f"Hasura error: {body['errors']}")
        return body["data"]

    return run


def _pdf_created_reader(bucket_name):
    from google.cloud import storage

    bucket = storage.Client().bucket(bucket_name)

    def pdf_created(object_name):
        blob = bucket.get_blob(object_name)
        return blob.time_created if blob else None

    return pdf_created


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "--migrated-at",
        required=True,
        type=datetime.fromisoformat,
        help="When the migration that added the certificate timestamps ran, with "
        "time zone, e.g. 2026-12-15T10:00:00+00:00. Earlier is safe, later is not.",
    )
    parser.add_argument("--apply", action="store_true", help="Write the new dates (default: dry run).")
    parser.add_argument("--bulk-threshold", type=int, default=BULK_DAY_THRESHOLD)
    args = parser.parse_args(argv)
    if args.migrated_at.tzinfo is None:
        parser.error("--migrated-at needs a time zone, e.g. +00:00")

    missing = [name for name in ("HASURA_URL", "HASURA_ADMIN_SECRET", "GCS_BUCKET") if not os.environ.get(name)]
    if missing:
        parser.error(f"missing environment variable(s): {', '.join(missing)}")

    hasura = _hasura_client(os.environ["HASURA_URL"], os.environ["HASURA_ADMIN_SECRET"])
    certificates = certificates_from_registrations(hasura(REGISTRATIONS_QUERY)["CourseEnrollment"])
    decisions = plan(certificates, _pdf_created_reader(os.environ["GCS_BUCKET"]), args.migrated_at)
    write_report(decisions, bulk_days(decisions, args.bulk_threshold), args.bulk_threshold, sys.stdout)

    if not args.apply:
        print("\nDry run: nothing written. Run again with --apply to write.", file=sys.stderr)
        return 0
    written, conflicts = apply_updates(decisions, hasura)
    print(f"\nWritten: {written}", file=sys.stderr)
    for decision in conflicts:
        certificate = decision.certificate
        print(
            f"  not written, changed in the meantime: registration {certificate.registration_id} {certificate.kind}",
            file=sys.stderr,
        )
    return 1 if conflicts else 0


if __name__ == "__main__":
    sys.exit(main())
