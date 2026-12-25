"""Failures of the ML runtime. Each one has a stable `kind` (the ECS action is `ml.<kind>`) and the HTTP status
the router answers with. The client sees `public_message` only; `message` (with details) goes to the log."""
from __future__ import annotations

from typing import Any


class MlError(Exception):
    kind = "error"
    status_code = 500
    public_message = "ML scoring failed"

    def __init__(self, message: str = "") -> None:
        super().__init__(message or self.public_message)
        self.message = message or self.public_message


class ModelUnavailable(MlError):
    """The model file is missing, unreadable or not a valid model description."""

    kind = "model_unavailable"
    status_code = 503
    public_message = "ML model unavailable"


class SchemaMismatch(MlError):
    """The model was built for another feature list than the code produces: a deployment bug, not a user error."""

    kind = "schema_mismatch"
    status_code = 500
    public_message = "ML model does not match the feature schema"


class InputInvalid(MlError):
    """Features are not finite or outside their ranges. `errors` (loc, msg, type; no input values) go to the client."""

    kind = "input_invalid"
    status_code = 422
    public_message = "Invalid request features"

    def __init__(self, message: str = "", errors: list[dict[str, Any]] | None = None) -> None:
        super().__init__(message)
        self.errors = errors or []


class InferenceTimeout(MlError):
    kind = "timeout"
    status_code = 504
    public_message = "ML scoring timed out"


class Overloaded(MlError):
    kind = "overloaded"
    status_code = 503
    public_message = "ML scoring is busy, retry later"
