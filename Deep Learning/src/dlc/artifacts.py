"""Save small result files that the report and the CRM tab read. Numbers come from code, never typed by hand."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from .config import ARTIFACTS

# The CRM tab reads exactly these names (backend/app/routers/deep_learning.py).
NAMES = ("audit", "splits", "baselines", "mlp", "test_metrics", "leakage")


def save_artifact(name: str, payload: Any) -> None:
    if name not in NAMES:
        raise ValueError(f"unknown artifact {name!r}; expected one of {NAMES}")
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    body = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "data": payload}
    (ARTIFACTS / f"{name}.json").write_text(json.dumps(body, indent=2, default=float), encoding="utf-8")
