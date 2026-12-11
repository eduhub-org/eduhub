"""
Funder reports of the Participants API, built from plain data.

A funder's Courses (with their locations) and their Registrations are
fetched through the EduHub client; everything else here is a pure function
of that data, with no HTTP or database access. One Course Instance stands
for each Course location, or for the Course itself when it has none (see
CONTEXT.md and ADR 0010). v1 and v2 differ only in how they report them.
"""

import hashlib
import hmac
import logging
from dataclasses import dataclass

try:
    from api_clients.eduhub_client import HasuraQueryError
    from api_clients.numeric_utils import safe_float_convert
    from course_id_utils import generate_course_hash_id, generate_parent_course_id
except ImportError:
    import os
    import sys

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from api_clients.eduhub_client import HasuraQueryError
    from api_clients.numeric_utils import safe_float_convert
    from course_id_utils import generate_course_hash_id, generate_parent_course_id

logger = logging.getLogger(__name__)

# Where the platform shows a Registration without a stored location.
FALLBACK_LOCATION_PRIORITY = ("ONLINE", "KIEL", "HEIDE")

PROVIDER = {
    "id": "did:web:edu.opencampus.sh",
    "name": "opencampus.sh",
    "type": "Nonprofit",
    "legalName": "Campus Business Box e.V.",
    "websiteUrl": "https://edu.opencampus.sh",
    "contactEmail": "edu@opencampus.sh",
    "address": {
        "streetAddress": "Wissenschaftszentrum Kiel, Fraunhoferstr. 13",
        "postalCode": "24118",
        "locality": "Kiel",
        "country": "DE",
    },
}


# --- Fetching ---------------------------------------------------------------

_COURSE_FIELDS = """
    id
    title
    tagline
    ects
    language
    CourseLocations {
        id
        locationOption
    }
"""

_FUNDED_COURSES_QUERY = """
query GetFundedCourses($orgId: Int!) {
    CourseFundingOrganization(where: {organizationId: {_eq: $orgId}}) {
        Course {%s}
    }
}
""" % _COURSE_FIELDS

# Asks the same through Course's array relationship; tried when the first
# query fails or finds nothing.
_FUNDED_COURSES_FALLBACK_QUERY = """
query GetFundedCoursesFallback($orgId: Int!) {
    Course(where: {CourseFundingOrganizations: {organizationId: {_eq: $orgId}}}) {%s}
}
""" % _COURSE_FIELDS

_REGISTRATIONS_QUERY = """
query GetCourseRegistrations($courseId: Int!) {
    CourseEnrollment(where: {courseId: {_eq: $courseId}}) {
        id
        courseId
        status
        created_at
        achievementCertificateURL
        attendanceCertificateURL
        achievementCertificateIssuedAt
        achievementCertificateWithdrawnAt
        attendanceCertificateIssuedAt
        attendanceCertificateWithdrawnAt
        location
        isTest
        User {
            id
            occupation
        }
    }
}
"""


def fetch_funded_courses(eduhub_client, organization_id):
    """The Courses the organization funds, each with its CourseLocations.

    When the primary query fails (HTTP or GraphQL error, or no data) or finds
    nothing, the fallback query decides. If the fallback fails too, or on a
    transport failure, a HasuraQueryError propagates, so the request ends in
    a 500 rather than an empty list a funder could not tell from funding
    nothing.
    """
    variables = {"orgId": organization_id}

    def _send(query):
        result = eduhub_client.send_query(query, variables)
        if "data" not in result:
            raise HasuraQueryError("Funded courses response missing data", status_code=200)
        return result["data"] or {}

    try:
        funding = _send(_FUNDED_COURSES_QUERY).get("CourseFundingOrganization") or []
    except HasuraQueryError as error:
        if error.status_code is None:
            raise
        logger.warning("Funded courses query failed: %s", error)
        funding = []
    courses = [f["Course"] for f in funding if f.get("Course")]
    if courses:
        return courses

    try:
        return _send(_FUNDED_COURSES_FALLBACK_QUERY).get("Course") or []
    except HasuraQueryError as error:
        logger.error("Funded courses fallback query failed: %s", error)
        raise


