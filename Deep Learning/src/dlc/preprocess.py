"""Cleaning that needs no data statistics (stateless) and the preprocessing pipeline that does (fit on train only)."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.feature_selection import VarianceThreshold
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler

# Columns that are exact copies of another column (found in the audit, notebook 01). The first name of each group stays.
COPY_COLUMNS = [
    "Fwd Header Length.1",
    "Subflow Fwd Packets", "Subflow Bwd Packets",
    "Avg Fwd Segment Size", "Avg Bwd Segment Size",
    "SYN Flag Count", "CWE Flag Count",
]
PORT_COLUMN = "Destination Port"
SENTINEL_COLUMNS = ["Init_Win_bytes_forward", "Init_Win_bytes_backward"]  # -1 means "no TCP window observed"
BENIGN = "BENIGN"


def fix_label(s: str) -> str:
    """'Web Attack � Brute Force' -> 'Web Attack - Brute Force' (the lost dash is written back by hand)."""
    return s.replace("�", "-")


def stateless_clean(df: pd.DataFrame, drop_port: bool = True) -> pd.DataFrame:
    """Everything here is a fixed rule: no number is estimated from the data, so it is safe before the split.

    * drop copy columns (and Destination Port),
    * repair the label strings, keep the original attack label and a binary target,
    * add a flag for the -1 sentinel of Init_Win_bytes_*, then clip every negative value at 0.
    """
    drop = [c for c in COPY_COLUMNS + ([PORT_COLUMN] if drop_port else []) if c in df.columns]
    out = df.drop(columns=drop)
    out["label"] = out.pop("label_raw").map(fix_label).astype("category")
    out["y"] = (out["label"] != BENIGN).astype("int8")
    feats = [c for c in out.columns if c not in ("day", "label", "y")]
    for c in SENTINEL_COLUMNS:
        out[f"{c}_missing"] = (out[c] < 0).astype("float32")
    feats = feats + [f"{c}_missing" for c in SENTINEL_COLUMNS]
    out[feats] = out[feats].clip(lower=0)  # NaN stays NaN
    return out


def feature_columns(df: pd.DataFrame) -> list[str]:
    return [c for c in df.columns if c not in ("day", "label", "y")]


def _inf_to_nan(X):
    X = np.asarray(X, dtype=np.float32)
    return np.where(np.isfinite(X), X, np.float32(np.nan))


def build_pipeline() -> Pipeline:
    """Every step with a `fit` learns from the training set only (call .fit on train, .transform on val/test)."""
    return Pipeline([
        ("inf_to_nan", FunctionTransformer(_inf_to_nan)),                 # stateless
        ("impute", SimpleImputer(strategy="median")),                     # learns the medians
        ("log1p", FunctionTransformer(np.log1p)),                         # stateless (values are >= 0 after clipping)
        ("drop_constant", VarianceThreshold(threshold=0.0)),              # learns which columns are constant
        ("scale", StandardScaler()),                                      # learns mean and std
    ])
