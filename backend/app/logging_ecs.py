"""ECS-oriented request logging with pluggable shippers (file / elasticsearch / null)."""
from __future__ import annotations

import json
import logging
import queue
import threading
import time
import uuid
from abc import ABC, abstractmethod
from contextvars import ContextVar
from pathlib import Path
from typing import Any

import httpx
import sentry_sdk
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from .config import settings
from .models import utcnow
from .observe import MAX_BODY_CHARS, mask_text, report_suspicious, request_fields, suspicious_headers, valid_request_id

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
logger = logging.getLogger("crm.ecs")


class LogShipper(ABC):
    @abstractmethod
    def ship(self, event: dict[str, Any]) -> None: ...


class NullShipper(LogShipper):
    def ship(self, event: dict[str, Any]) -> None:
        return


class FileShipper(LogShipper):
    """One JSON line per event in at most `max_files` files of `max_bytes`: `path` is the current one, `path`.1 the
    newest old one, and the oldest is removed. A line that cannot be written (full disk, failed rotation) is dropped
    and reported: logs must not take the application down, and a file that cannot be rotated must not grow either."""

    # one lock for all instances: two threads can both create a shipper right after the start
    _lock = threading.Lock()

    def __init__(self, path: str, max_bytes: int, max_files: int):
        self.path = Path(path)
        self.max_bytes = max_bytes
        self.max_files = max_files
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def ship(self, event: dict[str, Any]) -> None:
        line = (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")
        try:
            with self._lock:
                size = self.path.stat().st_size if self.path.exists() else 0
                if size and size + len(line) > self.max_bytes:
                    self._rotate()
                with self.path.open("ab") as f:
                    f.write(line)
        except OSError:
            logger.exception("request log line dropped")

    def _rotate(self) -> None:
        names = [self.path, *(self.path.with_name(f"{self.path.name}.{n}") for n in range(1, self.max_files))]
        # Files move only up to the first free number, so repeated errors do not push out an old file each time
        # (logging's RotatingFileHandler loses them that way, and it counts characters, not bytes).
        last = next((n for n, name in enumerate(names) if not name.exists()), self.max_files - 1)
        for n in range(last, 0, -1):
            names[n - 1].replace(names[n])


class ElasticsearchBulkShipper(LogShipper):
    """Bulk sender on a background thread: a request only puts its log line on a bounded queue, so a slow or
    unreachable Elasticsearch never delays the CRM. Lines are sent in batches every FLUSH_SECONDS; when the
    queue is full the newest line is dropped and counted (logs must not take the application down)."""

    FLUSH_SECONDS = 1.0
    BATCH = 500
    QUEUE_MAX = 10_000

    def __init__(self, url: str, index: str):
        self.url = url.rstrip("/")
        self.index = index
        self._client = httpx.Client(timeout=5.0)
        self._queue: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=self.QUEUE_MAX)
        self.dropped = 0
        threading.Thread(target=self._run, name="es-shipper", daemon=True).start()

    def ship(self, event: dict[str, Any]) -> None:
        try:
            self._queue.put_nowait(event)
        except queue.Full:
            self.dropped += 1

    def _run(self) -> None:
        while True:
            batch = [self._queue.get()]
            deadline = time.monotonic() + self.FLUSH_SECONDS
            while len(batch) < self.BATCH and time.monotonic() < deadline:
                try:
                    batch.append(self._queue.get(timeout=max(deadline - time.monotonic(), 0.01)))
                except queue.Empty:
                    break
            self._send(batch)

    def _send(self, batch: list[dict[str, Any]]) -> None:
        meta = json.dumps({"index": {"_index": self.index}})
        body = "".join(meta + "\n" + json.dumps(event, ensure_ascii=False) + "\n" for event in batch)
        try:
            self._client.post(f"{self.url}/_bulk", content=body, headers={"Content-Type": "application/x-ndjson"})
        except Exception:
            logger.exception("elasticsearch ship failed (%d lines)", len(batch))


