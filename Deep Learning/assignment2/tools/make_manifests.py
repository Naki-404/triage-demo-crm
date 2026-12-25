"""Save which rows and blocks are in train, val and test, and check them against the executed notebooks.

    python tools/make_manifests.py

Repeats the split code of parts 1 and 2 (seed 42), trains nothing. Writes artifacts/split_manifest.npz (ids) and
artifacts/split_manifest.json (sizes, SHA-256 of the ids and of the dataset files). No dataset text is stored.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.model_selection import GroupShuffleSplit, train_test_split

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from a2.common import ARTIFACTS, DATA, SEED  # noqa: E402  (needs the path set above)


def printed_hash(notebook: str) -> str:
    """The 'test split sha256' that the executed notebook printed."""
    nb = json.loads((ROOT / "notebooks" / notebook).read_text(encoding="utf-8"))
    text = "".join("".join(o.get("text", [])) for c in nb["cells"] for o in c.get("outputs", []))
    return re.search(r"test split sha256: ([0-9a-f]+)", text).group(1)


def file_sha(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def text_sha(values) -> str:
    return hashlib.sha256("\n".join(values).encode()).hexdigest()


# Part 1: the id is the row number in the CSV
urls = pd.read_csv(DATA / "PhiUSIIL_Phishing_URL_Dataset.csv", usecols=["URL", "Domain", "label"], encoding="utf-8-sig")
tr, rest = next(GroupShuffleSplit(n_splits=1, train_size=0.70, random_state=SEED).split(urls, groups=urls.Domain))
va, te = next(GroupShuffleSplit(n_splits=1, train_size=0.50, random_state=SEED)
              .split(urls.iloc[rest], groups=urls.Domain.iloc[rest]))
url_ids = {"train": tr, "val": rest[va], "test": rest[te]}
domains = {k: set(urls.Domain.iloc[v]) for k, v in url_ids.items()}
assert not (domains["train"] & domains["val"] or domains["train"] & domains["test"] or domains["val"] & domains["test"])
assert text_sha(urls.URL.iloc[url_ids["test"]]).startswith(printed_hash("part1_phishing.ipynb"))

# Part 2: the id is the number in the BlockId
full = pd.read_csv(DATA / "Event_traces.csv", usecols=["BlockId"]).merge(
    pd.read_csv(DATA / "anomaly_label.csv"), on="BlockId", validate="one_to_one")
full["y"] = (full.pop("Label") == "Anomaly").astype(int)
blocks = train_test_split(full, train_size=150_000, stratify=full.y, random_state=SEED)[0].reset_index(drop=True)
b_train, b_rest = train_test_split(blocks, train_size=0.70, stratify=blocks.y, random_state=SEED)
b_val, b_test = train_test_split(b_rest, train_size=0.50, stratify=b_rest.y, random_state=SEED)
assert text_sha(b_test.BlockId).startswith(printed_hash("part2_logs.ipynb"))
block_ids = {k: v.BlockId.str.removeprefix("blk_").astype("int64").to_numpy()
             for k, v in (("train", b_train), ("val", b_val), ("test", b_test))}

ids = {f"{part}_{k}": np.asarray(v, dtype=np.int64)
       for part, d in (("url", url_ids), ("log", block_ids)) for k, v in d.items()}
np.savez_compressed(ARTIFACTS / "split_manifest.npz", **ids)
(ARTIFACTS / "split_manifest.json").write_text(json.dumps({
    "seed": SEED, "url_id": "row number in the PhiUSIIL CSV, from 0", "log_id": "number after blk_ in BlockId",
    "url_split": "GroupShuffleSplit by Domain, 70/15/15", "log_split": "stratified sample of 150,000 blocks, then 70/15/15 by block",
    "sizes": {k: len(v) for k, v in ids.items()},
    "ids_sha256": {k: hashlib.sha256(v.astype("<i8").tobytes()).hexdigest() for k, v in ids.items()},
    "files_sha256": {n: file_sha(DATA / n) for n in ("PhiUSIIL_Phishing_URL_Dataset.csv", "Event_traces.csv",
                                                      "anomaly_label.csv", "HDFS.log_templates.csv")},
    "versions": {"scikit-learn": sklearn.__version__, "pandas": pd.__version__, "numpy": np.__version__},
}, indent=2), encoding="utf-8")
print("both test splits match the hashes printed by the notebooks")
print({k: len(v) for k, v in ids.items()})
