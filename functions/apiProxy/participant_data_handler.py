"""
Participant Data Handler for ELM-compliant third-party access
Provides participant enrollment and completion status for courses
"""

import os
import logging
import hashlib
import time
from datetime import datetime, UTC
import jwt
from jwt import InvalidTokenError, PyJWKClient
try:
    from api_clients.eduhub_client import EduHubClient, HasuraQueryError
    from security_handler import security_handler, get_security_level_for_organization, validate_and_sanitize_input
    import participant_reports as reports
except ImportError:
    # Fallback for when module is loaded from different context
    import sys
    import os
    current_dir = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, current_dir)
    from api_clients.eduhub_client import EduHubClient, HasuraQueryError
    from security_handler import security_handler, get_security_level_for_organization, validate_and_sanitize_input
    import participant_reports as reports

logger = logging.getLogger(__name__)
_JWKS_CLIENT_CACHE = {}
_JWKS_CLIENT_TTL_SECONDS = 300


def _get_jwks_client(jwks_uri):
    """
    Return a cached PyJWKClient for the given URI.
    """
    current_time = time.time()
    cached = _JWKS_CLIENT_CACHE.get(jwks_uri)
    if cached and (current_time - cached["created_at"] < _JWKS_CLIENT_TTL_SECONDS):
        return cached["client"]

    try:
        client = PyJWKClient(jwks_uri, lifespan=_JWKS_CLIENT_TTL_SECONDS)
    except TypeError:
        # Compatibility fallback for PyJWT versions without `lifespan`.
        client = PyJWKClient(jwks_uri)

    _JWKS_CLIENT_CACHE[jwks_uri] = {
        "client": client,
        "created_at": current_time,
    }
    return client


def authenticate_organization_access(request):
    """
    Authenticate third-party organization access using API key or JWT
    Returns organization info and access permissions with security validation
    """
    # Get client IP for security tracking
    client_ip = request.headers.get('X-Forwarded-For', request.remote_addr)
    if client_ip and ',' in client_ip:
        client_ip = client_ip.split(',')[0].strip()
    
    # Prepare request data for audit logging
    request_data = {
        'path': request.path,
        'query_string': request.query_string.decode('utf-8'),
        'headers': dict(request.headers),
        'method': request.method
    }
    
    # Validate request for security violations
    is_valid, violations = security_handler.validate_request(request)
    if not is_valid:
        security_handler.log_audit_event(
            'security_violation', 0, client_ip, request_data, False, 
            f"Request validation failed: {', '.join(violations)}"
        )
        raise ValueError(f"Security validation failed: {', '.join(violations)}")
    
    api_key = request.headers.get('X-API-Key')
    auth_header = request.headers.get('Authorization')
    
    try:
        if api_key and api_key.startswith('edh_'):
            # API Key authentication
            auth_result = authenticate_api_key(api_key)
            
            # Validate IP address for the organization
            ip_allowed, ip_reason = security_handler.validate_ip_address(client_ip, auth_result['organization_id'])
            if not ip_allowed:
                security_handler.log_audit_event(
                    'ip_restriction_violation', auth_result['organization_id'], client_ip, 
                    request_data, False, f"IP {client_ip} not allowed: {ip_reason}"
                )
                raise ValueError(f"IP address {client_ip} not allowed: {ip_reason}")
            
            # Log successful authentication
            security_handler.log_audit_event(
                'api_key_auth', auth_result['organization_id'], client_ip, 
                request_data, True, f"API key authentication successful. IP validation: {ip_reason}"
            )
            
            return auth_result
        elif auth_header and auth_header.startswith('Bearer '):
            # JWT authentication 
            auth_result = authenticate_jwt(auth_header[7:])
            
            # Validate IP address for the organization
            ip_allowed, ip_reason = security_handler.validate_ip_address(client_ip, auth_result['organization_id'])
            if not ip_allowed:
                security_handler.log_audit_event(
                    'ip_restriction_violation', auth_result['organization_id'], client_ip, 
                    request_data, False, f"IP {client_ip} not allowed: {ip_reason}"
                )
                raise ValueError(f"IP address {client_ip} not allowed: {ip_reason}")
            
            # Log successful authentication
            security_handler.log_audit_event(
                'jwt_auth', auth_result['organization_id'], client_ip, 
                request_data, True, f"JWT authentication successful. IP validation: {ip_reason}"
            )
            
            return auth_result
        else:
            # Log failed authentication attempt
            security_handler.log_audit_event(
                'auth_failed', 0, client_ip, request_data, False, 
                "Missing authentication credentials"
            )
            raise ValueError("Missing authentication credentials")
            
    except Exception as e:
        # Log authentication failure
        security_handler.log_audit_event(
            'auth_failed', 0, client_ip, request_data, False, str(e)
        )
        raise


