"""
Participants API v2 reports (ADR 0010), built from a funder's Courses and
Registrations through the same fake EduHub client as the v1 tests. Every
report is validated against the v2 JSON schema.
"""

import json
import uuid
from pathlib import Path

import pytest
from jsonschema import Draft201909Validator

from course_id_utils import generate_course_hash_id, generate_parent_course_id
from participant_reports import (
    as_urn,
    build_course_instance_list_report_v2,
    build_participant_data_report_v2,
    course_instances,
    fetch_funded_courses,
    fetch_registrations,
    find_course_instance_v2,
)
from test_participant_reports import (
    FUNDER,
    NOW,
    FakeEduHubClient,
    course,
    instances_of,
    registration,
    uid,
)

SCHEMA = json.loads(
    (Path(__file__).parent.parent / "schemas" / "participant-data-v2.0.0.json").read_text()
)
VALIDATOR = Draft201909Validator(SCHEMA, format_checker=Draft201909Validator.FORMAT_CHECKER)


def valid(report):
    errors = sorted(VALIDATOR.iter_errors(report), key=lambda e: list(e.path))
    assert not errors, "\n".join(f"{list(e.path)}: {e.message}" for e in errors)
    return report


def list_report(courses):
    _, instances = instances_of(courses)
    return valid(build_course_instance_list_report_v2(instances, NOW))


def report_of(key, courses, registrations):
    """The v2 report of the Course Instance a funder requests by key."""
    client, instances = instances_of(courses, registrations)
    instance = find_course_instance_v2(key, instances)
    assert instance is not None, f"no Course Instance for {key}"
    regs = fetch_registrations(client, instance.course["id"])
    return valid(build_participant_data_report_v2(instance, regs, FUNDER, NOW))


def users_in(report):
    return {p["id"] for p in report["participants"]}


def users_per_instance(courses, registrations):
    """Which participants each of the Courses' instances reports."""
    _, instances = instances_of(courses, registrations)
    return {i.id: users_in(report_of(i.id, courses, registrations)) for i in instances}


# --- Course Instance list ---------------------------------------------------


def test_the_list_names_every_instance_with_its_parent_course_and_endpoint():
    report = list_report([course(7, (70, "KIEL"), (71, "ONLINE")), course(8)])
    a, b, c = generate_course_hash_id(7, 70), generate_course_hash_id(7, 71), generate_course_hash_id(8)
    assert report == {
        "apiVersion": 2,
        "type": "CourseInstanceListReport",
        "provider": {"id": "did:web:edu.opencampus.sh"},
        "generatedAt": NOW.isoformat(),
        "courseInstances": [
            {"courseId": as_urn(generate_parent_course_id(7)), "courseInstanceId": as_urn(a),
             "participantDataEndpoint": f"/v2/participants/course-instances/{a}"},
            {"courseId": as_urn(generate_parent_course_id(7)), "courseInstanceId": as_urn(b),
             "participantDataEndpoint": f"/v2/participants/course-instances/{b}"},
            {"courseId": as_urn(generate_parent_course_id(8)), "courseInstanceId": as_urn(c),
             "participantDataEndpoint": f"/v2/participants/course-instances/{c}"},
        ],
    }


def test_a_funder_without_courses_gets_an_empty_list():
    client = FakeEduHubClient([course(7)], [], funder_id=999)
    instances = course_instances(fetch_funded_courses(client, FUNDER["organization_id"]))
    report = valid(build_course_instance_list_report_v2(instances, NOW))
    assert report["courseInstances"] == []


def test_instance_ids_are_the_v1_and_moochub_ids():
    report = list_report([course(7, (70, "KIEL")), course(8)])
    assert [i["courseInstanceId"] for i in report["courseInstances"]] == [
        f"urn:uuid:{generate_course_hash_id(7, 70)}",
        f"urn:uuid:{generate_course_hash_id(8)}",
    ]


def test_the_parent_course_id_is_a_stable_uuid_v5_never_equal_to_an_instance_id():
    parent = generate_parent_course_id(8)
    assert uuid.UUID(parent).version == 5
    assert parent == generate_parent_course_id("8")
    assert parent != generate_parent_course_id(9)
    # A Course without locations has the course-only instance id.
    assert parent != generate_course_hash_id(8)
    assert parent not in {generate_course_hash_id(c, l) for c in range(1, 30) for l in range(1, 30)}


# --- Finding the requested instance -----------------------------------------


def test_an_instance_is_found_only_by_its_id():
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE"))])
    assert find_course_instance_v2(generate_course_hash_id(7, 71), instances).location["id"] == 71
    # v1's internal course id fallback does not exist in v2.
    assert find_course_instance_v2("7", instances) is None
    assert find_course_instance_v2(generate_parent_course_id(7), instances) is None
    assert find_course_instance_v2(generate_course_hash_id(8, 80), instances) is None


# --- Each Registration in exactly one Course Instance ------------------------


