"""Compare variants of both baselines on the VALIDATION part. The test rows are removed before anything is trained.

    python tools/compare_variants.py        # from "Deep Learning/midterm", writes results/variants.json

The list of variants and the rule were fixed before the first run:

* TF-IDF with logistic regression: 20,000 / 50,000 / 100,000 fragments, with and without marks for the start and the
  end of the host name. Fragments of 2 to 4 characters and alpha = 0.1 stay as chosen in the notebook.
* MLP: the first 36 characters (now), the last 36 characters, the last 36 characters aligned to the right edge.
  Each one is trained with seeds 42, 43 and 44.
* Rule: in each family the variant with the highest validation PR-AUC (mean of the seeds) replaces the current one only
  if the 95% bootstrap interval of the difference lies above zero. The bootstrap draws whole groups of domains.
"""
import json
import re
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from joblib import Parallel, delayed
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from torch import nn

HERE = Path(__file__).resolve().parents[1]
CSV = next(p for p in (HERE / "data", HERE.parent / "assignment2" / "data") if p.exists()) / "PhiUSIIL_Phishing_URL_Dataset.csv"
SECOND_LEVEL = {"co", "com", "org", "net", "gov", "ac", "edu", "gob", "go", "or", "ne"}
SEEDS = (42, 43, 44)
TFIDF = [(cap, marks) for marks in (False, True) for cap in (20_000, 50_000, 100_000)]
INPUTS = ("first 36", "last 36", "last 36, right-aligned")
CURRENT = {"tfidf": "20,000 fragments", "mlp": "first 36"}


def host_name(url):
    """The same function as in the notebook."""
    url = re.sub(r"^https?://", "", url.strip().lower())
    host = re.split(r"[/?#]", url, maxsplit=1)[0]
    host = host.split("@")[-1].split(":")[0].rstrip(".")
    return re.sub(r"^www\.", "", host)


def registered_domain(host):
    """The same function as in the notebook."""
    if re.fullmatch(r"[0-9.]+", host):
        return host
    labels = host.split(".")
    two_part_ending = len(labels) > 2 and len(labels[-1]) == 2 and labels[-2] in SECOND_LEVEL
    return ".".join(labels[-3:] if two_part_ending else labels[-2:])


def load():
    """Training and validation rows by the saved ids. The ids of the test part are not even read."""
    table = pd.read_csv(CSV, usecols=["URL", "label"], encoding="utf-8-sig")
    parts = []
    for name in ("train", "val"):
        part = table.loc[pd.read_csv(HERE / "splits" / f"{name}_ids.csv").row_id]
        parts.append(pd.DataFrame({"host": part.URL.map(host_name), "y": 1 - part.label}))
    return parts


def tfidf_name(cap, marks):
    return f"{cap:,} fragments" + (", start and end marked" if marks else "")


def run_tfidf(train, val, cap, marks):
    text = (lambda s: "^" + s + "$") if marks else (lambda s: s)
    start = time.perf_counter()
    vectorizer = TfidfVectorizer(analyzer="char", ngram_range=(2, 4), min_df=3, max_features=cap, sublinear_tf=True)
    model = LogisticRegression(alpha=0.1, max_iter=2000).fit(vectorizer.fit_transform(text(train.host)), train.y)
    seconds = time.perf_counter() - start
    score = model.decision_function(vectorizer.transform(text(val.host)))
    return "tfidf", tfidf_name(cap, marks), 42, score, {"fragments": len(vectorizer.vocabulary_), "seconds": seconds}


def encode(hosts, chars, max_len, which):
    X = np.zeros((len(hosts), max_len), dtype=np.int64)
    for row, host in enumerate(hosts):
        cut = host[:max_len] if which == "first 36" else host[-max_len:]
        ids = [chars.get(c, 1) for c in cut]
        if which.endswith("right-aligned"):
            X[row, max_len - len(ids):] = ids
        else:
            X[row, :len(ids)] = ids
    return torch.from_numpy(X)


class MLP(nn.Module):
    """The same network as in the notebook."""

    def __init__(self, n_chars, max_len, emb=16, hidden=128):
        super().__init__()
        self.embedding = nn.Embedding(n_chars, emb, padding_idx=0)
        self.hidden = nn.Linear(max_len * emb, hidden)
        self.dropout = nn.Dropout(0.3)
        self.out = nn.Linear(hidden, 1)

    def forward(self, x):
        h = self.dropout(torch.relu(self.hidden(self.embedding(x).flatten(1))))
        return self.out(h).squeeze(1)


