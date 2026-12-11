"""How a failed Hasura query reaches the caller.

Database and Hasura failures answer the Participants API (v1 and v2) with a
generic 500, never a 401 and never with Hasura's messages in the body: a
funder must not mistake our failure for a wrong API key. Authentication
failures keep their 401 and messages.
"""

import time

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from flask import Flask

import main
import participant_data_handler as handler
import participant_reports
from api_clients.eduhub_client import HasuraQueryError
from course_id_utils import generate_course_hash_id
from security_handler import security_handler

API_KEY = "edh_live_org160_sk_056afe290cadf18e2b2d7482c5f4e5a5"
USER_AGENT = "EduHub-Test-Client/1.0"

HASURA_TEXT = 'field "secretColumn" not found in type: "Organization"'
HTTP_ERROR = HasuraQueryError("Something went wrong. HTTP Code: 500", status_code=500)
GRAPHQL_ERROR = HasuraQueryError(
    f"GraphQL errors: [{{'message': '{HASURA_TEXT}'}}]",
    graphql_errors=[{"message": HASURA_TEXT}],
    status_code=200,
)
TRANSPORT_ERROR = HasuraQueryError("GraphQL request failed: timed out")
DATABASE_FAILURES = [HTTP_ERROR, GRAPHQL_ERROR, TRANSPORT_ERROR, {"no": "data"}]

INTERNAL_ERROR = ({"error": "Internal server error"}, 500)

ORGANIZATION = {"id": 160, "name": "Funder", "type": "university", "participantIdSalt": "salt"}
COURSE = {"id": 7, "title": "Course", "CourseLocations": []}
FUNDED = {"data": {"CourseFundingOrganization": [{"Course": COURSE}]}}
NOTHING_FUNDED = {"data": {"CourseFundingOrganization": []}}
NO_COURSES = {"data": {"Course": []}}
REGISTRATIONS = {"data": {"CourseEnrollment": []}}

V1_LIST = "/participants"
V1_REPORT = "/participants/courses/7"
V2_LIST = "/v2/participants"
V2_REPORT = f"/v2/participants/course-instances/{generate_course_hash_id(7)}"
ROUTES = {
    "v1": (handler.handle_participants_request, V1_LIST, V1_REPORT),
    "v2": (handler.handle_participants_v2_request, V2_LIST, V2_REPORT),
}


class FakeClient:
    """Raises the canned errors in order, then answers with `default`."""

    def __init__(self, *errors, default=None):
        self.errors = list(errors)
        self.default = default
        self.queries = []

    def send_query(self, query, variables):
        self.queries.append(query)
        if self.errors:
            raise self.errors.pop(0)
        return self.default


class FakeEduHub:
    """Answers each query by its operation name; an exception is raised."""

    def __init__(self, **answers):
        self.answers = {
            "GetOrganizationWithApiKey": {"data": {"Organization": [ORGANIZATION]}},
            "GetOrganizationForJwt": {"data": {"Organization": [ORGANIZATION]}},
            "GetFundedCourses": FUNDED,
            "GetFundedCoursesFallback": NO_COURSES,
            "GetCourseRegistrations": REGISTRATIONS,
            **answers,
        }

    def send_query(self, query, variables):
        name = query.split("query ", 1)[1].split("(", 1)[0].strip()
        answer = self.answers[name]
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture
def audit(monkeypatch):
    """The audit events, without rate limiting getting in the way."""
    events = []
    monkeypatch.setattr(security_handler, "check_rate_limit", lambda *a: (True, {}))
    monkeypatch.setattr(
        security_handler,
        "log_audit_event",
        lambda event, org, ip, data, success, details=None: events.append((event, details)),
    )
    return events


@pytest.fixture
def eduhub(monkeypatch, audit):
    """Install a FakeEduHub with the given answers."""

    def install(**answers):
        monkeypatch.setattr(handler, "EduHubClient", lambda: FakeEduHub(**answers))

    install()
    return install


