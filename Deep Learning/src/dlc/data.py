"""Loading the raw CIC-IDS2017 CSV files (same logic as notebook 01)."""
from __future__ import annotations

from collections import Counter

import pandas as pd

import numpy as np

from .config import DATA_DIR, ROOT

PROCESSED = ROOT / "data" / "processed"
MODELS = ROOT / "data" / "models"  # trained models; large, not in git


def load_split(name: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Processed arrays written by notebook 02: (X, y, original attack label) for 'train', 'val' or 'test'."""
    if name not in ("train", "val", "test"):
        raise ValueError(name)
    return (np.load(PROCESSED / f"X_{name}.npy"), np.load(PROCESSED / f"y_{name}.npy"),
            np.load(PROCESSED / f"label_{name}.npy"))

FILES = {  # file -> short day name used in the `day` column; the order defines the global row id
    "Monday-WorkingHours.pcap_ISCX.csv": "Mon",
    "Tuesday-WorkingHours.pcap_ISCX.csv": "Tue",
    "Wednesday-workingHours.pcap_ISCX.csv": "Wed",
    "Thursday-WorkingHours-Morning-WebAttacks.pcap_ISCX.csv": "Thu-AM",
    "Thursday-WorkingHours-Afternoon-Infilteration.pcap_ISCX.csv": "Thu-PM",
    "Friday-WorkingHours-Morning.pcap_ISCX.csv": "Fri-AM",
    "Friday-WorkingHours-Afternoon-PortScan.pcap_ISCX.csv": "Fri-PM-PortScan",
    "Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv": "Fri-PM-DDoS",
}


def clean_names(raw) -> list[str]:
    """Strip spaces; the second `Fwd Header Length` becomes `Fwd Header Length.1`."""
    names, seen = [], Counter()
    for c in raw:
        c = c.strip()
        seen[c] += 1
        names.append(c if seen[c] == 1 else f"{c}.{seen[c] - 1}")
    return names


def _load_file(path, day: str) -> pd.DataFrame:
    raw = pd.read_csv(path, nrows=0, encoding="utf-8").columns
    names = clean_names(raw)
    dtypes = {i: ("object" if n == "Label" else "float32") for i, n in enumerate(names)}
    df = pd.read_csv(path, header=0, names=names, dtype=dtypes, encoding="utf-8", low_memory=False)
    df.insert(0, "day", day)
    return df


def load_raw() -> pd.DataFrame:
    """All eight files concatenated. The index is the global row id (0 .. n-1) and is stable between runs."""
    df = pd.concat([_load_file(DATA_DIR / f, d) for f, d in FILES.items()], ignore_index=True)
    df["day"] = df["day"].astype("category")
    return df.rename(columns={"Label": "label_raw"})
