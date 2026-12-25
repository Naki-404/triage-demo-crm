"""Security / ML: anomaly scores for the CRM's own requests.

GET  /api/ml/status        admin, manager, viewer  model and buffer state (always 200; a broken model shows in load_error)
POST /api/ml/score         admin                   body: one RequestFeatures
POST /api/ml/score/recent  admin                   body (optional): {"limit": 1..500, default 50}; scores the latest
                                                   buffered requests, most anomalous first

Every failure is logged as `ml.<kind>` on the request's ECS line at the level of its status:
422 input_invalid (warning), 500 schema_mismatch, 503 model_unavailable, 503 overloaded, 504 timeout (error).
Bodies are validated in the handler, not by FastAPI, so that a bad vector is logged as ml.input_invalid.
The model path comes from settings only, never from a request.
"""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ValidationError

from ..auth import require_roles
from ..ml.contract import MlStatus, RecentScoresResult, ScoredRequest, ScoreRecentRequest, ScoreRequest, ScoreResult
from ..ml.errors import InputInvalid, MlError
from ..ml.features import to_vector
from ..ml.runtime import MlRuntime
from ..models import User, UserRole
from ..observe import emit

router = APIRouter(prefix="/api/ml", tags=["security-ml"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
ADMIN = require_roles(UserRole.admin)

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"description": "Not authenticated"},
    403: {"description": "Not an admin"},
    422: {"description": "Invalid request features or limit (ml.input_invalid)"},
    500: {"description": "Model built for another feature list (ml.schema_mismatch)"},
    503: {"description": "Model unavailable (ml.model_unavailable) or all inference slots busy (ml.overloaded)"},
    504: {"description": "Inference exceeded ML_TIMEOUT_MS (ml.timeout)"},
}


def _body_schema(model: type[BaseModel], required: bool) -> dict[str, Any]:
    """Keep the body in OpenAPI although the handler takes it raw."""
    return {
        "requestBody": {"required": required, "content": {"application/json": {"schema": model.model_json_schema()}}}
    }


def get_runtime(request: Request) -> MlRuntime:
    return request.app.state.ml_runtime


def _fail(exc: MlError, request: Request) -> HTTPException:
    """Log the failure once, on this request's ECS line, and turn it into the HTTP answer (no internals in it)."""
    level = "error" if exc.status_code >= 500 else "warning"
    emit(f"ml.{exc.kind}", level, exc.message, request, status_code=exc.status_code)
    detail: Any = exc.public_message
    if isinstance(exc, InputInvalid):
        detail = {"message": exc.public_message, "errors": exc.errors}
    return HTTPException(status_code=exc.status_code, detail=detail)


def _invalid(exc: ValidationError, what: str) -> InputInvalid:
    """Validation errors for the client without the submitted values; the field names go to the log."""
    errors = exc.errors(include_url=False, include_context=False, include_input=False)
    fields = ", ".join(".".join(str(p) for p in err["loc"]) or "<body>" for err in errors[:10])
    return InputInvalid(f"invalid {what}: {fields}", errors=[dict(err) for err in errors])


async def _json_body(request: Request) -> Any:
    """The body as JSON, None when it is empty. Read in the handler: FastAPI would log a broken body as validation_error."""
    raw = await request.body()
    if not raw.strip():
        return None
    try:
        return json.loads(raw)
    except (ValueError, RecursionError) as exc:  # broken JSON, broken encoding, absurd nesting
        raise InputInvalid("body is not valid JSON", errors=[{"type": "json_invalid", "loc": [], "msg": "Body is not valid JSON"}]) from exc


def _parse_features(payload: Any) -> ScoreRequest:
    try:
        return ScoreRequest.model_validate(payload)
    except ValidationError as exc:
        raise _invalid(exc, "request features") from exc


def _parse_recent(payload: Any) -> ScoreRecentRequest:
    try:
        return ScoreRecentRequest.model_validate({} if payload is None else payload)
    except ValidationError as exc:
        raise _invalid(exc, "recent scoring body") from exc


@router.get("/status", response_model=MlStatus)
def status(request: Request, user: User = Depends(ANY_ROLE), runtime: MlRuntime = Depends(get_runtime)) -> MlStatus:
    result, error = runtime.status()
    if error is not None:
        # 200 for the page, but a broken model is a real degradation: keep it visible in the log.
        emit(f"ml.{error.kind}", "warning", error.message, request, **{"log.level": "warning"})
        if user.role != UserRole.admin:
            # Details (file names, feature lists) are for admins; other roles get the public text.
            result = result.model_copy(update={"load_error": f"{error.kind}: {error.public_message}"})
    return result


@router.post(
    "/score", response_model=ScoreResult, responses=ERROR_RESPONSES, openapi_extra=_body_schema(ScoreRequest, True)
)
async def score(
    request: Request,
    user: User = Depends(ADMIN),
    runtime: MlRuntime = Depends(get_runtime),
) -> ScoreResult:
    try:
        vector = to_vector(_parse_features(await _json_body(request)))
        (model_id, version, scored), elapsed = await runtime.run(lambda m: (m.model_id, m.version, m.score(vector)))
    except MlError as exc:
        raise _fail(exc, request) from exc
    emit("ml.scored", "info", f"scored 1 request: {scored.band}", request, **{"ml.score": scored.score, "ml.band": scored.band})
    return ScoreResult(
        score=scored.score,
        band=scored.band,
        top_features=scored.top_features,
        model_id=model_id,
        model_version=version,
        latency_ms=elapsed,
    )


@router.post(
    "/score/recent",
    response_model=RecentScoresResult,
    responses=ERROR_RESPONSES,
    openapi_extra=_body_schema(ScoreRecentRequest, False),
)
async def score_recent(
    request: Request,
    user: User = Depends(ADMIN),
    runtime: MlRuntime = Depends(get_runtime),
) -> RecentScoresResult:
    try:
        body = _parse_recent(await _json_body(request))
        entries = runtime.buffer.recent(body.limit)
        vectors = [to_vector(entry.features) for entry in entries]
        (model_id, version, scored), elapsed = await runtime.run(
            lambda m: (m.model_id, m.version, [m.score(v) for v in vectors])
        )
    except MlError as exc:
        raise _fail(exc, request) from exc
    items = [
        ScoredRequest(
            request_id=entry.request_id,
            at=entry.at,
            features=entry.features,
            score=result.score,
            band=result.band,
            top_features=result.top_features,
        )
        for entry, result in zip(entries, scored, strict=True)
    ]
    items.sort(key=lambda item: (item.score, item.at), reverse=True)  # ties: newest first
    high = sum(1 for item in items if item.band == "high")
    emit("ml.scored", "info", f"scored {len(items)} recent requests, {high} high", request, **{"ml.items": len(items), "ml.high": high})
    return RecentScoresResult(
        items=items, buffer_size=len(runtime.buffer), model_id=model_id, model_version=version, latency_ms=elapsed
    )
