"""Record the features of every CRM request into the ML runtime's ring buffer.

A plain ASGI middleware (no BaseHTTPMiddleware task hop). It sits inside RequestContextMiddleware, so the request id
is known and an event it emits lands on the same ECS line as the request.

What is recorded: method, route template (`/api/customers/{customer_id}`, never the raw path), status, time to the
response start, Content-Length, role, UTC hour, plus the request id and time. Never the query string, the body,
the user id or the client address. `/api/ml/*` itself is not recorded, so scoring does not score itself.

Safety: the request is always passed through untouched; recording happens after the response start is known and
any failure in it is caught. The first failure is logged (ECS via `emit`, plus the traceback); later ones are only
counted, so a persistent bug cannot flood the log.
"""
from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from ..logging_ecs import request_id_var
from ..observe import emit, request_fields
from .contract import HTTP_METHODS, UNMATCHED_ROUTE, RequestFeatures
from .runtime import BufferedRequest, MlRuntime

logger = logging.getLogger("crm.ml")

ML_PATH_PREFIX = "/api/ml"


def _is_ml_path(path: str) -> bool:
    return path == ML_PATH_PREFIX or path.startswith(ML_PATH_PREFIX + "/")


SPA_CATCH_ALL = "/{path:path}"  # main.py serves index.html for any unknown GET when STATIC_DIR is set


def _route_template(scope: Scope) -> str:
    route = scope.get("route")
    path = getattr(route, "path", None)
    if not isinstance(path, str) or not path:
        return UNMATCHED_ROUTE
    if path == SPA_CATCH_ALL:
        # The SPA answers deep links and static files (normal) but also scans of /api/nope or dot-files (not normal).
        raw = scope.get("path", "")
        if raw == "/api" or raw.startswith("/api/") or any(part.startswith(".") for part in raw.split("/") if part):
            return UNMATCHED_ROUTE
    return path


def _role(scope: Scope) -> str:
    state = scope.get("state") or {}
    role = state.get("user_role")
    role = getattr(role, "value", role)  # a UserRole enum or its string
    if role in ("admin", "manager", "viewer"):
        return role
    return "authenticated" if state.get("user_id") is not None else "anonymous"


def _content_length(message: Message) -> int:
    for name, value in message.get("headers") or ():
        if name.lower() == b"content-length":
            return int(value)
    return 0


class RequestFeatureMiddleware:
    def __init__(self, app: ASGIApp, runtime: MlRuntime) -> None:
        self.app = app
        self.runtime = runtime
        self.failures = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or _is_ml_path(scope.get("path", "")) or scope.get("method") not in HTTP_METHODS:
            await self.app(scope, receive, send)
            return
        started = time.perf_counter()
        recorded = False

        async def send_wrapper(message: Message) -> None:
            nonlocal recorded
            if not recorded and message["type"] == "http.response.start":
                recorded = True
                self._record(scope, started, message.get("status", 500), message)
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            if not recorded:  # the app failed before answering; the error handler outside will send a 500
                recorded = True
                self._record(scope, started, 500, None)
            raise

    def _record(self, scope: Scope, started: float, status: int, start_message: Message | None) -> None:
        """Never raises: a broken recorder must not break the request it observes."""
        try:
            features = RequestFeatures(
                method=scope["method"],
                route=_route_template(scope),
                status=status,
                latency_ms=round((time.perf_counter() - started) * 1000, 3),
                response_bytes=_content_length(start_message) if start_message else 0,
                role=_role(scope),
                hour=datetime.now(UTC).hour,
            )
            request_id = request_id_var.get()
            self.runtime.buffer.append(
                BufferedRequest(request_id=None if request_id == "-" else request_id, at=datetime.now(UTC), features=features)
            )
        except Exception as exc:
            self._failed(exc, status)

    def _failed(self, exc: Exception, status: int) -> None:
        self.failures += 1
        if self.failures > 1:
            return
        try:
            logger.warning("request feature capture failed; later failures are counted, not logged", exc_info=True)
            current = request_fields.get()
            if current and current.get("event.action"):
                return  # the request already carries its own event (auth.*, a 500 ...): never overwrite it
            extra: dict[str, Any] = {"error.type": type(exc).__name__}
            # emit() sets "warning"; a 5xx line keeps its status-derived "error" (never lower the level)
            extra["log.level"] = "error" if status >= 500 else "warning"
            emit("ml.buffer_capture_failed", "warning", f"request feature capture failed: {type(exc).__name__}", None, **extra)
        except Exception:
            logger.exception("logging the capture failure failed")
