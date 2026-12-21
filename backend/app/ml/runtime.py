"""The ML runtime: lazy model loading, bounded concurrency, an inference deadline and the recent-request buffer.

One `MlRuntime` lives on `app.state.ml_runtime`; the router and the request-feature middleware share it.

- The model is loaded on first use and reloaded when the file changes (path, mtime, size), so a model file that is
  replaced, broken or removed on disk shows up on the next call (503 / 500) without a restart.
- At most ML_MAX_CONCURRENCY inference calls run at once. A slot is taken without waiting: when none is free the
  call fails fast with Overloaded (503) instead of queueing behind a stuck model.
- Each call runs on its own daemon thread and the caller waits at most ML_TIMEOUT_MS (504). The slot is released
  by the thread when the work really ends, so a hung model keeps its slot and later calls see 503, not a pile-up
  of threads.
"""
from __future__ import annotations

import asyncio
import contextlib
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, TypeVar

from ..config import settings
from .contract import MlStatus, RequestFeatures
from .errors import InferenceTimeout, MlError, ModelUnavailable, Overloaded
from .features import FEATURE_NAMES, FEATURE_VERSION
from .stub_model import StubModel, load_model

T = TypeVar("T")

PACKAGE_DIR = Path(__file__).resolve().parent
DEFAULT_MODEL_PATH = PACKAGE_DIR / "models" / "request_anomaly_v1.json"


def resolve_model_path(raw: str | None) -> Path:
    """The configured model path; empty means the bundled stub, relative paths are taken from the ml package."""
    value = (raw or "").strip()
    if not value:
        return DEFAULT_MODEL_PATH
    path = Path(value)
    return path if path.is_absolute() else (PACKAGE_DIR / path).resolve()


@dataclass(frozen=True, slots=True)
class BufferedRequest:
    request_id: str | None
    at: datetime
    features: RequestFeatures


class RequestBuffer:
    """A bounded, thread-safe ring of recent requests; the oldest entry is dropped when it is full."""

    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("buffer capacity must be positive")
        self.capacity = capacity
        self._items: deque[BufferedRequest] = deque(maxlen=capacity)
        self._lock = threading.Lock()

    def append(self, item: BufferedRequest) -> None:
        with self._lock:
            self._items.append(item)

    def recent(self, limit: int) -> list[BufferedRequest]:
        """The last `limit` entries, oldest first."""
        with self._lock:
            items = list(self._items)
        return items[-limit:] if limit > 0 else []

    def __len__(self) -> int:
        with self._lock:
            return len(self._items)


def _settle(future: asyncio.Future[Any], result: Any, error: BaseException | None) -> None:
    if future.done():  # the caller gave up (timeout) or went away
        return
    if error is not None:
        future.set_exception(error)
    else:
        future.set_result(result)


class MlRuntime:
    def __init__(self, buffer_size: int) -> None:
        self.buffer = RequestBuffer(buffer_size)
        self._model: StubModel | None = None
        self._model_key: tuple[str, int, int] | None = None
        self._load_lock = threading.Lock()
        self._slots: threading.BoundedSemaphore | None = None
        self._slots_size = 0
        self._slots_lock = threading.Lock()

    # --- model -------------------------------------------------------------------------------------------------
    def model(self) -> StubModel:
        """The current model, loading or reloading it when the file changed. Raises ModelUnavailable/SchemaMismatch."""
        path = resolve_model_path(settings.ML_MODEL_PATH)
        with self._load_lock:
            try:
                stat = path.stat()
            except OSError as exc:
                self._model, self._model_key = None, None
                raise ModelUnavailable(f"model file {path.name} not found ({type(exc).__name__})") from exc
            key = (str(path), stat.st_mtime_ns, stat.st_size)
            if self._model is not None and self._model_key == key:
                return self._model
            self._model, self._model_key = None, None
            model = load_model(path)
            self._model, self._model_key = model, key
            return model

    def status(self) -> tuple[MlStatus, MlError | None]:
        model: StubModel | None = None
        error: MlError | None = None
        try:
            model = self.model()
        except MlError as exc:
            error = exc
        return (
            MlStatus(
                model_id=model.model_id if model else None,
                version=model.version if model else None,
                feature_version=FEATURE_VERSION,
                features=list(FEATURE_NAMES),
                loaded=model is not None,
                load_error=f"{error.kind}: {error.message}" if error else None,
                buffer_size=len(self.buffer),
                buffer_capacity=self.buffer.capacity,
                timeout_ms=settings.ML_TIMEOUT_MS,
                max_concurrency=settings.ML_MAX_CONCURRENCY,
            ),
            error,
        )

    # --- inference ---------------------------------------------------------------------------------------------
    def _get_slots(self) -> threading.BoundedSemaphore:
        size = settings.ML_MAX_CONCURRENCY
        with self._slots_lock:
            # A new size takes effect for new calls; calls holding the old semaphore release into it.
            if self._slots is None or self._slots_size != size:
                self._slots, self._slots_size = threading.BoundedSemaphore(size), size
            return self._slots

    async def run(self, fn: Callable[[StubModel], T]) -> tuple[T, float]:
        """Run `fn(model)` within the concurrency and time limits; returns the result and the elapsed ms."""
        slots = self._get_slots()
        if not slots.acquire(blocking=False):
            raise Overloaded(f"all {self._slots_size} inference slots are busy")
        loop = asyncio.get_running_loop()
        future: asyncio.Future[T] = loop.create_future()

        def work() -> None:
            result: Any = None
            error: BaseException | None = None
            try:
                result = fn(self.model())
            except MlError as exc:
                error = exc
            except Exception as exc:  # a bug in a model is still an ML failure with an ml.* event, not a bare 500
                wrapped = MlError(f"{type(exc).__name__}: {exc}")
                wrapped.__cause__ = exc
                error = wrapped
            finally:
                slots.release()
            with contextlib.suppress(RuntimeError):  # the event loop is closed: nobody is waiting any more
                loop.call_soon_threadsafe(_settle, future, result, error)

        started = time.perf_counter()
        try:
            threading.Thread(target=work, name="ml-inference", daemon=True).start()
        except RuntimeError as exc:
            slots.release()
            raise Overloaded("cannot start an inference thread") from exc
        timeout_ms = settings.ML_TIMEOUT_MS
        try:
            result = await asyncio.wait_for(future, timeout=timeout_ms / 1000)
        except TimeoutError as exc:
            raise InferenceTimeout(f"inference exceeded {timeout_ms} ms") from exc
        return result, round((time.perf_counter() - started) * 1000, 3)
