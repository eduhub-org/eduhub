"""
Participants API v1 reports, built from a funder's Courses and Registrations.

The EduHub client is faked: it answers the two queries of
participant_reports from in-memory Courses and Registrations, so these tests
cover fetching and building without Hasura.
"""

import uuid

import pytest
from datetime import datetime, UTC

from api_clients.eduhub_client import HasuraQueryError
from course_id_utils import generate_course_hash_id
from participant_reports import (
    build_course_list_report,
    build_participant_data_report,
    course_instances,
    fetch_funded_courses,
    fetch_registrations,
    find_course_instance,
    hash_user_id,
    registrations_of_instance,
    scope_enrollment_id,
)

FUNDER = {
    "organization_id": 160,
    "organization_name": "State East University",
    "participant_id_salt": "funder-salt",
}
NOW = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)


class FakeEduHubClient:
    """Answers participant_reports' queries like Hasura would."""

    def __init__(self, courses, registrations, funder_id=FUNDER["organization_id"]):
        self.courses = courses
        self.registrations = registrations
        self.funder_id = funder_id
        self.queries = []

    def send_query(self, query, variables):
        self.queries.append((query, variables))
        if "GetFundedCoursesFallback" in query:
            funded = self.courses if variables["orgId"] == self.funder_id else []
            return {"data": {"Course": funded}}
        if "GetFundedCourses" in query:
            funded = self.courses if variables["orgId"] == self.funder_id else []
            return {"data": {"CourseFundingOrganization": [{"Course": c} for c in funded]}}
        if "GetCourseRegistrations" in query:
            return {
                "data": {
                    "CourseEnrollment": [
                        r for r in self.registrations if r["courseId"] == variables["courseId"]
                    ]
                }
            }
        raise AssertionError(f"unexpected query: {query}")


def course(course_id, *locations, ects="5", language="en"):
    """A Course; each location is (location id, location option)."""
    return {
        "id": course_id,
        "title": f"Course {course_id}",
        "tagline": f"Tagline {course_id}",
        "ects": ects,
        "language": language,
        "CourseLocations": [{"id": i, "locationOption": o} for i, o in locations],
    }


_next_registration_id = iter(range(1000, 100000))


def registration(course_id, location=None, *, status="CONFIRMED", is_test=False,
                 user=None, occupation=None, achievement=None, attendance=None):
    registration_id = next(_next_registration_id)
    return {
        "id": registration_id,
        "courseId": course_id,
        "status": status,
        "created_at": "2026-10-01T10:00:00+00:00",
        "achievementCertificateURL": achievement,
        "attendanceCertificateURL": attendance,
        "location": location,
        "isTest": is_test,
        "User": {"id": user or f"user-{registration_id}", "occupation": occupation},
    }


def instances_of(courses, registrations=()):
    client = FakeEduHubClient(courses, list(registrations))
    return client, course_instances(fetch_funded_courses(client, FUNDER["organization_id"]))


def report_of(key, courses, registrations):
    """The v1 report of the Course Instance a funder requests by key."""
    client, instances = instances_of(courses, registrations)
    instance = find_course_instance(key, instances)
    assert instance is not None, f"no Course Instance for {key}"
    regs = fetch_registrations(client, instance.course["id"])
    return build_participant_data_report(instance, regs, FUNDER, NOW)


def users_in(report):
    return {p["id"] for p in report["participants"]}


def uid(name):
    return hash_user_id(name, FUNDER["participant_id_salt"])


# --- Course Instances ------------------------------------------------------


def test_a_course_without_locations_is_one_instance_with_the_course_only_id():
    _, instances = instances_of([course(7)])
    assert [(i.id, i.location) for i in instances] == [(generate_course_hash_id(7), None)]


def test_a_course_with_one_location_is_one_instance():
    _, instances = instances_of([course(7, (70, "KIEL"))])
    assert [(i.id, i.location["locationOption"]) for i in instances] == [
        (generate_course_hash_id(7, 70), "KIEL")
    ]


def test_a_course_with_several_locations_is_one_instance_per_location():
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE"), (72, "HEIDE"))])
    assert [i.id for i in instances] == [
        generate_course_hash_id(7, 70),
        generate_course_hash_id(7, 71),
        generate_course_hash_id(7, 72),
    ]