def authenticate_api_key(api_key):
    """
    Validate API key against database and return organization permissions with security level
    """
    # Validate API key format
    is_valid, sanitized_key = validate_and_sanitize_input(api_key, 'api_key')
    if not is_valid:
        raise ValueError("Invalid API key format")
    
    # API key format: edh_live_org123_sk_abcdef1234567890
    if not sanitized_key.startswith('edh_live_org'):
        raise ValueError("Invalid API key format")
    
    try:
        # Extract organization ID from API key
        parts = sanitized_key.split('_')
        org_part = parts[2]  # org123
        organization_id = int(org_part.replace('org', ''))
        
        # Initialize EduHub client for database access
        eduhub_client = EduHubClient()
        
        # Query organization and validate API key hash
        query = """
        query GetOrganizationWithApiKey($orgId: Int!, $apiKeyHash: String!) {
            Organization(where: {id: {_eq: $orgId}, apiKeyHash: {_eq: $apiKeyHash}}) {
                id
                name
                type
                description
                participantIdSalt
            }
        }
        """
        
        # Generate hash of the provided API key
        api_key_hash = hashlib.sha256(sanitized_key.encode()).hexdigest()
        
        variables = {
            "orgId": organization_id,
            "apiKeyHash": api_key_hash
        }
        
        try:
            result = eduhub_client.send_query(query, variables)
        except HasuraQueryError as error:
            if error.graphql_errors:
                logging.error(f"GraphQL errors: {error.graphql_errors}")
                raise ValueError("Database query error") from error
            if error.status_code is None:
                # Transport failure: the generic handler below reports it as
                # "Authentication failed", as before.
                raise
            logging.error(f"GraphQL query failed: {error}")
            raise ValueError("Database connection error") from error
        
        if "data" not in result:
            logging.error(f"GraphQL response missing data: {result}")
            raise ValueError("Database response error")
        
        organizations = result["data"]["Organization"]
        
        if not organizations:
            raise ValueError("Invalid API key or organization not found")
        
        organization = organizations[0]
        
        # Determine security level based on organization type
        security_level = get_security_level_for_organization(organization.get("type", "unknown"))
        
        # Return organization info and permissions with security level
        return {
            'organization_id': organization["id"],
            'organization_name': organization["name"],
            'organization_type': organization.get("type", "unknown"),
            'security_level': security_level,
            'access_level': 'basic',  # basic, detailed, full - can be extended based on organization type
            'participant_id_salt': organization.get("participantIdSalt"),
            'can_access_pii': security_level.value in ['premium', 'enterprise'],  # Enhanced PII access for higher security levels
            'can_access_grades': security_level.value == 'enterprise',  # Only enterprise can access grades
            'course_access': []  # Empty means access to all funded courses
        }
        
    except (IndexError, ValueError) as e:
        if "Database" in str(e):
            raise
        raise ValueError("Invalid API key format")
    except Exception as e:
        logging.error(f"API key authentication error: {str(e)}")
        raise ValueError("Authentication failed") from e