def test_a_registration_goes_to_the_instance_of_its_stored_location():
    courses = [course(7, (70, "ONLINE"), (71, "KIEL"))]
    regs = [registration(7, "ONLINE", user="online"), registration(7, "KIEL", user="kiel")]
    assert users_per_instance(courses, regs) == {
        generate_course_hash_id(7, 70): {uid("online")},
        generate_course_hash_id(7, 71): {uid("kiel")},
    }


@pytest.mark.parametrize("locations, expected", [
    (((1, "HAMBURG"), (2, "HEIDE"), (3, "KIEL"), (4, "ONLINE")), 4),
    (((1, "HAMBURG"), (2, "HEIDE"), (3, "KIEL")), 3),
    (((1, "HAMBURG"), (2, "HEIDE")), 2),
    (((1, "HAMBURG"), (2, "OTHER")), 1),
])
def test_a_registration_without_location_goes_to_the_platform_fallback(locations, expected):
    courses = [course(7, *locations)]
    landed = users_per_instance(courses, [registration(7, user="a")])
    assert [i for i, users in landed.items() if users] == [generate_course_hash_id(7, expected)]


def test_a_stored_location_the_course_does_not_offer_goes_to_the_fallback():
    # Unlike v1, no Registration is left out of every report.
    courses = [course(7, (70, "KIEL"), (71, "ONLINE"))]
    landed = users_per_instance(courses, [registration(7, "HEIDE", user="a")])
    assert landed[generate_course_hash_id(7, 71)] == {uid("a")}
    assert landed[generate_course_hash_id(7, 70)] == set()


def test_a_course_without_locations_reports_every_registration():
    regs = [registration(7, user="a"), registration(7, "KIEL", user="b")]
    assert users_in(report_of(generate_course_hash_id(7), [course(7)], regs)) == {uid("a"), uid("b")}


def test_test_enrollments_are_excluded():
    regs = [registration(7, user="real"), registration(7, user="test", is_test=True)]
    assert users_in(report_of(generate_course_hash_id(7), [course(7)], regs)) == {uid("real")}


def test_registrations_of_deleted_accounts_are_included():
    reg = registration(7, user="gone", occupation="EMPLOYED")
    reg["User"]["status"] = "DELETED"
    [p] = report_of(generate_course_hash_id(7), [course(7)], [reg])["participants"]
    assert p["id"] == uid("gone")
    assert p["occupationStatus"] == "EMPLOYED"


# --- Participants -----------------------------------------------------------


@pytest.mark.parametrize("status, expected", [
    ("APPLIED", "PENDING"),
    ("INVITED", "PENDING"),
    ("WAITLIST", "WAITLISTED"),
    ("REGISTERED", "CONFIRMED"),
    ("CONFIRMED", "CONFIRMED"),
    ("COMPLETED", "CONFIRMED"),
    ("ABORTED", "CONFIRMED"),
    ("CANCELLED", "CANCELLED"),
    ("REJECTED", "CANCELLED"),
    ("EXPIRED", "CANCELLED"),
])
def test_statuses_are_mapped_to_the_four_v2_values(status, expected):
    [p] = report_of(generate_course_hash_id(7), [course(7)], [registration(7, status=status)])[
        "participants"
    ]
    assert p["enrollmentStatus"] == expected


def test_a_participant_with_occupation():
    reg = registration(7, user="a", status="COMPLETED", occupation="UNIVERSITY_STUDENT",
                       achievement="a.pdf", attendance="b.pdf")
    [p] = report_of(generate_course_hash_id(7), [course(7)], [reg])["participants"]
    assert p == {
        "id": uid("a"),
        "enrollmentStatus": "CONFIRMED",
        "occupationStatus": "UNIVERSITY_STUDENT",
        "enrollmentDate": "2026-10-01T10:00:00+00:00",
        "certificates": [],
    }


def test_a_participant_without_occupation_or_date():
    reg = registration(7, user="a", status="APPLIED")
    reg["created_at"] = None
    [p] = report_of(generate_course_hash_id(7), [course(7)], [reg])["participants"]
    assert p == {"id": uid("a"), "enrollmentStatus": "PENDING", "certificates": []}


def test_a_participant_id_is_the_same_as_in_v1():
    from participant_reports import build_participant_data_report, find_course_instance

    regs = [registration(7, user="a")]
    client, instances = instances_of([course(7)], regs)
    instance = find_course_instance(generate_course_hash_id(7), instances)
    v1 = build_participant_data_report(instance, fetch_registrations(client, 7), FUNDER, NOW)
    v2 = report_of(generate_course_hash_id(7), [course(7)], regs)
    assert users_in(v1) == users_in(v2) == {uid("a")}


# --- Certificates -----------------------------------------------------------

ISSUED = "2026-11-20T09:00:00+00:00"
WITHDRAWN = "2026-11-25T14:30:00+00:00"
REISSUED = "2026-11-28T08:15:00+00:00"