def run_mlp(train, val, which, seed):
    torch.use_deterministic_algorithms(True)
    torch.set_num_threads(4)
    chars = {c: i for i, c in enumerate(sorted(set("".join(train.host))), start=2)}
    max_len = int(np.percentile(train.host.str.len(), 95))
    assert max_len == 36
    torch.manual_seed(seed)
    mlp = MLP(len(chars) + 2, max_len)
    optimizer, loss_fn = torch.optim.Adam(mlp.parameters(), lr=1e-3), nn.BCEWithLogitsLoss()
    X, y = encode(train.host, chars, max_len, which), torch.tensor(train.y.to_numpy(), dtype=torch.float32)
    X_val = encode(val.host, chars, max_len, which)
    best_ap, best_epoch, best_score = 0.0, 0, None
    for epoch in range(1, 31):
        mlp.train()
        for rows in torch.randperm(len(X)).split(512):
            optimizer.zero_grad()
            loss_fn(mlp(X[rows]), y[rows]).backward()
            optimizer.step()
        mlp.eval()
        with torch.no_grad():
            score = torch.sigmoid(mlp(X_val)).numpy()
        ap = average_precision_score(val.y, score)
        if ap > best_ap:
            best_ap, best_epoch, best_score = ap, epoch, score
        elif epoch - best_epoch == 2:
            break
    return "mlp", which, seed, best_score, {"best epoch": best_epoch}


def weighted_ap(y, score):
    """Average precision as a function of row weights; the same value as scikit-learn, but sorted only once."""
    score = score.astype(np.float64)                                  # scikit-learn rounds the sums of float32 scores
    order = np.argsort(-score, kind="stable")
    y, last = y[order], np.r_[np.diff(score[order]) != 0, True]      # equal scores share one threshold

    def ap(weights):
        w = weights[order]
        tp, seen = np.cumsum(w * y)[last], np.cumsum(w)[last]
        keep = seen > 0
        tp, seen = tp[keep], seen[keep]
        return float(np.sum(np.diff(np.r_[0.0, tp]) * tp / seen) / tp[-1])

    assert abs(ap(np.ones(len(y))) - average_precision_score(y, score[order])) < 1e-9
    return ap


def main():
    train, val = load()
    assert (len(train), len(val)) == (156_453, 31_291)
    assert not pd.concat([train, val]).host.str.contains(r"[\^$]").any()      # the marks are not used in host names
    jobs = [delayed(run_mlp)(train, val, which, seed) for which in INPUTS for seed in SEEDS]
    jobs += [delayed(run_tfidf)(train, val, *variant) for variant in TFIDF]
    runs = Parallel(n_jobs=6)(jobs)          # 6 processes with 4 threads each

    y = val.y.to_numpy()
    groups = pd.factorize(val.host.map(registered_domain).str.replace(r"\d+", "0", regex=True))[0]
    rng = np.random.default_rng(42)
    draws = [np.bincount(rng.integers(0, groups.max() + 1, groups.max() + 1), minlength=groups.max() + 1)[groups]
             for _ in range(1000)]
    ap = {(family, name, seed): weighted_ap(y, score) for family, name, seed, score, _ in runs}
    ones = np.ones(len(y))
    report = {"validation rows": len(val), "bootstrap": "1,000 draws of whole domain groups, seed 42", "variants": [], "chosen": {}}
    for family in ("tfidf", "mlp"):
        names = list(dict.fromkeys(name for f, name, *_ in runs if f == family))
        mean_ap = lambda name, w: np.mean([f(w) for (fam, n, _), f in ap.items() if fam == family and n == name])
        current = np.array([mean_ap(CURRENT[family], w) for w in draws])
        rows = []
        for name in names:
            diff = np.array([mean_ap(name, w) for w in draws]) - current
            low, high = np.percentile(diff, [2.5, 97.5])
            rows.append({"family": family, "variant": name, "validation PR-AUC": mean_ap(name, ones),
                         "by seed": {s: f(ones) for (fam, n, s), f in ap.items() if fam == family and n == name},
                         "difference": mean_ap(name, ones) - mean_ap(CURRENT[family], ones), "low": low, "high": high,
                         "details": [d for f, n, _, _, d in runs if f == family and n == name]})
        best = max(rows, key=lambda r: r["validation PR-AUC"])
        report["chosen"][family] = best["variant"] if best["low"] > 0 else CURRENT[family]
        report["variants"] += rows
    (HERE / "results" / "variants.json").write_text(json.dumps(report, indent=2, default=float), encoding="utf-8")
    for r in report["variants"]:
        print(f"{r['family']:6s}{r['variant']:40s}{r['validation PR-AUC']:.4f}  {r['difference']:+.4f} [{r['low']:+.4f}, {r['high']:+.4f}]  "
              f"{[round(v, 4) for v in r['by seed'].values()]}")
    print("chosen:", report["chosen"])


if __name__ == "__main__":
    main()