def authenticate_jwt(token):
    """
    Validate JWT token and extract organization permissions.
    Enforces signature and standard claim validation.
    """
    jwt_issuer = os.getenv("JWT_ISSUER")
    jwt_audience = os.getenv("JWT_AUDIENCE")
    jwks_uri = os.getenv("JWT_JWKS_URI") or os.getenv("JWKS_URI")
    jwt_public_key = os.getenv("JWT_PUBLIC_KEY")

    if not jwt_issuer:
        raise ValueError("JWT issuer is not configured")

    if not jwt_audience:
        raise ValueError("JWT audience is not configured")

    if not jwks_uri and not jwt_public_key:
        raise ValueError("JWT verification key is not configured")

    def _build_verification_key():
        if jwks_uri:
            return _get_jwks_client(jwks_uri).get_signing_key_from_jwt(token).key
        # Allow escaped newlines for env-var injected PEM values.
        return jwt_public_key.replace("\\n", "\n")

    def _normalize_organization_id(raw_org_id):
        try:
            org_id = int(raw_org_id)
            if org_id <= 0:
                raise ValueError("organization_id must be positive")
            return org_id
        except (TypeError, ValueError) as err:
            raise ValueError("Invalid organization_id claim") from err

    def _fetch_organization(eduhub_client, organization_id):
        query = """
        query GetOrganizationForJwt($orgId: Int!) {
            Organization(where: {id: {_eq: $orgId}}) {
                id
                name
                type
                participantIdSalt
            }
        }
        """
        try:
            result = eduhub_client.send_query(query, {"orgId": organization_id})
        except HasuraQueryError as error:
            raise ValueError("Database query error during JWT validation") from error

        organizations = result.get("data", {}).get("Organization", [])
        if not organizations:
            raise ValueError("Organization from JWT claim not found")

        return organizations[0]

    try:
        verification_key = _build_verification_key()
        decode_kwargs = {
            "key": verification_key,
            "algorithms": ["RS256"],
            "issuer": jwt_issuer,
            "audience": jwt_audience,
            "options": {
                "require": ["exp", "iat", "iss"],
                "verify_aud": True,
            },
            "leeway": 30,
        }

        claims = jwt.decode(token, **decode_kwargs)
        organization_id = _normalize_organization_id(claims.get("organization_id"))

        eduhub_client = EduHubClient()
        organization = _fetch_organization(eduhub_client, organization_id)

        security_level = get_security_level_for_organization(organization.get("type", "unknown"))
        access_level = str(claims.get("access_level", "basic")).lower()
        if access_level not in {"basic", "detailed", "full"}:
            access_level = "basic"

        raw_course_access = claims.get("course_access", [])
        course_access = []
        if isinstance(raw_course_access, list):
            for course_id in raw_course_access:
                try:
                    parsed_id = int(course_id)
                    if parsed_id > 0:
                        course_access.append(parsed_id)
                except (TypeError, ValueError):
                    continue

        return {
            'organization_id': organization["id"],
            'organization_name': organization["name"],
            'organization_type': organization.get("type", "unknown"),
            'access_level': access_level,
            'participant_id_salt': organization.get("participantIdSalt"),
            'can_access_pii': security_level.value in ['premium', 'enterprise'],
            'can_access_grades': security_level.value == 'enterprise',
            'course_access': course_access,
            'security_level': security_level
        }
    except InvalidTokenError as err:
        logger.debug("JWT validation failed (%s): %s", err.__class__.__name__, str(err))
        raise ValueError("Invalid JWT token") from err
    except Exception as err:
        logger.debug("JWT processing failed (%s): %s", err.__class__.__name__, str(err))
        raise ValueError("Invalid JWT token") from err


