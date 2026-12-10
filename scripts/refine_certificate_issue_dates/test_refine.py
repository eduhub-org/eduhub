"""Tests for refine.py: python3 -m pytest scripts/refine_certificate_issue_dates"""

import io
from datetime import date, datetime, timedelta

import refine
from refine import (
    PLAUSIBILITY_LIMIT,
    Certificate,
    apply_updates,
    bulk_days,
    certificates_from_registrations,
    plan,
)


def ts(text):
    return datetime.fromisoformat(text)


MIGRATED_AT = ts("2026-12-15T10:00:00+00:00")
DEADLINE = ts("2024-03-01T00:00:00+00:00")
FIRST_SESSION = ts("2023-10-15T16:00:00+00:00")


def cert(**overrides):
    values = dict(
        registration_id=1,
        kind="achievement",
        object_name="user-1/7/achievement_certificate.pdf",
        issued_at=DEADLINE,
        reference_date=DEADLINE,
        first_session_start=FIRST_SESSION,
    )
    values.update(overrides)
    return Certificate(**values)


def decide(certificate, pdf_created):
    [decision] = plan([certificate], lambda name: pdf_created, MIGRATED_AT)
    return decision


# --- reading the registrations ---------------------------------------------


def registration(**overrides):
    row = {
        "id": 5,
        "achievementCertificateURL": "u/7/achievement_certificate.pdf",
        "attendanceCertificateURL": None,
        "achievementCertificateIssuedAt": "2024-03-01T00:00:00+00:00",
        "attendanceCertificateIssuedAt": None,
        "Course": {
            "projectSubmissionDeadline": "2024-03-01T00:00:00+00:00",
            "Program": {"defaultProjectSubmissionDeadline": "2024-04-01T00:00:00+00:00"},
            "Sessions_aggregate": {
                "aggregate": {
                    "min": {"startDateTime": "2023-10-15T16:00:00+00:00"},
                    "max": {"endDateTime": "2024-02-01T18:00:00+00:00"},
                }
            },
        },
    }
    row.update(overrides)
    return row


def test_reads_one_certificate_per_kind_with_a_link():
    row = registration(attendanceCertificateURL="u/7/attendance_certificate.pdf", attendanceCertificateIssuedAt=None)
    [achievement, attendance] = certificates_from_registrations([row])
    assert achievement == Certificate(
        registration_id=5,
        kind="achievement",
        object_name="u/7/achievement_certificate.pdf",
        issued_at=DEADLINE,
        reference_date=DEADLINE,
        first_session_start=FIRST_SESSION,
    )
    assert attendance.kind == "attendance"
    assert attendance.object_name == "u/7/attendance_certificate.pdf"
    assert attendance.issued_at is None


def test_ignores_empty_links():
    assert certificates_from_registrations([registration(achievementCertificateURL="")]) == []


def test_reference_date_falls_back_to_program_then_last_session_end():
    row = registration()
    row["Course"]["projectSubmissionDeadline"] = None
    [certificate] = certificates_from_registrations([row])
    assert certificate.reference_date == ts("2024-04-01T00:00:00+00:00")

    row["Course"]["Program"] = None
    [certificate] = certificates_from_registrations([row])
    assert certificate.reference_date == ts("2024-02-01T18:00:00+00:00")


def test_course_without_sessions_has_no_first_session_start():
    row = registration()
    row["Course"]["Sessions_aggregate"]["aggregate"] = {"min": {"startDateTime": None}, "max": {"endDateTime": None}}
    [certificate] = certificates_from_registrations([row])
    assert certificate.first_session_start is None


# --- deciding ----------------------------------------------------------------


def test_plausible_pdf_time_replaces_the_backfilled_date():
    pdf = ts("2024-03-04T09:12:33.120000+00:00")
    decision = decide(cert(), pdf)
    assert decision.action == "update"
    assert decision.new_issued_at == pdf
    assert decision.pdf_created_at == pdf


def test_pdf_before_the_first_session_is_implausible():
    decision = decide(cert(), FIRST_SESSION - timedelta(minutes=1))
    assert (decision.action, decision.reason) == ("skip", "implausible")
    assert decision.new_issued_at is None


def test_pdf_more_than_the_limit_after_the_reference_date_is_implausible():
    assert decide(cert(), DEADLINE + PLAUSIBILITY_LIMIT).action == "update"
    decision = decide(cert(), DEADLINE + PLAUSIBILITY_LIMIT + timedelta(seconds=1))
    assert (decision.action, decision.reason) == ("skip", "implausible")