def fetch_registrations(eduhub_client, course_id):
    """All Registrations of one Course, test enrollments included.

    A failed query raises HasuraQueryError (the request ends in a 500).
    """
    try:
        result = eduhub_client.send_query(_REGISTRATIONS_QUERY, {"courseId": course_id})
    except HasuraQueryError as error:
        logger.error("Registrations query failed: %s", error)
        raise
    if "data" not in result:
        logger.error("Registrations query response missing data")
        raise HasuraQueryError("Registrations response missing data")
    return result["data"].get("CourseEnrollment") or []


# --- Course Instances -------------------------------------------------------


@dataclass(frozen=True)
class CourseInstance:
    """One bookable instance of a Course: a location, or the whole Course."""

    id: str
    course: dict
    location: dict | None

    @property
    def location_option(self):
        return self.location.get("locationOption") if self.location else None


def course_instances(courses):
    """One Course Instance per Course location, or one for a Course without."""
    instances = []
    for course in courses:
        locations = course.get("CourseLocations") or []
        if not locations:
            instances.append(CourseInstance(generate_course_hash_id(course["id"]), course, None))
        for location in locations:
            instance_id = generate_course_hash_id(course["id"], location["id"])
            instances.append(CourseInstance(instance_id, course, location))
    return instances


def find_course_instance(key, instances):
    """The instance a funder requests: by its id, or (v1) by internal Course id.

    An internal Course id finds that Course's first instance.
    """
    for instance in instances:
        if instance.id == key:
            return instance
    try:
        course_id = int(key)
    except (TypeError, ValueError):
        return None
    return next((i for i in instances if i.course["id"] == course_id), None)


def fallback_location_option(locations):
    """Where a Registration without a stored location belongs: ONLINE, KIEL,
    HEIDE, then the Course's first other location."""
    options = [loc.get("locationOption") for loc in locations if loc.get("locationOption")]
    for option in FALLBACK_LOCATION_PRIORITY:
        if option in options:
            return option
    return options[0] if options else None


def registrations_of_instance(instance, registrations):
    """The Registrations a v1 report lists for this instance.

    Test enrollments are left out. A Registration belongs to the instance of
    its stored location, or with none stored, to the fallback location. In v1
    a stored location the Course does not offer appears in no report, and a
    Course without locations reports every Registration.
    """
    real = [r for r in registrations if not r.get("isTest")]
    option = instance.location_option
    if not option:
        return real
    fallback = fallback_location_option(instance.course.get("CourseLocations") or [])
    return [
        r for r in real
        if r.get("location") == option or (r.get("location") is None and option == fallback)
    ]


# --- Participant ids --------------------------------------------------------


def hash_user_id(user_id, salt=None):
    """
    The participant id a funder sees: stable for that funder, but not linkable
    across funders or recomputable from a user id without the funder's secret
    salt (Organization.participantIdSalt).

    Without a salt it is the legacy unsalted id, kept for funders that used the
    API before salting so their stored reports still match.
    """
    if salt is not None:
        digest = hmac.new(salt.encode(), str(user_id).encode(), hashlib.sha256).hexdigest()
    else:
        digest = hashlib.sha256(str(user_id).encode()).hexdigest()
    return f"urn:hash:{digest[:16]}"


def scope_enrollment_id(enrollment_id, salt=None):
    """
    The enrollment reference in a funder's achievement ids. With a salt it is an
    HMAC like the participant id, so two funders of the same course cannot match
    their reports through it; without one it stays the raw enrollment id that
    legacy funders already hold.
    """
    if salt is None:
        return str(enrollment_id)
    return hmac.new(salt.encode(), f"enrollment:{enrollment_id}".encode(), hashlib.sha256).hexdigest()[:16]