def _serve_funder_request(request, answer):
    """
    Authenticate, rate-limit and audit a funder's request, then answer it.

    `answer(request, auth_info, instances, eduhub_client, client_ip,
    request_data)` gets the funder's Course Instances (narrowed to a JWT's
    course_access) and returns the response. Shared by v1 and v2.
    """
    try:
        logging.debug("Starting participant data request")
        
        # Get client IP for security tracking
        client_ip = request.headers.get('X-Forwarded-For', request.remote_addr)
        if client_ip and ',' in client_ip:
            client_ip = client_ip.split(',')[0].strip()
        
        # Prepare request data for audit logging
        request_data = {
            'path': request.path,
            'query_string': request.query_string.decode('utf-8'),
            'headers': dict(request.headers),
            'method': request.method
        }
        
        # Authenticate and get organization permissions
        auth_info = authenticate_organization_access(request)
        logging.debug("Authentication successful for org %s", auth_info['organization_id'])
        
        # Check rate limiting based on security level
        rate_allowed, rate_info = security_handler.check_rate_limit(
            auth_info['organization_id'], 
            auth_info['security_level'], 
            client_ip
        )
        
        if not rate_allowed:
            security_handler.log_audit_event(
                'rate_limit_exceeded', auth_info['organization_id'], client_ip, 
                request_data, False, f"Rate limit exceeded: {rate_info}"
            )
            return {
                'error': 'Rate limit exceeded',
                'details': f'Too many requests. Limit: {rate_info.get("limit", "unknown")}',
                'retry_after': int(rate_info.get('reset_time', 0) - time.time())
            }, 429
        
        # Detect anomalies
        anomalies = security_handler.detect_anomalies(
            auth_info['organization_id'], client_ip, request_data
        )
        
        if anomalies:
            security_handler.log_audit_event(
                'anomaly_detected', auth_info['organization_id'], client_ip, 
                request_data, False, f"Anomalies detected: {', '.join(anomalies)}"
            )
            # Log anomalies but don't block the request (monitoring only)
            logging.debug("Anomalies detected: %s", anomalies)
        
        # Initialize EduHub client - handle missing environment gracefully
        try:
            eduhub_client = EduHubClient()
        except ValueError as e:
            if "HASURA_ENDPOINT" in str(e) or "HASURA_ADMIN_SECRET" in str(e):
                return {
                    'error': 'Service temporarily unavailable - database connection not configured',
                    'details': 'This API requires access to the EduHub database. Please ensure the service is properly configured.',
                    'code': 'HASURA_CONFIG_MISSING'
                }, 503
            else:
                raise e
        except Exception as e:
            logging.error(f"EduHub client initialization error: {str(e)}")
            return {
                'error': 'Database connection error',
                'details': f'Failed to connect to EduHub database: {str(e)}',
                'code': 'DB_CONNECTION_ERROR'
            }, 503
        
        instances = reports.course_instances(
            reports.fetch_funded_courses(eduhub_client, auth_info['organization_id'])
        )

        # Enforce JWT course_access restriction when present (empty = all funded courses)
        allowed_course_ids = set(auth_info.get("course_access") or [])
        if allowed_course_ids:
            instances = [i for i in instances if i.course["id"] in allowed_course_ids]

        return answer(request, auth_info, instances, eduhub_client, client_ip, request_data)

    except ValueError as e:
        logging.warning("Authentication error: %s", str(e))
        return {'error': str(e)}, 401
    except Exception as e:
        import traceback
        logging.error(f"Participant data request error: {str(e)}")
        logging.error(f"Traceback: {traceback.format_exc()}")
        return {'error': 'Internal server error'}, 500


def handle_participants_request(request):
    """
    Main handler for v1 participant data requests with comprehensive security
    """
    return _serve_funder_request(request, _answer_v1)


def _answer_v1(request, auth_info, instances, eduhub_client, client_ip, request_data):
    # The requested Course Instance: /participants/courses/{id} or ?course_id={id}
    path_parts = request.path.strip('/').split('/')
    key, where = None, None
    if len(path_parts) > 2 and path_parts[1] == 'courses':
        key, where = path_parts[2], 'path'
    elif request.args.get('course_id'):
        key, where = request.args.get('course_id'), 'query'

    if key is None:
        security_handler.log_audit_event(
            'request_processed', auth_info['organization_id'], client_ip,
            request_data, True, "Request processed successfully. Listing all courses."
        )
        return handle_organization_courses(auth_info, instances, client_ip, request_data)

    instance = reports.find_course_instance(key, instances)
    if instance is None:
        security_handler.log_audit_event(
            'invalid_input', auth_info['organization_id'], client_ip,
            request_data, False, f"Invalid course ID in {where}: {key}"
        )
        error = 'Invalid course ID' if where == 'path' else 'Invalid course ID parameter'
        return {'error': error}, 400

    security_handler.log_audit_event(
        'request_processed', auth_info['organization_id'], client_ip,
        request_data, True,
        f"Request processed successfully. Course ID: {instance.course['id']}, Hash ID: {instance.id}"
    )
    return handle_course_participants(instance, auth_info, eduhub_client, client_ip, request_data)


