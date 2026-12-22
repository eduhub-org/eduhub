import logging
import requests
import os
from requests.structures import CaseInsensitiveDict
import pandas as pd

# Every request runs on a cloud function's request thread, so a stalled connection
# must fail instead of holding the invocation until the platform kills it. Generous
# enough for the bulk queries (the Hasura action itself allows 300s).
GRAPHQL_REQUEST_TIMEOUT_SECONDS = 60


class HasuraQueryError(Exception):
    """`EduHubClient.send_query` got no usable result from Hasura.

    Attributes:
        graphql_errors (list|None): The response's GraphQL `errors`, when that
            is what failed.
        status_code (int|None): The HTTP status, or None on a transport error
            (no response at all).
    """

    def __init__(self, message, graphql_errors=None, status_code=None):
        super().__init__(message)
        self.graphql_errors = graphql_errors
        self.status_code = status_code


class EduHubClient:
    def __init__(self):
        self.url = os.getenv("HASURA_ENDPOINT")
        self.hasura_admin_secret = os.getenv("HASURA_ADMIN_SECRET")
        if not self.url:
            raise ValueError("HASURA_ENDPOINT is not set")
        if not self.hasura_admin_secret:
            raise ValueError("HASURA_ADMIN_SECRET is not set")
        self.headers = ""

    def set_url(self, url: str):
        self.url = url

    def set_hasura_admin_secret(self, hasura_admin_secret: str):
        self.hasura_admin_secret = hasura_admin_secret

    def set_headers(self):
        self.headers = CaseInsensitiveDict()
        self.headers["x-hasura-admin-secret"] = self.hasura_admin_secret
        self.headers["content-type"] = "application/json"

    def to_datetime(self, date_time):
        hasura_format = "%Y-%m-%dT%H:%M:%S%z"
        reference_timezone = "Europe/Berlin"
        date_time = pd.to_datetime(date_time, format=hasura_format)
        return date_time.tz_convert(reference_timezone)

    def send_query(self, query, variables):
        """POSTs a GraphQL document with the admin secret.

        Returns:
            dict: The full response body ({"data": ...}).

        Raises:
            HasuraQueryError: On a transport error (timeout, connection
                refused, ...), a non-200 response, a body that is not a JSON
                object or a populated GraphQL `errors` key.
        """
        self.set_headers()
        # Never log the headers (they carry the admin secret) or variable
        # values (they carry personal data); the keys are enough to debug.
        logging.debug(
            "GraphQL request to %s, variables: %s",
            self.url,
            sorted((variables or {}).keys()),
        )
        try:
            r = requests.post(
                self.url,
                json={"query": query, "variables": variables},
                headers=self.headers,
                timeout=GRAPHQL_REQUEST_TIMEOUT_SECONDS,
            )
        except requests.exceptions.RequestException as error:
            raise HasuraQueryError(f"GraphQL request failed: {error}") from error
        if r.status_code != 200:
            logging.error("Response text: %s", r.text)
            raise HasuraQueryError(
                f"Something went wrong. HTTP Code: {r.status_code}",
                status_code=r.status_code,
            )
        try:
            result = r.json()
        except ValueError as error:
            raise HasuraQueryError(
                "GraphQL response is not JSON", status_code=r.status_code
            ) from error
        if not isinstance(result, dict):
            raise HasuraQueryError(
                "GraphQL response is not a JSON object",
                status_code=r.status_code,
            )
        if result.get("errors"):
            raise HasuraQueryError(
                f"GraphQL errors: {result['errors']}",
                graphql_errors=result["errors"],
                status_code=r.status_code,
            )
        return result

    def get_finished_sessions_without_attendance_check(self):
        variables = {}
        query = """query {
            Session(where: {attendanceData: {_is_null: true}, endDateTime: {_lt: "now()"}}) {
                id
                title
                startDateTime
                endDateTime
                programId
                Course {
                    CourseLocations {
                        locationOption
                        defaultSessionAddress
                        OnlineMeetingLink {
                            url
                        }
                    }
                }
                SessionAddresses {
                    address
                    locationOption
                    OnlineMeetingLink {
                        url
                    }
                    CourseLocation {
                        locationOption
                    }
                    LocationAddress {
                        address
                    }
                }
            }
        }"""
        result = self.send_query(query, variables)
        if result.get("data") is None:
            return logging.error(f"{result}")
        result_list = result["data"]["Session"]

        # convert startDateTime and endDateTime to datetime
        for session in result_list:
            session["startDateTime"] = self.to_datetime(session["startDateTime"])
            session["endDateTime"] = self.to_datetime(session["endDateTime"])

        return result_list

    def get_course_participants_from_session_id(self, session_id):
        """Participants (confirmed or registered) and people who completed the
        course; cancelled, expired, aborted or rejected enrollments get no
        Attendance."""
        variables = {"session_id": f"{session_id}"}
        query = """query($session_id: Int) {
            CourseEnrollment(where: {
                isTest: {_eq: false},
                status: {_in: [CONFIRMED, REGISTERED, COMPLETED]},
                Course: {Sessions: {id: {_eq: $session_id}}}
            }) {
                User {
                    id
                    firstName
                    lastName
                    email
                }
            }
        }"""
        result = self.send_query(query, variables)
        if result.get("data") is None:
            return logging.error(f"{result}")
        result_list = result["data"]["CourseEnrollment"]
        unnested_list = []
        unnested_list.append([item["User"] for item in result_list])
        return pd.DataFrame(
            unnested_list[0], columns=["id", "firstName", "lastName", "email"]
        )

    def get_program_participants_from_session_id(self, session_id):
        """Participants of a program-wide session: everyone confirmed,
        registered or completed in any course of the session's program (the
        statuses instructors may record program attendance for), once per
        user (a user may take several courses of the same program)."""
        variables = {"session_id": session_id}
        query = """query($session_id: Int!) {
            CourseEnrollment(where: {
                isTest: {_eq: false},
                status: {_in: [CONFIRMED, REGISTERED, COMPLETED]},
                Course: {Program: {Sessions: {id: {_eq: $session_id}}}}
            }) {
                User {
                    id
                    firstName
                    lastName
                    email
                }
            }
        }"""
        result = self.send_query(query, variables)
        # Partial data with errors would silently drop participants.
        self._raise_on_graphql_errors(result, "get_program_participants_from_session_id")
        users = [item["User"] for item in result["data"]["CourseEnrollment"]]
        return pd.DataFrame(
            users, columns=["id", "firstName", "lastName", "email"]
        ).drop_duplicates(subset="id", ignore_index=True)

    def get_participants_from_course(self, course_id):
        variables = {"course_id": course_id}
        query = """query($course_id: Int) {
            CourseEnrollment(where: {isTest: {_eq: false}, courseId: {_eq: $course_id}}) {
                User {
                    id
                    firstName
                    lastName
                    email
                }
            }
        }"""
        result = self.send_query(query, variables)
        result_list = result["data"]["CourseEnrollment"]
        unnested_list = []
        unnested_list.append([item["User"] for item in result_list])
        return pd.DataFrame(
            unnested_list[0], columns=["id", "firstName", "lastName", "email"]
        )

    def get_participants_from_program(self, program_id):
        variables = {"program_id": program_id}
        query = """query($program_id:Int!) {
            Program_by_pk(id: $program_id) {
                Courses {
                    CourseEnrollments(where: {isTest: {_eq: false}, isUnpaidApplication: {_eq: false}}) {
                        achievementCertificateURL
                        attendanceCertificateURL
                        courseId
                        status
                        User {
                            firstName
                            lastName
                            email
                            matriculationNumber
                            occupation
                            Organization {
                                name
                            }
                        }
                   }
                    ects
                    title
                }
            }
        }"""
        result = self.send_query(query, variables)
        result_list = result["data"]["Program_by_pk"]["Courses"]
        unnested_list = []
        for item in result_list:
            for enrollment in item["CourseEnrollments"]:
                unnested_enrollment = enrollment.copy()
                # Extract and remove User data
                user_info = unnested_enrollment.pop("User")
                # Add all user info, handling Organization specially
                for key, value in user_info.items():
                    if key == "Organization":
                        # Handle case where Organization might be None
                        unnested_enrollment[f"User_{key}"] = value["name"] if value is not None else None
                    else:
                        unnested_enrollment[f"User_{key}"] = value
                # Add course info
                unnested_enrollment["Course_ects"] = item["ects"]
                unnested_enrollment["Course_title"] = item["title"]
                unnested_list.append(unnested_enrollment)
        # Convert the unnested list to a DataFrame
        return pd.DataFrame(unnested_list)

    def fetch_enrollments(self, user_ids, course_id):
        """
        Fetches enrollment data for given user IDs and a course ID from a GraphQL API.

        Raises:
            requests.exceptions.RequestException: If an error occurs during the request.

        Returns:
            list: A list of course enrollment records, or an empty list if no data is found.
        """
        # GraphQL query
        query = """query GetEnrollments($userIds: [uuid!]!, $courseId: Int!) {
            CourseEnrollment(where: {isTest: {_eq: false}, userId: {_in: $userIds}, Course: {id: {_eq: $courseId}}}) {
                User {
                    Attendances {
                        Session {
                            id
                            startDateTime
                        }
                    id
                    status
                    source
                    }
                    firstName
                    lastName
                    ProjectAuthors(
                        where: {participationStatus: {_eq: ACCEPTED}, Project: {status: {_eq: COMPLETED}, ProjectCourses: {courseId: {_eq: $courseId}}}},
                        order_by: {Project: {updated_at: desc}}, limit: 1
                    ) {
                        Project {
                            title
                            type
                            ProjectType {
                                CertificateTemplate { html }
                            }
                        }
                    }
                id
                }
                Course {
                    Program {
                        title
                        type
                        achievementCertificateTemplateURL
                        attendanceCertificateTemplateURL
                        AttendanceCertificateTemplate { html }
                        id
                        Sessions(order_by: {startDateTime: asc}) {
                            id
                            title
                            startDateTime
                            isMandatory
                        }
                    }
                    AchievementCertificateTemplate { html }
                    AttendanceCertificateTemplate { html }
                    Sessions(order_by: {startDateTime: asc}) {
                        id
                        title
                        startDateTime
                        isMandatory
                    }
                    id
                    ects
                    title
                    learningGoals
                    requiredEcts
                    requiredEventCount
                }
            }
        }"""
        # Variables for the GraphQL query
        variables = {
            "userIds": user_ids,
            "courseId": course_id 
        }

        try:
            response = requests.post(
                self.url,
                headers={"x-hasura-admin-secret": self.hasura_admin_secret},
                json={"query": query, "variables": variables},
                timeout=GRAPHQL_REQUEST_TIMEOUT_SECONDS,
            )
            response.raise_for_status()  # Raises a HTTPError if the HTTP request returned an unsuccessful status code

            data = response.json()
            if not isinstance(data, dict):
                raise ValueError(
                    f"fetch_enrollments: expected JSON object, got {type(data).__name__}"
                )
            return self._extract_course_enrollment(data)
        except requests.exceptions.RequestException as e:
            # Handle any errors that occur during the request
            logging.error(f"An error occurred during fetch_enrollments: {e}")
            raise

    def fetch_degree_participations(self, user_ids, degree_course_id):
        """Fetches the degree-relevant member-course enrollments of all given users.

        A "degree" is a Course in a Program of type DEGREES; its member courses are
        linked through CourseDegree.degreeCourseId. A member enrollment qualifies
        when it either carries an achievementCertificateURL (a passed course) or
        belongs to an EVENTS program (enrollment alone counts, no certificate
        required). That is exactly the rule public.DegreeParticipationStats applies,
        so the certificate can never contradict the numbers shown in the admin UI.

        One query covers every user: degree certificates are generated as a bulk
        action, and the pre-refactor implementation ran one query per user.

        Args:
            user_ids (list): User UUIDs.
            degree_course_id (int): Id of the degree course.

        Returns:
            dict: {userId: [{"courseId", "title", "ects", "programTitle",
                             "programType", "hasAchievementCertificate"}, ...]}
                  Users without a qualifying enrollment are absent from the dict.
        """
        # Program.type is a plain text column (ProgramType is not a Hasura enum),
        # hence the quoted "EVENTS".
        query = """query GetDegreeParticipations($userIds: [uuid!]!, $degreeCourseId: Int!) {
            CourseEnrollment(
                where: {
                    isTest: {_eq: false},
                    userId: {_in: $userIds},
                    Course: {CourseDegrees: {degreeCourseId: {_eq: $degreeCourseId}}},
                    _or: [
                        {achievementCertificateURL: {_is_null: false}},
                        {Course: {Program: {type: {_eq: "EVENTS"}}}}
                    ]
                },
                order_by: [
                    {Course: {Program: {lectureStart: asc}}},
                    {Course: {title: asc}}
                ]
            ) {
                userId
                achievementCertificateURL
                Course {
                    id
                    title
                    ects
                    Program {
                        title
                        type
                    }
                }
            }
        }"""

        data = self._post_graphql(
            query,
            {"userIds": user_ids, "degreeCourseId": degree_course_id},
            "fetch_degree_participations",
        )
        rows = data.get("CourseEnrollment")
        if rows is None:
            raise ValueError(
                "fetch_degree_participations: missing CourseEnrollment in response"
            )

        participations = {}
        for row in rows:
            course = row.get("Course")
            if course is None:
                raise ValueError(
                    "fetch_degree_participations: missing Course on enrollment"
                )
            program = course.get("Program") or {}
            participations.setdefault(row["userId"], []).append(
                {
                    "courseId": course.get("id"),
                    "title": course.get("title"),
                    "ects": course.get("ects"),
                    "programTitle": program.get("title"),
                    "programType": program.get("type"),
                    "hasAchievementCertificate": row.get("achievementCertificateURL")
                    is not None,
                }
            )
        return participations

    def _post_graphql(self, query, variables, operation_name):
        """POSTs a GraphQL document with the admin secret and fails loudly.

        Like `send_query` it raises on a failed request and on a populated
        `errors` key, but it also raises on a missing `data` object and returns
        `data` itself. Its callers (and their tests) rely on the exception
        types: `requests.HTTPError` for a non-2xx response, `ValueError` for a
        bad payload.

        Returns:
            dict: The `data` object of the response.
        """
        response = requests.post(
            self.url,
            headers={
                "x-hasura-admin-secret": self.hasura_admin_secret,
                "content-type": "application/json",
            },
            json={"query": query, "variables": variables},
            timeout=GRAPHQL_REQUEST_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        data = response.json()
        self._raise_on_graphql_errors(data, operation_name)
        return data["data"]

    def _raise_on_graphql_errors(self, data, operation_name):
        if not isinstance(data, dict):
            raise ValueError(f"{operation_name}: expected JSON object, got {type(data).__name__}")
        if data.get("errors"):
            logging.error("%s GraphQL errors: %s", operation_name, data["errors"])
            raise ValueError(f"{operation_name} failed: {data['errors']}")
        if data.get("data") is None:
            raise ValueError(f"{operation_name}: missing data in GraphQL response")

    def _extract_course_enrollment(self, data):
        """
        Extracts course enrollment data from the API response.

        Args:
            data (dict): The response data from the API.

        Returns:
            list: A list of course enrollment records, or an empty list if no data is found.
        """
        self._raise_on_graphql_errors(data, "fetch_enrollments")
        try:
            enrollments = data["data"]["CourseEnrollment"]
        except KeyError as e:
            logging.error(f"Key error in response parsing: {e}")
            raise
        for enrollment in enrollments:
            course = enrollment.get("Course")
            if course is None:
                raise ValueError("fetch_enrollments: missing Course on enrollment")
            program = course.get("Program")
            if program is None:
                raise ValueError("fetch_enrollments: missing Program on Course")
            # `type` decides whether this is a degree certificate, and NULL is a
            # legitimate value for the two thresholds ("requirement not checked").
            # An *absent* key therefore has to fail loudly instead of silently
            # turning a degree into a project achievement / skipping the gate.
            if "type" not in program:
                raise ValueError("fetch_enrollments: missing type on Program")
            if "requiredEcts" not in course or "requiredEventCount" not in course:
                raise ValueError(
                    "fetch_enrollments: missing degree requirement columns on Course"
                )
            if "AttendanceCertificateTemplate" not in program:
                raise ValueError(
                    "fetch_enrollments: missing AttendanceCertificateTemplate on Program"
                )
            if "AchievementCertificateTemplate" not in course:
                raise ValueError(
                    "fetch_enrollments: missing AchievementCertificateTemplate on Course"
                )
            if "AttendanceCertificateTemplate" not in course:
                raise ValueError(
                    "fetch_enrollments: missing AttendanceCertificateTemplate on Course"
                )
            user = enrollment.get("User")
            if user is None:
                raise ValueError("fetch_enrollments: missing User on enrollment")
            project_authors = user.get("ProjectAuthors")
            if project_authors is None:
                raise ValueError("fetch_enrollments: missing ProjectAuthors on User")
            for author in project_authors:
                project = author.get("Project")
                if project is None:
                    continue
                project_type = project.get("ProjectType")
                if project_type is None:
                    raise ValueError("fetch_enrollments: missing ProjectType on Project")
                if "CertificateTemplate" not in project_type:
                    raise ValueError(
                        "fetch_enrollments: missing CertificateTemplate on ProjectType"
                    )
        return enrollments
        

    @staticmethod
    def _attendance_object(row):
        """Attendance insert object from a row built by check_attendance.match_participants."""

        def value(key, cast=None):
            val = row.get(key)
            if isinstance(val, (list, dict)):
                return val
            if val is None or pd.isnull(val):
                return None
            return cast(val) if cast else val

        return {
            "sessionId": value("sessionId", int),
            "userId": value("userId"),
            "status": value("status"),
            "source": value("source"),
            "location": value("location", str),
            "startDateTime": value("joinDateTime"),
            "endDateTime": value("leaveDateTime"),
            "totalAttendanceTime": value("duration", int),
            "interruptionCount": value("interruptionCount", int),
            "recordedIdentifier": value("recordedIdentifier"),
            "matchType": value("matchType"),
            "matchScore": value("matchScore", int),
            # Hasura v2 takes Postgres arrays as literals ("{0,3}") only.
            "attendanceRecordIndexes": (
                "{" + ",".join(str(int(i)) for i in row["attendanceRecordIndexes"]) + "}"
                if row.get("attendanceRecordIndexes")
                else None
            ),
            "closestCandidates": value("closestCandidates"),
        }

    def replace_session_attendances(self, session_id, attendance_rows, attendance_data):
        """Store a checked Session in one request, which Hasura runs as one
        transaction: replace its automatic Attendances (Manual Attendances,
        source INSTRUCTOR, stay) and set Session.attendanceData. If anything
        fails, nothing is written and the Session stays eligible for a retry."""
        variables = {
            "sessionId": int(session_id),
            "objects": [self._attendance_object(row) for row in attendance_rows],
            "attendanceData": attendance_data.to_json(),
        }
        mutation = """mutation($sessionId: Int!, $objects: [Attendance_insert_input!]!, $attendanceData: String!) {
            delete_Attendance(where: {
                sessionId: {_eq: $sessionId},
                _or: [{source: {_neq: "INSTRUCTOR"}}, {source: {_is_null: true}}]
            }) {
                affected_rows
            }
            insert_Attendance(objects: $objects) {
                affected_rows
            }
            update_Session(where: {id: {_eq: $sessionId}}, _set: {attendanceData: $attendanceData}) {
                affected_rows
            }
        }"""
        result = self.send_query(mutation, variables)
        self._raise_on_graphql_errors(result, "replace_session_attendances")
        return result

    def get_user_details_from_id(self, user_id):
        variables = {"userId": f"{user_id}"}
        query = """query ($userId: uuid!) {
            User(where: {id: {_eq: $userId}}) {
                email
                firstName
                lastName
                id
            }
        }"""
        result = self.send_query(query, variables)
        return pd.json_normalize(result["data"]["User"])

    def get_channellinks_from_confirmed_users(self, id):
        variables = {"id": id}
        query = """query ($id: Int!) {
            Course(where: {id: {_eq: $id}}) {
                chatLink
                }
            }
        """
        try:
            result = self.send_query(query, variables)
        except HasuraQueryError as error:
            # GraphQL errors have always meant "no chat link"; an HTTP or
            # transport failure propagates.
            if error.graphql_errors:
                return None
            raise
        try:
            chat_link = result["data"]["Course"][0]["chatLink"]
            return chat_link
        except (KeyError, IndexError):
            return None  # or handle error as appropriate for your use case

    def update_course_enrollment_record(self, user_id, course_id, certificate_url, certificate_type):
        """
        Updates the course enrollment record with a new certificate URL.

        Args:
            certificate_url (str): The new URL for the course certificate.

        Returns:
            tuple: A tuple containing a boolean indicating success and the number of affected rows.
        """
        if certificate_type == "achievement":
            mutation = """
            mutation UpdateAchievementCertificate($userId: uuid!, $courseId: Int!, $certificateUrl: String!) {
                update_CourseEnrollment(
                    where: { 
                        userId: { _eq: $userId }, 
                        courseId: { _eq: $courseId } 
                    },
                    _set: {
                        achievementCertificateURL: $certificateUrl
                    }
                ) {
                    affected_rows
                }
            }"""
        else:
            mutation = """
            mutation UpdateAttendanceCertificate($userId: uuid!, $courseId: Int!, $certificateUrl: String!) {
                update_CourseEnrollment(
                    where: { 
                        userId: { _eq: $userId }, 
                        courseId: { _eq: $courseId } 
                    },
                    _set: {
                        attendanceCertificateURL: $certificateUrl
                    }
                ) {
                    affected_rows
                }
            }"""

        variables = {
            "userId": user_id,
            "courseId": course_id,
            "certificateUrl": certificate_url
        }

        return self.send_query(mutation, variables)
    def fetch_instructor_payment_course(self, course_id):
        """Loads a course with its instructor payment, shares and invoice template.

        Returns:
            dict | None: The ``Course_by_pk`` object, or None if the course does not exist.
        """
        query = """
        query InstructorPaymentCourse($courseId: Int!) {
          Course_by_pk(id: $courseId) {
            id
            title
            InstructorPayment { id totalAmount lockedAt }
            CourseInstructors(order_by: { id: asc }) {
              id
              User { id firstName lastName email }
              PaymentShare { id amount }
            }
            Program {
              title
              InstructorInvoiceTemplate { html }
            }
          }
        }"""
        data = self._post_graphql(query, {"courseId": course_id}, "InstructorPaymentCourse")
        return data["Course_by_pk"]

    def upsert_instructor_payment_share(self, course_instructor_id, amount):
        mutation = """
        mutation UpsertInstructorPaymentShare($courseInstructorId: Int!, $amount: Int!) {
          insert_CourseInstructorPaymentShare_one(
            object: { courseInstructorId: $courseInstructorId, amount: $amount }
            on_conflict: {
              constraint: CourseInstructorPaymentShare_courseInstructorId_key
              update_columns: [amount]
            }
          ) { id }
        }"""
        self._post_graphql(
            mutation,
            {"courseInstructorId": course_instructor_id, "amount": amount},
            "UpsertInstructorPaymentShare",
        )

    def lock_instructor_payment(self, course_id):
        """Sets ``lockedAt`` if the split is not locked yet.

        Returns:
            bool: True if this call locked the split, False if it was locked already.
        """
        mutation = """
        mutation LockInstructorPayment($courseId: Int!) {
          update_CourseInstructorPayment(
            where: { courseId: { _eq: $courseId }, lockedAt: { _is_null: true } }
            _set: { lockedAt: "now()" }
          ) { affected_rows }
        }"""
        data = self._post_graphql(mutation, {"courseId": course_id}, "LockInstructorPayment")
        return data["update_CourseInstructorPayment"]["affected_rows"] > 0

    def unlock_instructor_payment(self, course_id):
        mutation = """
        mutation UnlockInstructorPayment($courseId: Int!) {
          update_CourseInstructorPayment(
            where: { courseId: { _eq: $courseId } }
            _set: { lockedAt: null }
          ) { affected_rows }
        }"""
        self._post_graphql(mutation, {"courseId": course_id}, "UnlockInstructorPayment")

    def set_instructor_invoice_url(self, share_id, invoice_url):
        mutation = """
        mutation SetInstructorInvoiceUrl($id: Int!, $invoiceURL: String!) {
          update_CourseInstructorPaymentShare_by_pk(
            pk_columns: { id: $id }
            _set: { invoiceURL: $invoiceURL }
          ) { id }
        }"""
        self._post_graphql(
            mutation, {"id": share_id, "invoiceURL": invoice_url}, "SetInstructorInvoiceUrl"
        )

    def fetch_instructor_certificate_courses(self, course_ids, user_id):
        """Loads courses with what an instructor certificate needs.

        ``OrganizationAdmins`` is filtered to ``user_id`` so the caller's org-admin
        capabilities for each course's program can be checked.
        """
        query = """
        query InstructorCertificateCourses($courseIds: [Int!]!, $userId: uuid) {
          Course(where: { id: { _in: $courseIds } }) {
            id
            title
            ects
            Program {
              title
              type
              attendanceCertificateTemplateURL
              InstructorCertificateTemplate { html }
              Organization {
                OrganizationAdmins(where: { userId: { _eq: $userId } }) {
                  canManageCourses
                  canManageEvents
                  canManageDegrees
                  canManageSettings
                }
              }
            }
            CourseInstructors(order_by: { id: asc }) {
              id
              User { id firstName lastName }
            }
            Sessions(order_by: { startDateTime: asc }) { title }
          }
        }"""
        data = self._post_graphql(
            query, {"courseIds": course_ids, "userId": user_id}, "InstructorCertificateCourses"
        )
        return data["Course"]

    def set_instructor_certificate_url(self, course_instructor_id, certificate_url):
        mutation = """
        mutation SetInstructorCertificateUrl($id: Int!, $certificateURL: String!) {
          update_CourseInstructor_by_pk(
            pk_columns: { id: $id }
            _set: { certificateURL: $certificateURL }
          ) { id }
        }"""
        self._post_graphql(
            mutation,
            {"id": course_instructor_id, "certificateURL": certificate_url},
            "SetInstructorCertificateUrl",
        )