# --- v1 reports -------------------------------------------------------------


def _credit_points(ects):
    value = safe_float_convert(ects)
    return None if value is None else [{"framework": "ECTS", "point": value}]


def participant_entry(registration, course_title, salt):
    """One participant of a v1 report."""
    has_achievement_cert = bool(registration.get("achievementCertificateURL"))
    has_attendance_cert = bool(registration.get("attendanceCertificateURL"))
    user = registration["User"]
    participant = {
        "id": hash_user_id(user["id"], salt),
        "enrollmentStatus": registration["status"],
        "enrollmentDate": registration["created_at"],
        "completionStatus": {
            "hasAchievementCertificate": has_achievement_cert,
            "hasAttendanceCertificate": has_attendance_cert,
        },
    }
    if user.get("occupation"):
        participant["occupationStatus"] = user["occupation"]

    scoped_id = scope_enrollment_id(registration["id"], salt)
    achievements = []
    if has_attendance_cert:
        achievements.append({
            "id": f"urn:achievement:attendance:{scoped_id}",
            "title": f"Attendance Certificate - {course_title}",
            "type": "attendance",
        })
    if has_achievement_cert:
        achievements.append({
            "id": f"urn:achievement:completion:{scoped_id}",
            "title": f"Achievement Certificate - {course_title}",
            "type": "achievement",
        })
    if achievements:
        participant["learningAchievements"] = achievements
    return participant


def _funding_organization(funder):
    return {"id": funder["organization_id"], "name": funder["organization_name"]}


def build_course_list_report(instances, funder, generated_at):
    """v1 `GET /participants`: the funder's Course Instances."""
    courses = []
    for instance in instances:
        summary = {
            "id": instance.id,
            "title": instance.course["title"],
            "description": instance.course.get("description"),
            "startDate": instance.course.get("startDate"),
            "endDate": instance.course.get("endDate"),
            "participantDataEndpoint": f"/participants/courses/{instance.id}",
        }
        credit_points = _credit_points(instance.course.get("ects"))
        if credit_points:
            summary["creditPoints"] = credit_points
        courses.append(summary)

    timestamp = generated_at.isoformat()
    return {
        "type": "CourseListReport",
        "id": f"urn:report:org:{funder['organization_id']}:{timestamp}",
        "provider": PROVIDER,
        "fundingOrganization": _funding_organization(funder),
        "courses": courses,
        "generatedAt": timestamp,
    }


def build_participant_data_report(instance, registrations, funder, generated_at):
    """v1 `GET /participants/courses/:id`: the Registrations of one instance.

    `registrations` are all of the Course's; the instance's are picked here.
    """
    course = instance.course
    salt = funder.get("participant_id_salt")
    participants = [
        participant_entry(r, course["title"], salt)
        for r in registrations_of_instance(instance, registrations)
    ]
    learning_opportunity = {
        "id": f"urn:course:{instance.id}",
        "title": course["title"],
        "summary": course.get("tagline"),
        "type": "Course",
        "language": [course.get("language", "en")],
        "fundingOrganization": _funding_organization(funder),
    }
    credit_points = _credit_points(course.get("ects"))
    if credit_points:
        learning_opportunity["creditPoints"] = credit_points

    timestamp = generated_at.isoformat()
    return {
        "type": "ParticipantDataReport",
        "id": f"urn:report:course:{instance.id}:{timestamp}",
        "provider": PROVIDER,
        "learningOpportunity": learning_opportunity,
        "participants": participants,
        "generatedAt": timestamp,
    }


# --- v2 reports (ADR 0010) --------------------------------------------------

V2_ENROLLMENT_STATUS = {
    "APPLIED": "PENDING",
    "INVITED": "PENDING",
    "WAITLIST": "WAITLISTED",
    "REGISTERED": "CONFIRMED",
    "CONFIRMED": "CONFIRMED",
    "COMPLETED": "CONFIRMED",
    "ABORTED": "CONFIRMED",
    "CANCELLED": "CANCELLED",
    "REJECTED": "CANCELLED",
    "EXPIRED": "CANCELLED",
}