def with_certificates(reg, *, achievement=(None, None), attendance=(None, None)):
    """A Registration with the certificate timestamps the trigger maintains:
    each certificate as (issuedAt, withdrawnAt)."""
    reg["achievementCertificateIssuedAt"], reg["achievementCertificateWithdrawnAt"] = achievement
    reg["attendanceCertificateIssuedAt"], reg["attendanceCertificateWithdrawnAt"] = attendance
    return reg


def certificates_of(reg):
    [p] = report_of(generate_course_hash_id(7), [course(7)], [reg])["participants"]
    return p["certificates"]


def test_a_registration_without_certificates_has_an_empty_list():
    assert certificates_of(with_certificates(registration(7))) == []


def test_issued_certificates_are_listed_with_type_and_issue_date():
    reg = with_certificates(
        registration(7, achievement="a.pdf", attendance="b.pdf"),
        achievement=(ISSUED, None),
        attendance=("2026-11-19T09:00:00+00:00", None),
    )
    assert certificates_of(reg) == [
        {"type": "ATTENDANCE", "issuedAt": "2026-11-19T09:00:00+00:00"},
        {"type": "ACHIEVEMENT", "issuedAt": ISSUED},
    ]


def test_only_issued_certificates_are_listed():
    reg = with_certificates(registration(7, attendance="b.pdf"), attendance=(ISSUED, None))
    assert certificates_of(reg) == [{"type": "ATTENDANCE", "issuedAt": ISSUED}]


def test_a_withdrawn_certificate_stays_listed_with_its_withdrawal_date():
    reg = with_certificates(registration(7), achievement=(ISSUED, WITHDRAWN))
    assert certificates_of(reg) == [
        {"type": "ACHIEVEMENT", "issuedAt": ISSUED, "withdrawnAt": WITHDRAWN}
    ]


def test_a_certificate_issued_again_shows_the_new_date_and_no_withdrawal():
    # On re-issue the trigger sets the new IssuedAt and clears WithdrawnAt.
    reg = with_certificates(registration(7, attendance="b2.pdf"), attendance=(REISSUED, None))
    assert certificates_of(reg) == [{"type": "ATTENDANCE", "issuedAt": REISSUED}]


def test_certificates_of_deleted_accounts_are_still_listed():
    # Account deletion clears the links but neither timestamp.
    reg = with_certificates(registration(7, user="gone"), achievement=(ISSUED, None),
                            attendance=(ISSUED, WITHDRAWN))
    reg["User"]["status"] = "DELETED"
    assert certificates_of(reg) == [
        {"type": "ATTENDANCE", "issuedAt": ISSUED, "withdrawnAt": WITHDRAWN},
        {"type": "ACHIEVEMENT", "issuedAt": ISSUED},
    ]


def test_the_registrations_query_asks_for_the_certificate_timestamps():
    client, _ = instances_of([course(7)])
    fetch_registrations(client, 7)
    [query] = [q for q, _ in client.queries if "GetCourseRegistrations" in q]
    for field in ("achievementCertificateIssuedAt", "achievementCertificateWithdrawnAt",
                  "attendanceCertificateIssuedAt", "attendanceCertificateWithdrawnAt"):
        assert field in query


def test_the_registrations_query_leaves_out_unpaid_applications():
    # Someone who left the checkout of an application with payment has not applied.
    client, _ = instances_of([course(7)])
    fetch_registrations(client, 7)
    [query] = [q for q, _ in client.queries if "GetCourseRegistrations" in q]
    assert "isUnpaidApplication: {_eq: false}" in query


def test_the_schema_requires_the_certificate_list_and_rejects_unknown_types():
    reg = with_certificates(registration(7), attendance=(ISSUED, None))
    report = report_of(generate_course_hash_id(7), [course(7)], [reg])
    p = report["participants"][0]
    p["certificates"][0]["type"] = "DEGREE"
    assert list(VALIDATOR.iter_errors(report))
    p["certificates"][0] = {"type": "ATTENDANCE"}
    assert list(VALIDATOR.iter_errors(report))
    del p["certificates"]
    assert list(VALIDATOR.iter_errors(report))


# --- Report envelope --------------------------------------------------------


def test_participant_data_report_envelope():
    instance_id = generate_course_hash_id(7, 70)
    report = report_of(instance_id, [course(7, (70, "KIEL"))], [])
    assert report == {
        "apiVersion": 2,
        "type": "ParticipantDataReport",
        "provider": {"id": "did:web:edu.opencampus.sh"},
        "generatedAt": NOW.isoformat(),
        "courseInstanceId": f"urn:uuid:{instance_id}",
        "participants": [],
    }


def test_a_report_is_complete_and_unpaginated():
    regs = [registration(7, user=f"u{n}") for n in range(250)]
    assert len(report_of(generate_course_hash_id(7), [course(7)], regs)["participants"]) == 250


def test_the_schema_rejects_what_v2_does_not_allow():
    report = report_of(generate_course_hash_id(7), [course(7)], [registration(7)])
    report["participants"][0]["enrollmentStatus"] = "COMPLETED"
    assert list(VALIDATOR.iter_errors(report))
    assert not list(VALIDATOR.iter_errors({**report, "participants": [], "extra": True}))