@pytest.fixture
def jwt_token(monkeypatch):
    """A valid JWT for organization 160."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    monkeypatch.setenv("JWT_ISSUER", "https://issuer.test")
    monkeypatch.setenv("JWT_AUDIENCE", "eduhub-api")
    monkeypatch.setenv("JWT_PUBLIC_KEY", public_pem)
    monkeypatch.delenv("JWT_JWKS_URI", raising=False)
    monkeypatch.delenv("JWKS_URI", raising=False)
    now = int(time.time())
    return jwt.encode(
        {
            "iss": "https://issuer.test",
            "aud": "eduhub-api",
            "iat": now,
            "exp": now + 300,
            "organization_id": 160,
        },
        key,
        algorithm="RS256",
    )


def call(version, path, headers=None):
    serve = ROUTES[version][0]
    headers = {"X-API-Key": API_KEY, "User-Agent": USER_AGENT} if headers is None else headers
    with Flask(__name__).test_request_context(path, headers=headers):
        from flask import request

        status_and_body = serve(request)
    return status_and_body[0], status_and_body[1]


both_versions = pytest.mark.parametrize("version", ["v1", "v2"])
every_route = pytest.mark.parametrize(
    "version, path",
    [(v, path) for v, (_, *paths) in ROUTES.items() for path in paths],
)


# --- Database failures answer 500 ------------------------------------------


@every_route
@pytest.mark.parametrize("failure", DATABASE_FAILURES)
def test_a_failed_api_key_lookup_is_a_500(eduhub, version, path, failure):
    eduhub(GetOrganizationWithApiKey=failure)

    assert call(version, path) == INTERNAL_ERROR


@every_route
@pytest.mark.parametrize("failure", DATABASE_FAILURES)
def test_a_failed_jwt_organization_lookup_is_a_500(eduhub, jwt_token, version, path, failure):
    eduhub(GetOrganizationForJwt=failure)

    headers = {"Authorization": f"Bearer {jwt_token}", "User-Agent": USER_AGENT}
    assert call(version, path, headers) == INTERNAL_ERROR


@every_route
@pytest.mark.parametrize("failure", DATABASE_FAILURES)
def test_failed_funded_courses_queries_are_a_500(eduhub, version, path, failure):
    eduhub(GetFundedCourses=failure, GetFundedCoursesFallback=GRAPHQL_ERROR)

    assert call(version, path) == INTERNAL_ERROR


@both_versions
@pytest.mark.parametrize("failure", DATABASE_FAILURES)
def test_a_failed_registrations_query_is_a_500(eduhub, version, failure):
    eduhub(GetCourseRegistrations=failure)

    assert call(version, ROUTES[version][2]) == INTERNAL_ERROR


@every_route
def test_hasura_messages_are_logged_and_audited_but_never_answered(
    eduhub, audit, caplog, version, path
):
    eduhub(GetOrganizationWithApiKey=GRAPHQL_ERROR)

    body, status = call(version, path)

    assert status == 500
    assert HASURA_TEXT not in str(body)
    assert HASURA_TEXT in caplog.text
    assert any(HASURA_TEXT in (details or "") for _, details in audit)


@both_versions
def test_hasura_messages_of_the_registrations_query_are_logged_not_answered(
    eduhub, caplog, version
):
    eduhub(GetCourseRegistrations=GRAPHQL_ERROR)

    body, status = call(version, ROUTES[version][2])

    assert status == 500
    assert HASURA_TEXT not in str(body)
    assert HASURA_TEXT in caplog.text


@every_route
def test_a_failed_fallback_after_an_empty_primary_query_is_a_500(eduhub, version, path):
    eduhub(GetFundedCourses=NOTHING_FUNDED, GetFundedCoursesFallback=HTTP_ERROR)

    assert call(version, path) == INTERNAL_ERROR


# --- A funder that funds nothing gets 200 -----------------------------------


@both_versions
def test_a_funder_that_funds_nothing_gets_an_empty_list(eduhub, version):
    eduhub(GetFundedCourses=NOTHING_FUNDED)

    body, status = call(version, ROUTES[version][1])

    assert status == 200
    assert body.get("courses", body.get("courseInstances")) == []


@both_versions
def test_a_failed_primary_query_with_an_empty_fallback_is_an_empty_list(eduhub, version):
    eduhub(GetFundedCourses=HTTP_ERROR)

    body, status = call(version, ROUTES[version][1])

    assert status == 200
    assert body.get("courses", body.get("courseInstances")) == []


# --- Authentication failures stay 401 ---------------------------------------


@both_versions
@pytest.mark.parametrize(
    "headers, message",
    [
        (
            {"User-Agent": USER_AGENT},
            "Security validation failed: Missing required header: X-API-Key or Authorization",
        ),
        ({"X-API-Key": "edh_test_org160_sk_x", "User-Agent": USER_AGENT}, "Invalid API key format"),
        ({"X-API-Key": "edh_live_orgABC_sk_x", "User-Agent": USER_AGENT}, "Invalid API key format"),
        ({"Authorization": "Bearer not-a-jwt", "User-Agent": USER_AGENT}, "Invalid JWT token"),
    ],
)
def test_missing_or_malformed_credentials_are_a_401(eduhub, jwt_token, version, headers, message):
    assert call(version, ROUTES[version][1], headers) == ({"error": message}, 401)


@both_versions
def test_an_unknown_api_key_is_a_401(eduhub, version):
    eduhub(GetOrganizationWithApiKey={"data": {"Organization": []}})

    # Its own message is remapped to the format error, as before.
    assert call(version, ROUTES[version][1]) == ({"error": "Invalid API key format"}, 401)


@both_versions
def test_a_jwt_of_an_unknown_organization_is_a_401(eduhub, jwt_token, version):
    eduhub(GetOrganizationForJwt={"data": {"Organization": []}})

    headers = {"Authorization": f"Bearer {jwt_token}", "User-Agent": USER_AGENT}
    assert call(version, ROUTES[version][1], headers) == ({"error": "Invalid JWT token"}, 401)


# --- Units ------------------------------------------------------------------


def test_moochub_maps_a_failed_query_to_500(monkeypatch):
    monkeypatch.setattr(main, "EduHubClient", lambda: FakeClient(HTTP_ERROR))

    assert main.handle_moochub_data() == (
        {"error": "Failed to fetch data from EduHub"},
        500,
    )


@pytest.mark.parametrize("failure", [HTTP_ERROR, GRAPHQL_ERROR, TRANSPORT_ERROR])
def test_a_failed_api_key_lookup_raises_a_database_failure(monkeypatch, failure):
    monkeypatch.setattr(handler, "EduHubClient", lambda: FakeClient(failure))

    with pytest.raises(HasuraQueryError):
        handler.authenticate_api_key(API_KEY)


def test_funded_courses_fall_back_after_a_failed_primary_query():
    course = {"id": 7, "title": "Course", "CourseLocations": []}
    client = FakeClient(HTTP_ERROR, default={"data": {"Course": [course]}})

    courses = participant_reports.fetch_funded_courses(client, 160)

    assert len(client.queries) == 2
    assert [entry["id"] for entry in courses] == [7]


def test_funded_courses_raise_when_both_queries_fail():
    with pytest.raises(HasuraQueryError):
        participant_reports.fetch_funded_courses(FakeClient(HTTP_ERROR, GRAPHQL_ERROR), 160)


def test_funded_courses_propagate_a_transport_failure():
    with pytest.raises(HasuraQueryError):
        participant_reports.fetch_funded_courses(FakeClient(TRANSPORT_ERROR), 160)


def test_funded_courses_fall_back_after_a_primary_response_without_data():
    course = {"id": 7, "title": "Course", "CourseLocations": []}
    client = FakeClient(default={"data": {"Course": [course]}})
    answers = iter([{"no": "data"}, {"data": {"Course": [course]}}])
    client.send_query = lambda query, variables: next(answers)

    assert [c["id"] for c in participant_reports.fetch_funded_courses(client, 160)] == [7]


@pytest.mark.parametrize("response", [{"no": "data"}, {"data": None}])
def test_a_response_without_data_is_a_database_failure(response):
    with pytest.raises(HasuraQueryError) as excinfo:
        participant_reports.query_data(FakeClient(default=response), "query Q { x }", {})

    # Not a transport failure: a failed primary funded-courses query falls back.
    assert excinfo.value.status_code == 200


def test_query_data_answers_the_data():
    client = FakeClient(default={"data": {"Course": []}})

    assert participant_reports.query_data(client, "query Q { x }", {}) == {"Course": []}


@pytest.mark.parametrize(
    "failing_query, version, path",
    [
        ("GetOrganizationWithApiKey", "v1", V1_LIST),
        ("GetOrganizationWithApiKey", "v2", V2_LIST),
        ("GetCourseRegistrations", "v1", V1_REPORT),
        ("GetCourseRegistrations", "v2", V2_REPORT),
    ],
)
def test_a_database_failure_is_logged_once(eduhub, caplog, failing_query, version, path):
    eduhub(**{failing_query: GRAPHQL_ERROR})

    call(version, path)

    errors = [r for r in caplog.records if r.levelname == "ERROR" and HASURA_TEXT in r.getMessage()]
    assert len(errors) == 1