def test_instance_ids_are_pinned_to_the_moochub_feed_and_v1_ids():
    # The MOOChub feed (main.py) derives uuid5(namespace, "<course id>-<location
    # id>"); funders match their imports on it, so it must never drift. A Course
    # without locations is not in the feed; its id is v1's "<course id>".
    namespace = uuid.UUID("fb7eec39-2d36-4c2f-a6b7-87568c8976b2")
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE")), course(8)])
    assert [i.id for i in instances] == [
        str(uuid.uuid5(namespace, "7-70")),
        str(uuid.uuid5(namespace, "7-71")),
        str(uuid.uuid5(namespace, "8")),
    ]


def test_a_funder_without_courses_has_no_instances():
    client = FakeEduHubClient([course(7)], [], funder_id=999)
    assert course_instances(fetch_funded_courses(client, FUNDER["organization_id"])) == []


# --- Resolving the requested id ----------------------------------------------


def test_an_instance_is_found_by_its_id():
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE"))])
    found = find_course_instance(generate_course_hash_id(7, 71), instances)
    assert found.location["id"] == 71


def test_an_internal_course_id_finds_the_courses_first_instance():
    # v1 backward compatibility: /participants/courses/7
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE"))])
    assert find_course_instance("7", instances).id == generate_course_hash_id(7, 70)


def test_an_unknown_or_unfunded_id_finds_nothing():
    _, instances = instances_of([course(7, (70, "KIEL"))])
    assert find_course_instance(generate_course_hash_id(8, 80), instances) is None
    assert find_course_instance("8", instances) is None
    assert find_course_instance("not-an-id", instances) is None


# --- Registrations per Course Instance --------------------------------------


def test_a_course_without_locations_reports_every_registration():
    regs = [registration(7, user="a"), registration(7, "KIEL", user="b")]
    report = report_of(generate_course_hash_id(7), [course(7)], regs)
    assert users_in(report) == {uid("a"), uid("b")}


def test_a_registration_goes_to_the_instance_of_its_stored_location():
    courses = [course(7, (70, "ONLINE"), (71, "KIEL"))]
    regs = [registration(7, "ONLINE", user="online"), registration(7, "KIEL", user="kiel")]
    assert users_in(report_of(generate_course_hash_id(7, 70), courses, regs)) == {uid("online")}
    assert users_in(report_of(generate_course_hash_id(7, 71), courses, regs)) == {uid("kiel")}


def test_a_registration_without_location_goes_to_the_single_location():
    courses = [course(7, (70, "KIEL"))]
    report = report_of(generate_course_hash_id(7, 70), courses, [registration(7, user="a")])
    assert users_in(report) == {uid("a")}


def _fallback_instance(*locations):
    """The location option a Registration without stored location lands in."""
    courses = [course(7, *locations)]
    regs = [registration(7, user="nowhere")]
    landed = [
        option
        for location_id, option in locations
        if uid("nowhere") in users_in(report_of(generate_course_hash_id(7, location_id), courses, regs))
    ]
    assert len(landed) == 1, f"landed in {landed}"
    return landed[0]


def test_the_fallback_prefers_online_then_kiel_then_heide_then_any_other():
    assert _fallback_instance((1, "HAMBURG"), (2, "HEIDE"), (3, "KIEL"), (4, "ONLINE")) == "ONLINE"
    assert _fallback_instance((1, "HAMBURG"), (2, "HEIDE"), (3, "KIEL")) == "KIEL"
    assert _fallback_instance((1, "HAMBURG"), (2, "HEIDE")) == "HEIDE"
    assert _fallback_instance((1, "HAMBURG"), (2, "OTHER")) == "HAMBURG"


def test_a_stored_location_the_course_does_not_offer_is_in_no_v1_report():
    # v1 behaviour, kept unchanged by this prefactor.
    courses = [course(7, (70, "ONLINE"))]
    report = report_of(generate_course_hash_id(7, 70), courses, [registration(7, "KIEL", user="a")])
    assert report["participants"] == []


def test_test_enrollments_are_excluded():
    regs = [registration(7, user="real"), registration(7, user="test", is_test=True)]
    report = report_of(generate_course_hash_id(7), [course(7)], regs)
    assert users_in(report) == {uid("real")}


def test_only_the_requested_courses_registrations_are_fetched():
    client, _ = instances_of([course(7), course(8)], [registration(7), registration(8)])
    assert {r["courseId"] for r in fetch_registrations(client, 8)} == {8}


def test_registrations_of_instance_is_pure_filtering():
    instance = course_instances([course(7, (70, "KIEL"), (71, "ONLINE"))])[0]
    regs = [registration(7, "KIEL"), registration(7, "ONLINE"), registration(7)]
    assert registrations_of_instance(instance, regs) == [regs[0]]