def handle_participants_v2_request(request):
    """
    `/v2/participants` (ADR 0010): the list of the funder's Course Instances,
    or under `course-instances/{id}` the complete report of one of them.
    """
    return _serve_funder_request(request, _answer_v2)


def _answer_v2(request, auth_info, instances, eduhub_client, client_ip, request_data):
    path_parts = request.path.strip('/').split('/')[2:]  # after v2/participants
    if not path_parts:
        report = reports.build_course_instance_list_report_v2(instances, datetime.now(UTC))
        security_handler.log_audit_event(
            'data_accessed', auth_info['organization_id'], client_ip, request_data, True,
            f"Successfully accessed v2 course instance list. "
            f"Course Instances: {len(report['courseInstances'])}"
        )
        return _respond(report, auth_info)

    instance = None
    if len(path_parts) == 2 and path_parts[0] == 'course-instances':
        instance = reports.find_course_instance_v2(path_parts[1], instances)
    if instance is None:
        security_handler.log_audit_event(
            'invalid_input', auth_info['organization_id'], client_ip, request_data, False,
            f"Unknown v2 path or Course Instance: {request.path}"
        )
        return {'error': 'Not found'}, 404

    try:
        registrations = reports.fetch_registrations(eduhub_client, instance.course["id"])
    except ValueError:
        # A database failure, not the funder's: unlike v1 (401 with the
        # error text) v2 answers 500 and keeps Hasura's message in the log.
        return {'error': 'Internal server error'}, 500
    report = reports.build_participant_data_report_v2(
        instance, registrations, auth_info, datetime.now(UTC)
    )
    security_handler.log_audit_event(
        'data_accessed', auth_info['organization_id'], client_ip, request_data, True,
        f"Successfully accessed v2 participant data for course {instance.course['id']}, "
        f"Course Instance {instance.id}. Participants: {len(report['participants'])}"
    )
    return _respond(report, auth_info)


def _respond(report, auth_info):
    """The sanitized report with its security headers."""
    sanitized_response = security_handler.sanitize_response_data(report, auth_info["security_level"])
    security_headers = security_handler.generate_security_headers({
        'remaining': 'unlimited',  # This would come from rate limiting
        'reset_time': datetime.now(UTC).timestamp() + 3600
    })
    security_headers.update({
        'X-Access-Level': auth_info.get('access_level', 'basic'),
        'X-Data-Retention': '24h'
    })
    return sanitized_response, 200, security_headers


def handle_course_participants(instance, auth_info, eduhub_client, client_ip, request_data):
    """
    The v1 report of one of the funder's Course Instances
    """
    registrations = reports.fetch_registrations(eduhub_client, instance.course["id"])
    report = reports.build_participant_data_report(
        instance, registrations, auth_info, datetime.now(UTC)
    )
    security_handler.log_audit_event(
        'data_accessed', auth_info['organization_id'], client_ip,
        request_data, True,
        f"Successfully accessed participant data for course {instance.course['id']}. "
        f"Participants: {len(report['participants'])}"
    )
    return _respond(report, auth_info)


def handle_organization_courses(auth_info, instances, client_ip, request_data):
    """
    The v1 list of the funder's Course Instances
    """
    report = reports.build_course_list_report(instances, auth_info, datetime.now(UTC))
    security_handler.log_audit_event(
        'data_accessed', auth_info['organization_id'], client_ip,
        request_data, True, f"Successfully accessed course list. Courses: {len(report['courses'])}"
    )
    return _respond(report, auth_info)