def test_course_without_sessions_allows_the_limit_before_the_reference_date():
    certificate = cert(first_session_start=None)
    assert decide(certificate, DEADLINE - PLAUSIBILITY_LIMIT).action == "update"
    decision = decide(certificate, DEADLINE - PLAUSIBILITY_LIMIT - timedelta(seconds=1))
    assert decision.reason == "implausible"


def test_missing_pdf_keeps_the_backfilled_date():
    decision = decide(cert(), None)
    assert (decision.action, decision.reason) == ("skip", "missing PDF")


def test_certificate_issued_after_the_migration_is_left_alone():
    issued = MIGRATED_AT + timedelta(days=3)
    decision = decide(cert(issued_at=issued), issued)
    assert (decision.action, decision.reason) == ("skip", "issued after the migration")
    assert decision.pdf_created_at is None


def test_backfilled_future_deadline_counts_as_from_the_migration():
    deadline = MIGRATED_AT + timedelta(days=30)
    pdf = MIGRATED_AT - timedelta(days=2)
    decision = decide(cert(issued_at=deadline, reference_date=deadline), pdf)
    assert decision.action == "update"
    assert decision.new_issued_at == pdf


def test_pdf_created_after_the_migration_was_regenerated_and_is_not_used():
    deadline = MIGRATED_AT + timedelta(days=30)
    decision = decide(cert(issued_at=deadline, reference_date=deadline), MIGRATED_AT + timedelta(days=1))
    assert (decision.action, decision.reason) == ("skip", "PDF created after the migration")


def test_without_reference_date_plausibility_cannot_be_checked():
    decision = decide(cert(reference_date=None), ts("2024-03-04T09:00:00+00:00"))
    assert (decision.action, decision.reason) == ("skip", "no reference date")


def test_already_refined_date_is_unchanged():
    pdf = ts("2024-03-04T09:12:33.120000+00:00")
    decision = decide(cert(issued_at=pdf), pdf)
    assert decision.action == "unchanged"


def test_unreadable_pdf_time_counts_as_missing():
    def failing(name):
        raise RuntimeError("forbidden")

    [decision] = plan([cert()], failing, MIGRATED_AT)
    assert (decision.action, decision.reason) == ("skip", "missing PDF")


# --- bulk days -----------------------------------------------------------------


def test_lists_pdf_creation_days_shared_by_more_than_the_threshold():
    import_day = ts("2025-06-02T08:00:00+00:00")  # outside the window: implausible
    good_day = ts("2024-03-04T08:00:00+00:00")
    certificates = [cert(registration_id=i, object_name=f"u{i}/7/achievement_certificate.pdf") for i in range(5)]
    times = {0: import_day, 1: import_day, 2: import_day, 3: good_day, 4: good_day}
    by_object = {certificate.object_name: times[certificate.registration_id] for certificate in certificates}
    decisions = plan(certificates, by_object.get, MIGRATED_AT)
    assert bulk_days(decisions, threshold=2) == [(date(2025, 6, 2), 3, 0)]
    assert bulk_days(decisions, threshold=1) == [(date(2024, 3, 4), 2, 2), (date(2025, 6, 2), 3, 0)]


# --- writing -------------------------------------------------------------------


class FakeHasura:
    def __init__(self, affected=1):
        self.requests = []
        self.affected = affected

    def __call__(self, query, variables):
        self.requests.append((query, variables))
        aliases = [line.split(":")[0].strip() for line in query.splitlines() if "update_CourseEnrollment(" in line]
        return {alias: {"affected_rows": self.affected} for alias in aliases}


def test_apply_writes_only_the_issue_date_guarded_by_the_current_value():
    pdf = ts("2024-03-04T09:12:33.120000+00:00")
    decisions = [decide(cert(registration_id=9, kind="attendance"), pdf), decide(cert(), None)]
    hasura = FakeHasura()
    written, conflicts = apply_updates(decisions, hasura)
    assert (written, conflicts) == (1, [])
    [(query, variables)] = hasura.requests
    assert "update_CourseEnrollment(where: $where0, _set: $set0)" in query
    assert variables == {
        "where0": {"id": {"_eq": 9}, "attendanceCertificateIssuedAt": {"_eq": "2024-03-01T00:00:00+00:00"}},
        "set0": {"attendanceCertificateIssuedAt": "2024-03-04T09:12:33.120000+00:00"},
    }


