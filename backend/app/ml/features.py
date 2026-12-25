"""Turn a `RequestFeatures` into the fixed numeric vector the model reads.

The list and its order are part of the model contract: a model file names the features it was built for and the
runtime refuses it (500 `ml.schema_mismatch`) when they differ from `FEATURE_NAMES` or `FEATURE_VERSION`.
Changing anything here means a new FEATURE_VERSION and a new model file.

req-v1, in order:
 1. method_write         1 for POST, PUT, PATCH, DELETE, else 0
 2. status_4xx           1 for 400..499 except 401/403, else 0
 3. status_auth_denied   1 for 401 and 403, else 0
 4. status_5xx           1 for 500..599, else 0
 5. log_latency_ms       ln(1 + latency_ms)
 6. log_response_kb      ln(1 + response_bytes / 1024)
 7. role_anonymous       1 without a session, else 0
 8. role_admin           1 for the admin role, else 0
 9. off_hours            1 outside 03:00..14:59 UTC (08:00..19:59 in Almaty, UTC+5), else 0
10. route_sensitive      1 for user, audit and stand administration, password and export routes, else 0
11. route_unmatched      1 when no route matched (`<unmatched>`), else 0
"""
from __future__ import annotations

import math

from .contract import UNMATCHED_ROUTE, RequestFeatures
from .errors import InputInvalid

FEATURE_VERSION = "req-v1"
FEATURE_NAMES: tuple[str, ...] = (
    "method_write",
    "status_4xx",
    "status_auth_denied",
    "status_5xx",
    "log_latency_ms",
    "log_response_kb",
    "role_anonymous",
    "role_admin",
    "off_hours",
    "route_sensitive",
    "route_unmatched",
)

WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
BUSINESS_HOURS_UTC = range(3, 15)
SENSITIVE_PREFIXES = ("/api/users", "/api/audit", "/api/stand")
SENSITIVE_MARKERS = ("export", "password", "/sessions")


def is_sensitive_route(route: str) -> bool:
    return route.startswith(SENSITIVE_PREFIXES) or any(marker in route for marker in SENSITIVE_MARKERS)


def to_vector(features: RequestFeatures) -> list[float]:
    """The numeric vector in FEATURE_NAMES order; raises InputInvalid if any value is not finite."""
    status = features.status
    vector = [
        float(features.method in WRITE_METHODS),
        float(400 <= status < 500 and status not in (401, 403)),
        float(status in (401, 403)),
        float(500 <= status < 600),
        math.log1p(features.latency_ms),
        math.log1p(features.response_bytes / 1024),
        float(features.role == "anonymous"),
        float(features.role == "admin"),
        float(features.hour not in BUSINESS_HOURS_UTC),
        float(is_sensitive_route(features.route)),
        float(features.route == UNMATCHED_ROUTE),
    ]
    bad = [name for name, value in zip(FEATURE_NAMES, vector, strict=True) if not math.isfinite(value)]
    if bad:
        raise InputInvalid(f"non-finite feature values: {', '.join(bad)}")
    return vector
