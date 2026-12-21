"""Paths and seeds. Every notebook imports them from here so that nothing is hardcoded twice."""
from __future__ import annotations

import os
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # .../Deep Learning
DATA_DIR = ROOT / "data" / "MachineLearningCSV" / "MachineLearningCVE"
ARTIFACTS = ROOT / "artifacts"

SEED = 42
MLP_SEEDS = (42, 43, 44)  # Task 4: at least three seeds


def set_seeds(seed: int = SEED) -> None:
    """Fix NumPy, Python, scikit-learn (via random_state arguments) and PyTorch seeds."""
    random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)
    import numpy as np

    np.random.seed(seed)
    try:
        import torch

        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)
    except ImportError:
        pass