def test_apply_reports_rows_changed_in_the_meantime():
    decisions = [decide(cert(issued_at=None), ts("2024-03-04T09:00:00+00:00"))]
    hasura = FakeHasura(affected=0)
    written, conflicts = apply_updates(decisions, hasura)
    assert written == 0
    assert [(d.certificate.registration_id, d.certificate.kind) for d in conflicts] == [(1, "achievement")]
    [(_, variables)] = hasura.requests
    assert variables["where0"]["achievementCertificateIssuedAt"] == {"_is_null": True}


# --- end to end ----------------------------------------------------------------


class FakeDatabase:
    """Answers the registrations query and the update mutation from rows."""

    def __init__(self, rows):
        self.rows = {row["id"]: row for row in rows}
        self.mutations = 0

    def __call__(self, query, variables=None):
        if query.startswith("mutation"):
            self.mutations += 1
            result = {}
            for alias in [k[len("where"):] for k in variables if k.startswith("where")]:
                where, values = variables[f"where{alias}"], variables[f"set{alias}"]
                row = self.rows[where["id"]["_eq"]]
                [(column, condition)] = [(k, v) for k, v in where.items() if k != "id"]
                matches = row[column] is None if "_is_null" in condition else row[column] == condition["_eq"]
                if matches:
                    row.update(values)
                result[f"u{alias}"] = {"affected_rows": int(matches)}
            return result
        return {"CourseEnrollment": [dict(row) for row in self.rows.values()]}


def run(monkeypatch, database, pdf_times, *args):
    monkeypatch.setenv("HASURA_URL", "http://hasura.test/v1/graphql")
    monkeypatch.setenv("HASURA_ADMIN_SECRET", "test")
    monkeypatch.setenv("GCS_BUCKET", "bucket")
    monkeypatch.setattr(refine, "_hasura_client", lambda url, secret: database)
    monkeypatch.setattr(refine, "_pdf_created_reader", lambda bucket: pdf_times.get)
    out = io.StringIO()
    monkeypatch.setattr(refine.sys, "stdout", out)
    code = refine.main(["--migrated-at", MIGRATED_AT.isoformat(), *args])
    return code, out.getvalue()


def test_dry_run_writes_nothing_and_lists_changes_and_skips(monkeypatch):
    database = FakeDatabase(
        [registration(id=1), registration(id=2, achievementCertificateURL="u/8/achievement_certificate.pdf")]
    )
    pdf_times = {"u/7/achievement_certificate.pdf": ts("2024-03-04T09:00:00+00:00")}
    code, report = run(monkeypatch, database, pdf_times)
    assert code == 0
    assert database.mutations == 0
    lines = report.splitlines()
    assert (
        "1\tachievement\tupdate\t2024-03-01T00:00:00+00:00\t2024-03-04T09:00:00+00:00"
        "\tu/7/achievement_certificate.pdf\t2024-03-04T09:00:00+00:00\t"
    ) in lines
    assert "2\tachievement\tskip\t2024-03-01T00:00:00+00:00\t\tu/8/achievement_certificate.pdf\t\tmissing PDF" in lines
    assert "update: 1, unchanged: 0, skip: 1" in lines


def test_second_run_changes_nothing(monkeypatch):
    database = FakeDatabase([registration(id=1)])
    pdf_times = {"u/7/achievement_certificate.pdf": ts("2024-03-04T09:00:00+00:00")}
    assert run(monkeypatch, database, pdf_times, "--apply")[0] == 0
    assert database.rows[1]["achievementCertificateIssuedAt"] == "2024-03-04T09:00:00+00:00"
    assert database.mutations == 1

    code, report = run(monkeypatch, database, pdf_times, "--apply")
    assert code == 0
    assert database.mutations == 1
    assert "update: 0, unchanged: 1, skip: 0" in report.splitlines()


def test_report_lists_bulk_days(monkeypatch):
    rows = [registration(id=i, achievementCertificateURL=f"u{i}/7/a.pdf") for i in range(3)]
    pdf_times = {f"u{i}/7/a.pdf": ts("2025-06-02T08:00:00+00:00") for i in range(3)}
    _, report = run(monkeypatch, FakeDatabase(rows), pdf_times, "--bulk-threshold", "2")
    assert "  2025-06-02\t3 Certificates\t0 plausible" in report.splitlines()
