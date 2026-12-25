"""A deterministic anomaly scorer over hand-set baseline statistics (NOT a trained model).

The model file (see `models/request_anomaly_v1.json`) lists, per feature, a baseline mean, a scale and a weight.
For a vector x:

    z_i   = min(z_cap, max(0, (x_i - mean_i) / scale_i))     only deviations above the baseline count
    d2    = sum(weight_i * z_i ** 2)
    score = 1 - exp(-d2 / squash_scale)                      0..1, monotone in d2
    band  = high if score >= bands.high, medium if score >= bands.medium, else low

`top_features` are the features with the largest share of d2 (weight_i * z_i ** 2 / d2), largest first.
A trained local model replaces this file later; it must keep `RequestFeatures` and the feature list in
`features.py`, or bump `FEATURE_VERSION`.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .contract import Band, FeatureContribution
from .errors import ModelUnavailable, SchemaMismatch
from .features import FEATURE_NAMES, FEATURE_VERSION

Positive = Annotated[float, Field(gt=0)]
Fraction = Annotated[float, Field(gt=0, lt=1)]


class FeatureBaseline(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    name: Annotated[str, Field(min_length=1, max_length=64)]
    mean: float
    scale: Positive
    weight: Annotated[float, Field(ge=0)]


class Bands(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    medium: Fraction
    high: Fraction

    @model_validator(mode="after")
    def _ordered(self) -> Bands:
        if self.medium >= self.high:
            raise ValueError("bands.medium must be below bands.high")
        return self


class ModelSpec(BaseModel):
    """The model file. Unknown keys are refused so a typo cannot silently drop a setting."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, protected_namespaces=())

    model_id: Annotated[str, Field(min_length=1, max_length=64)]
    version: Annotated[str, Field(min_length=1, max_length=32)]
    kind: Literal["weighted_zscore"]
    trained: bool
    description: str = ""
    feature_version: str
    z_cap: Positive
    squash_scale: Positive
    bands: Bands
    top_k: Annotated[int, Field(ge=1, le=20)] = 3
    features: Annotated[list[FeatureBaseline], Field(min_length=1)]


@dataclass(frozen=True, slots=True)
class Scored:
    score: float
    band: Band
    top_features: list[FeatureContribution]


class StubModel:
    def __init__(self, spec: ModelSpec) -> None:
        self.spec = spec
        self.model_id = spec.model_id
        self.version = spec.version
        self._baselines = tuple(spec.features)

    def score(self, vector: list[float]) -> Scored:
        if len(vector) != len(self._baselines):
            raise SchemaMismatch(f"vector has {len(vector)} values, model expects {len(self._baselines)}")
        cap = self.spec.z_cap
        parts: list[tuple[str, float]] = []
        for value, base in zip(vector, self._baselines, strict=True):
            z = min(cap, max(0.0, (value - base.mean) / base.scale))
            parts.append((base.name, base.weight * z * z))
        d2 = sum(part for _, part in parts)
        score = 1.0 - math.exp(-d2 / self.spec.squash_scale)
        bands = self.spec.bands
        band: Band = "high" if score >= bands.high else "medium" if score >= bands.medium else "low"
        top: list[FeatureContribution] = []
        if d2 > 0:
            ranked = sorted((p for p in parts if p[1] > 0), key=lambda p: p[1], reverse=True)
            top = [FeatureContribution(name=name, contribution=round(part / d2, 4)) for name, part in ranked[: self.spec.top_k]]
        return Scored(score=round(score, 6), band=band, top_features=top)


def load_model(path: Path) -> StubModel:
    """Read and check a model file. Raises ModelUnavailable (cannot use the file) or SchemaMismatch (wrong features)."""
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError as exc:
        raise ModelUnavailable(f"model file {path.name} not found") from exc
    except OSError as exc:
        raise ModelUnavailable(f"model file {path.name} unreadable ({type(exc).__name__})") from exc
    except UnicodeDecodeError as exc:
        raise ModelUnavailable(f"model file {path.name} is not UTF-8 text") from exc
    try:
        raw = json.loads(text)
    except ValueError as exc:
        raise ModelUnavailable(f"model file {path.name} is not valid JSON") from exc
    try:
        spec = ModelSpec.model_validate(raw)
    except ValidationError as exc:
        fields = ", ".join(".".join(str(p) for p in err["loc"]) or "<root>" for err in exc.errors()[:5])
        raise ModelUnavailable(f"model file {path.name} is not a valid model description ({fields})") from exc
    names = tuple(f.name for f in spec.features)
    if spec.feature_version != FEATURE_VERSION or names != FEATURE_NAMES:
        missing = sorted(set(FEATURE_NAMES) - set(names))
        extra = sorted(set(names) - set(FEATURE_NAMES))
        raise SchemaMismatch(
            f"model {spec.model_id} {spec.version} expects {spec.feature_version} {list(names)}, code produces "
            f"{FEATURE_VERSION}; missing={missing} extra={extra}"
        )
    return StubModel(spec)
