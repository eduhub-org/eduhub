"""
Smoke test of /v2/participants against the local stack, with the seeded test
API key of organization 160 (safe to commit: seed data only). Skipped when
the apiProxy is not running. APIPROXY_URL points it at another apiProxy than
the Docker one, e.g. one started from another checkout.
"""

import json
import os
from pathlib import Path

import pytest
import requests
from jsonschema import Draft201909Validator

from test_participants_schema import LOCAL_API_BASE, TEST_API_KEY

API_BASE = os.environ.get("APIPROXY_URL", LOCAL_API_BASE)


def _running():
    try:
        return requests.get(f"{API_BASE}/health", timeout=2).status_code == 200
    except requests.exceptions.RequestException:
        return False


pytestmark = pytest.mark.skipif(not _running(), reason=f"apiProxy not reachable at {API_BASE}")

HEADERS = {"X-API-Key": TEST_API_KEY, "User-Agent": "EduHub-Test-Client/1.0"}
SCHEMA = json.loads(
    (Path(__file__).parent.parent / "schemas" / "participant-data-v2.0.0.json").read_text()
)


def get(path, headers=HEADERS):
    return requests.get(f"{API_BASE}{path}", headers=headers, timeout=10)


def assert_valid(report):
    validator = Draft201909Validator(SCHEMA, format_checker=Draft201909Validator.FORMAT_CHECKER)
    errors = list(validator.iter_errors(report))
    assert not errors, [e.message for e in errors]


def test_both_v2_routes_answer_with_valid_reports():
    listing = get("/v2/participants")
    assert listing.status_code == 200, listing.text
    report = listing.json()
    assert_valid(report)
    assert report["type"] == "CourseInstanceListReport"
    assert report["courseInstances"], "seeded organization 160 funds no Course"

    endpoint = report["courseInstances"][0]["participantDataEndpoint"]
    instance = get(endpoint)
    assert instance.status_code == 200, instance.text
    assert_valid(instance.json())
    assert instance.json()["courseInstanceId"] == report["courseInstances"][0]["courseInstanceId"]


def test_v1_instance_ids_are_the_v2_instance_ids():
    v1 = get("/participants").json()
    v2 = get("/v2/participants").json()
    assert [f"urn:uuid:{c['id']}" for c in v1["courses"]] == [
        i["courseInstanceId"] for i in v2["courseInstances"]
    ]


def test_an_unknown_instance_is_404():
    response = get("/v2/participants/course-instances/00000000-0000-5000-8000-000000000000")
    assert response.status_code == 404


def test_without_api_key_it_is_401():
    assert get("/v2/participants", headers={"User-Agent": "EduHub-Test-Client/1.0"}).status_code == 401


def test_the_v2_schema_is_served():
    assert get("/v2/participants/schema").json() == SCHEMA
    assert get("/schemas/participant-data-v2.0.0.json").json() == SCHEMA


def test_the_latest_participant_schema_stays_v1():
    response = requests.get(
        f"{API_BASE}/schemas/participant-data/latest.json", allow_redirects=False, timeout=10
    )
    assert response.headers["Location"].endswith("participant-data-v1.0.0.json")
    index = get("/schemas").json()
    assert index["latest"]["participant-data"] == "/schemas/participant-data-v1.0.0.json"