def get_shipper() -> LogShipper:
    kind = (settings.LOG_SHIPPER or "null").lower()
    if kind == "file":
        return FileShipper(settings.LOG_FILE_PATH, settings.LOG_FILE_MAX_BYTES, settings.LOG_FILE_COUNT)
    if kind == "elasticsearch":
        if not settings.ELASTICSEARCH_URL:
            logger.warning("LOG_SHIPPER=elasticsearch but ELASTICSEARCH_URL is empty; using null")
            return NullShipper()
        return ElasticsearchBulkShipper(settings.ELASTICSEARCH_URL, settings.ELASTICSEARCH_INDEX)
    return NullShipper()


_shipper: LogShipper | None = None


def shipper() -> LogShipper:
    global _shipper
    if _shipper is None:
        _shipper = get_shipper()
    return _shipper


MAX_LOGGED_BODY = 8192
# Anybody can add a line without signing in, so a line takes only this much of a text the client sent
# (mask_text() cuts the query, the body and error.message at the same length)
MAX_LOGGED_TEXT = MAX_BODY_CHARS
MAX_SUSPICIOUS_HEADERS = 20
MAX_HEADER_NAME = 100


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = valid_request_id(request.headers.get("x-request-id")) or uuid.uuid4().hex
        token = request_id_var.set(request_id)
        fields_token = request_fields.set({})
        sentry_sdk.set_tag("request_id", request_id)
        # only the first ones: each lookup of a value below goes through all headers of the request
        odd_headers = suspicious_headers(request)[:MAX_SUSPICIOUS_HEADERS]
        if odd_headers:
            report_suspicious(
                "headers",
                "; ".join(f"{name}: {request.headers.get(name, '')}" for name in odd_headers),
                request,
                **{"http.request.headers.suspicious": odd_headers},
            )
        started = time.perf_counter()
        status_code = 500
        try:
            response: Response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        finally:
            duration_ms = int((time.perf_counter() - started) * 1000)
            event = {
                "@timestamp": utcnow().isoformat(timespec="milliseconds") + "Z",
                "trace.id": request_id,
                "http.request.method": request.method,
                "url.path": request.url.path,
                # cut before masking as well: masking time grows with the square of the length
                "url.query": mask_text(request.url.query[:MAX_LOGGED_BODY]) if request.url.query else None,
                "http.response.status_code": status_code,
                "event.duration": duration_ms * 1_000_000,
                "client.ip": request.client.host if request.client else None,
                "user.id": getattr(request.state, "user_id", None),
                "user_agent.original": request.headers.get("user-agent"),
                # ECS fields log consumers filter on (CSIP polls log.level error/warning)
                "log.level": "error" if status_code >= 500 else "warning" if status_code >= 400 else "info",
                "service.name": "qazaq-crm",
                "service.environment": settings.SENTRY_ENVIRONMENT,
            }
            if status_code >= 400:
                event["http.request.body.content"] = await _masked_body(request)
            odd = odd_headers
            if odd:
                event["http.request.headers.suspicious"] = odd
            event.update(request_fields.get() or {})
            parts = (request.method, request.url.path, status_code, event.get("error.message"))
            event["message"] = " ".join(str(x) for x in parts if x)
            try:
                shipper().ship({k: _cut(v) for k, v in event.items() if v is not None})
            except Exception:
                logger.exception("log ship failed")
            request_fields.reset(fields_token)
            request_id_var.reset(token)


def _cut(value: Any, limit: int = MAX_LOGGED_TEXT) -> Any:
    """The value of a log field without the part that makes it too long."""
    if isinstance(value, str):
        return value[:limit]
    if isinstance(value, list):  # names of suspicious headers
        return [_cut(item, MAX_HEADER_NAME) for item in value]
    return value


async def _masked_body(request: Request) -> str | None:
    """The request body of a failed call, masked, for the analyst; binary and large bodies are skipped."""
    ctype = request.headers.get("content-type", "")
    if request.method not in ("POST", "PUT", "PATCH") or not ctype.startswith(("application/json", "application/xml", "text/")):
        return None
    try:
        raw = await request.body()
    except Exception:
        return None
    if not raw or len(raw) > MAX_LOGGED_BODY:
        return None
    return mask_text(raw.decode("utf-8", errors="replace"))
