"""The Security / ML contract: what goes into the request anomaly model and what comes out.

`RequestFeatures` describes one finished HTTP request of the CRM itself. It carries no personal data by design:
no raw path (ids), no query string, no body, no user id, no client address.

| field          | meaning                                                                          |
|----------------|----------------------------------------------------------------------------------|
| method         | HTTP method, one of GET POST PUT PATCH DELETE HEAD OPTIONS                       |
| route          | route template as declared in the router (`/api/customers/{customer_id}`), or    |
|                | `<unmatched>` when no route matched; never a raw path                            |
| status         | HTTP status code sent to the client, 100..599                                    |
| latency_ms     | milliseconds from the request reaching the app to the response start, 0..3 600 000|
| response_bytes | `Content-Length` of the response, 0..10 GiB                                      |
| role           | admin, manager, viewer when known; `authenticated` when a session was verified   |
|                | but the role is not known to the middleware; `anonymous` without a session       |
| hour           | hour of the request in UTC, 0..23 (Almaty is UTC+5)                              |

NaN and infinity are rejected, as are values outside the ranges above (422 `ml.input_invalid`).
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field

HttpMethod = Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
Role = Literal["admin", "manager", "viewer", "authenticated", "anonymous"]
Band = Literal["low", "medium", "high"]

HTTP_METHODS: frozenset[str] = frozenset(get_args(HttpMethod))
UNMATCHED_ROUTE = "<unmatched>"
# A route template: path characters plus the `{name}` / `{name:converter}` placeholders. No `?`, no `%`, no spaces.
ROUTE_PATTERN = r"^(?:/[A-Za-z0-9_.{}:/-]*|<unmatched>)$"
MAX_LATENCY_MS = 3_600_000
MAX_RESPONSE_BYTES = 10 * 1024**3


class RequestFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, frozen=True)

    method: HttpMethod
    route: Annotated[str, Field(min_length=1, max_length=200, pattern=ROUTE_PATTERN)]
    status: Annotated[int, Field(ge=100, le=599)]
    latency_ms: Annotated[float, Field(ge=0, le=MAX_LATENCY_MS)]
    response_bytes: Annotated[int, Field(ge=0, le=MAX_RESPONSE_BYTES)]
    role: Role
    hour: Annotated[int, Field(ge=0, le=23)]


class ScoreRequest(RequestFeatures):
    """Body of `POST /api/ml/score`: exactly one `RequestFeatures`."""


class ScoreRecentRequest(BaseModel):
    """Body of `POST /api/ml/score/recent` (optional): how many of the latest buffered requests to score."""

    model_config = ConfigDict(extra="forbid")

    limit: Annotated[int, Field(ge=1, le=500)] = 50


class FeatureContribution(BaseModel):
    name: str
    # Share of the anomaly distance that this feature explains, 0..1 (the shares of all features add up to 1).
    contribution: Annotated[float, Field(ge=0, le=1)]


class ScoreResult(BaseModel):
    score: Annotated[float, Field(ge=0, le=1)]
    band: Band
    top_features: list[FeatureContribution]
    model_id: str
    model_version: str
    latency_ms: float


class ScoredRequest(BaseModel):
    """One buffered request with its score; `request_id` joins it with the ECS line (`trace.id`)."""

    request_id: str | None
    at: datetime
    features: RequestFeatures
    score: Annotated[float, Field(ge=0, le=1)]
    band: Band
    top_features: list[FeatureContribution]


class RecentScoresResult(BaseModel):
    items: list[ScoredRequest]  # most anomalous first
    buffer_size: int
    model_id: str
    model_version: str
    latency_ms: float


class MlStatus(BaseModel):
    model_id: str | None
    version: str | None
    feature_version: str
    features: list[str]
    loaded: bool
    load_error: str | None
    buffer_size: int
    buffer_capacity: int
    timeout_ms: int
    max_concurrency: int
