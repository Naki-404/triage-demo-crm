"""Paths, seed, encoding and metrics shared by the three notebooks and predict.py."""
from __future__ import annotations

import os
import random
from pathlib import Path

os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")  # deterministic cuBLAS on a GPU

import numpy as np
import torch
from sklearn.metrics import average_precision_score, confusion_matrix, precision_recall_curve

ROOT = Path(__file__).resolve().parents[2]  # .../assignment2
DATA, MODELS, ARTIFACTS = ROOT / "data", ROOT / "models", ROOT / "artifacts"
SEED = 42
PAD, UNK = 0, 1


def set_seeds(seed: int = SEED) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.use_deterministic_algorithms(True)


def build_vocab(sequences) -> dict:
    """Token -> index, from the TRAINING split only. 0 is padding, 1 is unknown."""
    tokens = sorted({t for s in sequences for t in s})
    return {t: i for i, t in enumerate(tokens, start=2)}


def encode(sequences, vocab: dict, max_len: int):
    """Index matrix (n, max_len), padded with 0 and cut after max_len, plus the true lengths."""
    X = np.zeros((len(sequences), max_len), dtype=np.int64)
    lengths = np.ones(len(sequences), dtype=np.int64)
    for i, seq in enumerate(sequences):
        ids = [vocab.get(t, UNK) for t in seq[:max_len]]
        X[i, :len(ids)] = ids
        lengths[i] = max(len(ids), 1)
    return torch.from_numpy(X), torch.from_numpy(lengths)


def normalise_url(url: str) -> str:
    """The format check of step 1.2."""
    u = url.lower()
    for prefix in ("http://", "https://"):
        u = u.removeprefix(prefix)
    return u.removeprefix("www.").rstrip("/")


def best_f1_threshold(y, score) -> float:
    """The threshold with maximum F1. Call it on the validation split only."""
    precision, recall, thresholds = precision_recall_curve(y, score)
    f1 = 2 * precision * recall / np.maximum(precision + recall, 1e-12)
    return float(thresholds[int(np.argmax(f1[:-1]))])


def evaluate(y, score, threshold: float) -> dict:
    tn, fp, fn, tp = confusion_matrix(y, np.asarray(score) >= threshold, labels=[0, 1]).ravel()
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    return {"PR-AUC": float(average_precision_score(y, score)),
            "F1": float(2 * precision * recall / (precision + recall)) if precision + recall else 0.0,
            "precision": float(precision), "recall": float(recall),
            "FPR": float(fp / (fp + tn)) if fp + tn else 0.0,
            "TN": int(tn), "FP": int(fp), "FN": int(fn), "TP": int(tp)}
