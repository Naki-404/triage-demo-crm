"""Read-only view of the Deep Learning assignment results for the CRM tab.

The notebooks in `Deep Learning/` write small JSON files into `Deep Learning/artifacts/` (assignment 1) and
`Deep Learning/assignment2/artifacts/` (assignment 2); `Deep Learning/midterm/tools/export_web.py` writes those of the
midterm into `Deep Learning/artifacts/midterm/`. This router returns the whitelisted ones as they are; it never reads
anything else.

Every artifact comes back as its JSON object or `null`. The three reasons for `null` are told apart in the log:
- the file does not exist: the task has not been run yet, nothing is logged;
- the file is not valid JSON or its top level is not an object: `assignments.artifact_unreadable` at warning;
- the file exists but cannot be read (OSError): the same action at error.
The response stays 200 in every case, so the ECS line carries `log.level` explicitly (it follows the status otherwise).
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request

from ..auth import require_roles
from ..config import settings
from ..models import User, UserRole
from ..observe import emit

logger = logging.getLogger("crm.assignments")

router = APIRouter(prefix="/api/deep-learning", tags=["deep-learning"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)

# A source checkout keeps them next to backend/; the Docker image gets them mounted (DL_ARTIFACT_DIR)
ARTIFACT_DIR = (
    Path(settings.DL_ARTIFACT_DIR)
    if settings.DL_ARTIFACT_DIR
    else Path(__file__).resolve().parents[3] / "Deep Learning" / "artifacts"
)
# One file per task; names are fixed so that no request can choose a path.
ARTIFACT_NAMES = ("audit", "splits", "baselines", "mlp", "test_metrics", "leakage")
A2_ARTIFACT_DIR = (
    Path(settings.DL2_ARTIFACT_DIR)
    if settings.DL2_ARTIFACT_DIR
    else Path(__file__).resolve().parents[3] / "Deep Learning" / "assignment2" / "artifacts"
)
A2_ARTIFACT_NAMES = ("part1", "part2")
# weights of the two networks (tools/export_web_models.py); the page runs them in the browser
A2_MODEL_NAMES = ("web_models",)
# A subfolder of the first one, so the servers need no further mount
MIDTERM_DIR = ARTIFACT_DIR / "midterm"
MIDTERM_NAMES = ("results",)
MIDTERM_MODEL_NAMES = ("models",)


@dataclass(frozen=True, slots=True)
class ArtifactProblem:
    name: str
    reason: str
    level: str  # "warning" (bad content) or "error" (the file system refused)


def _load(directory: Path, name: str) -> tuple[dict[str, Any] | None, ArtifactProblem | None]:
    """The artifact as a JSON object, or None with the problem that made it unreadable (None for "not run yet")."""
    path = directory / f"{name}.json"
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None, None
    except OSError as exc:
        logger.warning("cannot read artifact %s", name, exc_info=True)
        return None, ArtifactProblem(name, f"read failed ({type(exc).__name__})", "error")
    except UnicodeDecodeError:
        return None, ArtifactProblem(name, "not UTF-8 text", "warning")
    try:
        data = json.loads(text)
    except ValueError:
        return None, ArtifactProblem(name, "invalid JSON", "warning")
    if not isinstance(data, dict):
        return None, ArtifactProblem(name, f"top level is {type(data).__name__}, expected an object", "warning")
    return data, None


def _report(problems: list[ArtifactProblem], request: Request) -> None:
    """One event per request: the ECS line belongs to the request, so several artifacts share it."""
    level = "error" if any(p.level == "error" for p in problems) else "warning"
    emit(
        "assignments.artifact_unreadable",
        level,
        "unreadable assignment artifact: " + "; ".join(f"{p.name}: {p.reason}" for p in problems),
        request,
        artifact=",".join(p.name for p in problems),
        **{"log.level": level},
    )


def _collect(directory: Path, names: tuple[str, ...], request: Request) -> dict[str, Any]:
    body: dict[str, Any] = {}
    problems: list[ArtifactProblem] = []
    for name in names:
        data, problem = _load(directory, name)
        body[name] = data
        if problem is not None:
            problems.append(problem)
    if problems:
        _report(problems, request)
    return body


@router.get("/results")
def results(request: Request, user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return _collect(ARTIFACT_DIR, ARTIFACT_NAMES, request)


@router.get("/assignment-2")
def assignment_2(request: Request, user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return _collect(A2_ARTIFACT_DIR, A2_ARTIFACT_NAMES, request)


@router.get("/assignment-2/models")
def assignment_2_models(request: Request, user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return _collect(A2_ARTIFACT_DIR, A2_MODEL_NAMES, request)


@router.get("/midterm")
def midterm(request: Request, user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return _collect(MIDTERM_DIR, MIDTERM_NAMES, request)


@router.get("/midterm/models")
def midterm_models(request: Request, user: User = Depends(ANY_ROLE)) -> dict[str, Any]:
    return _collect(MIDTERM_DIR, MIDTERM_MODEL_NAMES, request)