def test_a_failed_registrations_query_raises_a_database_failure():
    class Answering:
        def __init__(self, answer):
            self.answer = answer

        def send_query(self, query, variables):
            if isinstance(self.answer, Exception):
                raise self.answer
            return self.answer

    for answer in [
        HasuraQueryError("HTTP 500", status_code=500),
        HasuraQueryError("x", graphql_errors=[{"message": "boom"}], status_code=200),
        {"no": "data"},
    ]:
        with pytest.raises(HasuraQueryError):
            fetch_registrations(Answering(answer), 7)


# --- Participant data -------------------------------------------------------


def test_participant_data_of_a_registration_with_both_certificates():
    reg = registration(7, user="a", status="COMPLETED", occupation="UNIVERSITY_STUDENT",
                       achievement="a.pdf", attendance="b.pdf")
    [p] = report_of(generate_course_hash_id(7), [course(7)], [reg])["participants"]
    scoped = scope_enrollment_id(reg["id"], FUNDER["participant_id_salt"])
    assert p == {
        "id": uid("a"),
        "enrollmentStatus": "COMPLETED",
        "enrollmentDate": "2026-10-01T10:00:00+00:00",
        "completionStatus": {"hasAchievementCertificate": True, "hasAttendanceCertificate": True},
        "occupationStatus": "UNIVERSITY_STUDENT",
        "learningAchievements": [
            {"id": f"urn:achievement:attendance:{scoped}",
             "title": "Attendance Certificate - Course 7", "type": "attendance"},
            {"id": f"urn:achievement:completion:{scoped}",
             "title": "Achievement Certificate - Course 7", "type": "achievement"},
        ],
    }


def test_participant_data_without_certificates_or_occupation():
    [p] = report_of(generate_course_hash_id(7), [course(7)], [registration(7, user="a", status="APPLIED")])[
        "participants"
    ]
    assert p == {
        "id": uid("a"),
        "enrollmentStatus": "APPLIED",
        "enrollmentDate": "2026-10-01T10:00:00+00:00",
        "completionStatus": {"hasAchievementCertificate": False, "hasAttendanceCertificate": False},
    }


# --- Report envelopes -------------------------------------------------------


def test_participant_data_report_envelope():
    instance_id = generate_course_hash_id(7, 70)
    report = report_of(instance_id, [course(7, (70, "KIEL"), ects="2.5", language="de")], [])
    assert report["type"] == "ParticipantDataReport"
    assert report["id"] == f"urn:report:course:{instance_id}:{NOW.isoformat()}"
    assert report["generatedAt"] == NOW.isoformat()
    assert report["provider"]["id"] == "did:web:edu.opencampus.sh"
    assert report["learningOpportunity"] == {
        "id": f"urn:course:{instance_id}",
        "title": "Course 7",
        "summary": "Tagline 7",
        "type": "Course",
        "language": ["de"],
        "fundingOrganization": {"id": 160, "name": "State East University"},
        "creditPoints": [{"framework": "ECTS", "point": 2.5}],
    }
    assert report["participants"] == []


def test_participant_data_report_omits_invalid_credit_points():
    report = report_of(generate_course_hash_id(7), [course(7, ects="n/a")], [])
    assert "creditPoints" not in report["learningOpportunity"]


def test_course_list_report_lists_every_instance():
    _, instances = instances_of([course(7, (70, "KIEL"), (71, "ONLINE")), course(8, ects=None)])
    report = build_course_list_report(instances, FUNDER, NOW)
    assert report["type"] == "CourseListReport"
    assert report["id"] == f"urn:report:org:160:{NOW.isoformat()}"
    assert report["generatedAt"] == NOW.isoformat()
    assert report["fundingOrganization"] == {"id": 160, "name": "State East University"}
    a, b, c = (generate_course_hash_id(7, 70), generate_course_hash_id(7, 71), generate_course_hash_id(8))
    assert report["courses"] == [
        {"id": a, "title": "Course 7", "description": None, "startDate": None, "endDate": None,
         "participantDataEndpoint": f"/participants/courses/{a}",
         "creditPoints": [{"framework": "ECTS", "point": 5.0}]},
        {"id": b, "title": "Course 7", "description": None, "startDate": None, "endDate": None,
         "participantDataEndpoint": f"/participants/courses/{b}",
         "creditPoints": [{"framework": "ECTS", "point": 5.0}]},
        {"id": c, "title": "Course 8", "description": None, "startDate": None, "endDate": None,
         "participantDataEndpoint": f"/participants/courses/{c}"},
    ]