def handle_participants_schema():
    """
    Return the JSON schema for participant data
    """
    schema = {
        "$schema": "https://json-schema.org/draft/2019-09/schema",
        "$id": "https://api-edu.opencampus.sh/schemas/participant-data-v1.0.0.json",
        "title": "EduHub ELM-Compliant Participant Data API",
        "description": "RESTful API providing secure, privacy-preserving access to participant enrollment and completion data for courses funded by partner organizations. Implements European Learning Model (ELM) standards with privacy-first design - no PII is exposed, participant identities are cryptographically hashed.",
        "version": "1.0.0",
        "type": "object",
        "api": {
            "authentication": {
                "type": "API Key",
                "header": "X-API-Key",
                "format": "edh_live_org{organization_id}_sk_{secret}",
                "required_headers": ["User-Agent"],
                "optional_headers": {
                    "Accept-Version": "3.0.1 (default if omitted)"
                }
            },
            "base_url": "Function endpoint varies by deployment",
            "endpoints": {
                "list_courses": {
                    "method": "GET",
                    "path": "/participants",
                    "description": "List all courses funded by the authenticated organization. Returns one course entry per location (matching MOOCHub API behavior). Each course-location combination has a unique hash ID (UUID).",
                    "response_type": "CourseListReport"
                },
                "get_participants": {
                    "method": "GET", 
                    "path": "/participants/courses/{course_id}",
                    "description": "Get participant enrollment and completion data for a specific funded course-location combination. Accepts hash ID (UUID) as primary format, or internal course ID (integer) for backward compatibility. When hash ID is used, participants are filtered by the specific location. Returns hash ID (UUID) in response.",
                    "response_type": "ParticipantDataReport"
                },
                "get_schema": {
                    "method": "GET",
                    "path": "/participants/schema", 
                    "description": "This schema definition for the Participant Data API",
                    "response_type": "Schema"
                }
            },
            "recommended_endpoints": {
                "health_check": {
                    "method": "GET",
                    "path": "/health",
                    "description": "Dedicated health check endpoint"
                }
            }
        },
        "data_model": {
            "privacy_policy": "No personally identifiable information (PII) is returned. Participant IDs are stable cryptographic hashes. Only enrollment status, completion certificates, and occupation category are provided.",
            "participant_data": {
                "id": "urn:hash:{16 hex chars} - Pseudonymous identifier, stable for your organization and different from other funders' ids (funders connected before per-funder ids keep the earlier shared format)",
                "enrollmentStatus": "Enum: ABORTED, APPLIED, CANCELLED, COMPLETED, CONFIRMED, INVITED, REGISTERED, REJECTED",
                "enrollmentDate": "ISO 8601 timestamp of enrollment",
                "occupationStatus": "Optional occupation category (STUDENT, EMPLOYEE, etc.)",
                "completionStatus": {
                    "hasAchievementCertificate": "Boolean - indicates completion certificate was issued",
                    "hasAttendanceCertificate": "Boolean - indicates attendance certificate was issued"
                },
                "learningAchievements": "Optional array of certificate records with URNs and types"
            },
            "course_data": {
                "id": "UUID v5 hash identifier (format: urn:course:{uuid}) - matches MOOCHub API format. Generated from course_id-location_id combination. Each course-location combination has a unique hash ID. One course entry is returned per location.",
                "title": "Course title",
                "summary": "Course description/tagline", 
                "language": "Array of ISO language codes",
                "creditPoints": "Optional ECTS credit points",
                "fundingOrganization": "Organization that funds this course"
            }
        },
        "security": {
            "rate_limiting": "Enforced per organization and security level",
            "ip_restrictions": "Optional IP allowlisting per organization", 
            "audit_logging": "All access attempts logged with client IP and request details",
            "data_retention": "Response data should not be cached longer than 24 hours",
            "security_headers": "Includes CSP, HSTS, X-Frame-Options, etc."
        },
        "errors": {
            "401": "Invalid or missing API key", 
            "403": "Access denied - course not funded by your organization",
            "404": "Course not found",
            "429": "Rate limit exceeded", 
            "503": "Service unavailable - database connection issues"
        },
        "schema_url": "/schemas/participant-data-v1.0.0.json",
        "schema_latest_url": "/schemas/participant-data/latest.json"
    }
    
    return schema, 200


def handle_participants_v2_schema():
    """
    The JSON schema of the v2 reports, also served under /schemas
    """
    import json
    schema_path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                               'schemas', 'participant-data-v2.0.0.json')
    with open(schema_path) as schema_file:
        return json.load(schema_file), 200