def find_course_instance_v2(key, instances):
    """The instance a funder requests, by its id only."""
    return next((i for i in instances if i.id == key), None)


def registration_location_option(registration, locations):
    """The location option of the Course Instance a Registration belongs to:
    its stored location if the Course offers it, else the fallback."""
    offered = {loc.get("locationOption") for loc in locations}
    stored = registration.get("location")
    return stored if stored in offered else fallback_location_option(locations)


def registrations_of_instance_v2(instance, registrations):
    """The Registrations of one Course Instance, test enrollments left out.

    Unlike v1, every Registration lands in exactly one of its Course's
    instances, also with a stored location the Course does not offer.
    """
    real = [r for r in registrations if not r.get("isTest")]
    if instance.location is None:
        return real
    locations = instance.course.get("CourseLocations") or []
    return [r for r in real if registration_location_option(r, locations) == instance.location_option]


CERTIFICATE_TYPES = (("ATTENDANCE", "attendance"), ("ACHIEVEMENT", "achievement"))


def certificates_v2(registration):
    """The Registration's issued Certificates, from the timestamps a trigger
    keeps (ADR 0011), not from the links: a withdrawn Certificate stays with
    its withdrawal date, and one of a deleted account stays listed."""
    certificates = []
    for certificate_type, prefix in CERTIFICATE_TYPES:
        issued_at = registration.get(f"{prefix}CertificateIssuedAt")
        if not issued_at:
            continue
        certificate = {"type": certificate_type, "issuedAt": issued_at}
        withdrawn_at = registration.get(f"{prefix}CertificateWithdrawnAt")
        if withdrawn_at:
            certificate["withdrawnAt"] = withdrawn_at
        certificates.append(certificate)
    return certificates


def participant_entry_v2(registration, salt):
    """One participant of a v2 report."""
    user = registration["User"]
    participant = {
        "id": hash_user_id(user["id"], salt),
        "enrollmentStatus": V2_ENROLLMENT_STATUS[registration["status"]],
    }
    if user.get("occupation"):
        participant["occupationStatus"] = user["occupation"]
    if registration.get("created_at"):
        participant["enrollmentDate"] = registration["created_at"]
    participant["certificates"] = certificates_v2(registration)
    return participant


def as_urn(uuid):
    """A UUID as the identifier v2 reports carry, the same form as the ids in
    the MOOChub v4 feed (`urn:uuid:...`), so a funder can match them exactly.
    Endpoint paths keep the bare UUID."""
    return f"urn:uuid:{uuid}"


def _v2_envelope(report_type, generated_at):
    return {
        "apiVersion": 2,
        "type": report_type,
        "provider": {"id": PROVIDER["id"]},
        "generatedAt": generated_at.isoformat(),
    }


def build_course_instance_list_report_v2(instances, generated_at):
    """v2 `GET /v2/participants`: the funder's Course Instances."""
    report = _v2_envelope("CourseInstanceListReport", generated_at)
    report["courseInstances"] = [
        {
            "courseId": as_urn(generate_parent_course_id(instance.course["id"])),
            "courseInstanceId": as_urn(instance.id),
            "participantDataEndpoint": f"/v2/participants/course-instances/{instance.id}",
        }
        for instance in instances
    ]
    return report


def build_participant_data_report_v2(instance, registrations, funder, generated_at):
    """v2 `GET /v2/participants/course-instances/:id`: every Registration of
    one instance, unpaginated. `registrations` are all of the Course's."""
    salt = funder.get("participant_id_salt")
    report = _v2_envelope("ParticipantDataReport", generated_at)
    report["courseInstanceId"] = as_urn(instance.id)
    report["participants"] = [
        participant_entry_v2(r, salt) for r in registrations_of_instance_v2(instance, registrations)
    ]
    return report
