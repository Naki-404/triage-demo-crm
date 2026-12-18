"""Read-only view of the Deep Learning assignment results for the CRM tab.

The notebooks in `Deep Learning/` write small JSON files into `Deep Learning/artifacts/`.
This router returns the whitelisted ones as they are; it never reads anything else.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends

from ..auth import require_roles
from ..models import User, UserRole

router = APIRouter(prefix="/api/deep-learning", tags=["deep-learning"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)

ARTIFACT_DIR = Path(__file__).resolve().parents[3] / "Deep Learning" / "artifacts"
# One file per task; names are fixed so that no request can choose a path.
ARTIFACT_NAMES = ("audit", "splits", "baselines", "mlp", "test_metrics", "leakage")


def _load(name: str) -> Any | None:
    path = ARTIFACT_DIR / f"{name}.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


@router.get("/results")
def results(user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return {name: _load(name) for name in ARTIFACT_NAMES}
