"""Cells of notebooks/part2_logs.ipynb."""

CELLS = [
"#md # Part 2. The silent cluster\nHDFS_v1 block event sequences. Label convention: **1 = anomaly**, 0 = normal.",

r'''
import sys, json, hashlib
from pathlib import Path
sys.path.insert(0, str(Path.cwd().parent / "src"))

import numpy as np, pandas as pd, matplotlib.pyplot as plt, joblib, sklearn, torch
from torch import nn
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from a2.common import (ROOT, DATA, MODELS, ARTIFACTS, SEED, set_seeds, build_vocab, encode,
                       best_f1_threshold, evaluate)
from a2.train import fit, predict_proba

set_seeds(SEED)
pd.set_option("display.width", 200); pd.set_option("display.max_colwidth", 140)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
print("torch", torch.__version__, "| scikit-learn", sklearn.__version__, "| device", DEVICE, "| seed", SEED)
''',

"#md ## 2.1 Prepare the sequences and split by block",
r'''
traces = pd.read_csv(DATA / "Event_traces.csv", usecols=["BlockId", "Features"])
labels = pd.read_csv(DATA / "anomaly_label.csv")
full = traces.merge(labels, on="BlockId", validate="one_to_one")
full["y"] = (full.pop("Label") == "Anomaly").astype(int)
print(f"blocks after the join: {len(full):,} | anomaly share {full.y.mean():.3%}")

blocks, _ = train_test_split(full, train_size=150_000, stratify=full.y, random_state=SEED)
blocks = blocks.reset_index(drop=True)
blocks["events"] = blocks.pop("Features").str.strip("[]").str.split(",")
length = blocks.events.str.len()
print(f"sample: {len(blocks):,} blocks | anomalies {int(blocks.y.sum()):,} ({blocks.y.mean():.3%})")
print(f"sequence length: median {int(length.median())} | 95th percentile {int(np.percentile(length, 95))} | maximum {int(length.max())}")
print("distinct event IDs:", len({e for s in blocks.events for e in s}))
''',
r'''
train, rest = train_test_split(blocks, train_size=0.70, stratify=blocks.y, random_state=SEED)
val, test = train_test_split(rest, train_size=0.50, stratify=rest.y, random_state=SEED)
assert not set(train.BlockId) & set(test.BlockId) and not set(train.BlockId) & set(val.BlockId)
for name, part in (("train", train), ("val", val), ("test", test)):
    print(f"{name:5s} blocks {len(part):>7,} | anomalies {int(part.y.sum()):>5,} ({part.y.mean():.3%})")

key = lambda s: " ".join(s)
train_sequences = set(train.events.map(key))
unseen = ~test.events.map(key).isin(train_sequences).values
print(f"test blocks: seen sequence {int((~unseen).sum()):,} | unseen sequence {int(unseen.sum()):,}")
print(f"anomalies among unseen: {int(test.y.values[unseen].sum()):,} of {int(test.y.sum()):,}")
print("test split sha256:", hashlib.sha256("\n".join(test.BlockId).encode()).hexdigest()[:16])
''',

"#md ## 2.2 Count baseline",
r'''
vocab = build_vocab(train.events)                        # event IDs of the training split only
def counts(part):
    M = np.zeros((len(part), len(vocab) + 2), dtype=np.float32)
    for i, seq in enumerate(part.events):
        for e in seq:
            M[i, vocab.get(e, 1)] += 1
    return M

lr = LogisticRegression(class_weight="balanced", max_iter=5000, random_state=SEED).fit(counts(train), train.y)
b_val = lr.predict_proba(counts(val))[:, 1]
print(f"count vector size {len(vocab) + 2} | validation PR-AUC {average_precision_score(val.y, b_val):.6f}")
''',

"#md ## 2.3 LSTM\nL is the longest training sequence, so no training block is cut; a longer unseen sequence keeps its first L events.",
r'''%%writefile ../src/a2/seqrnn.py
"""Recurrent block classifier (written by notebooks/part2_logs.ipynb)."""
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence


class SeqRNN(nn.Module):
    def __init__(self, vocab_size: int, emb: int = 16, hidden: int = 64, cell: str = "LSTM"):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, emb, padding_idx=0)
        self.rnn = getattr(nn, cell)(emb, hidden, batch_first=True)     # "LSTM" or "GRU"
        self.out = nn.Linear(hidden, 1)

    def forward(self, x, lengths):
        packed = pack_padded_sequence(self.embedding(x), lengths.cpu(), batch_first=True, enforce_sorted=False)
        _, state = self.rnn(packed)                                      # state at the last real event
        h = state[0] if isinstance(state, tuple) else state
        return self.out(h[-1]).squeeze(1)
''',
r'''
from a2.seqrnn import SeqRNN

MAX_LEN = int(train.events.str.len().max())
tensors = {n: encode(list(p.events), vocab, MAX_LEN) for n, p in (("train", train), ("val", val), ("test", test))}
set_seeds(SEED)
rnn = SeqRNN(len(vocab) + 2).to(DEVICE)
print(rnn)
n_params = sum(p.numel() for p in rnn.parameters() if p.requires_grad)
print(f"L = {MAX_LEN} | trainable parameters: {n_params:,}")
rnn, history, info = fit(rnn, tensors["train"], train.y.values, tensors["val"], val.y.values, seed=SEED)
print(info)
''',
r'''
fig, axes = plt.subplots(1, 2, figsize=(10, 3.4))
axes[0].plot(history.epoch, history.train_loss, "-o"); axes[0].set_title("training loss (weighted BCE)")
axes[1].plot(history.epoch, history.val_PR_AUC, "-o"); axes[1].set_title("validation PR-AUC")
axes[1].axvline(info["best_epoch"], ls=":", color="grey")
for ax in axes: ax.set_xlabel("epoch"); ax.grid(alpha=.3)
plt.tight_layout(); plt.show()
''',
r'''
THR = {"rnn": best_f1_threshold(val.y, predict_proba(rnn, tensors["val"])), "counts": best_f1_threshold(val.y, b_val)}
print("thresholds chosen on validation:", THR)

p_test = predict_proba(rnn, tensors["test"])
b_test = lr.predict_proba(counts(test))[:, 1]
rows = {}
for part, mask in (("all test blocks", np.ones(len(test), bool)), ("unseen sequences", unseen)):
    for name, score, thr in (("LSTM", p_test, THR["rnn"]), ("count LR", b_test, THR["counts"])):
        rows[(part, name)] = evaluate(test.y.values[mask], score[mask], thr)
results = pd.DataFrame(rows).T
display(results)
''',
r'''
# Order test: shuffle the events inside every test sequence. The counts stay the same.
rng = np.random.default_rng(SEED)
shuffled = [list(rng.permutation(s)) for s in test.events]
p_shuf = predict_proba(rnn, encode(shuffled, vocab, MAX_LEN))
order = {}
for part, mask in (("all test blocks", np.ones(len(test), bool)), ("unseen sequences", unseen)):
    order[part] = {"PR-AUC original": average_precision_score(test.y.values[mask], p_test[mask]),
                   "PR-AUC shuffled": average_precision_score(test.y.values[mask], p_shuf[mask])}
    order[part]["change"] = order[part]["PR-AUC shuffled"] - order[part]["PR-AUC original"]
display(pd.DataFrame(order).T)
''',

"#md ## 2.4 Explain three blocks",
r'''
templates = pd.read_csv(DATA / "HDFS.log_templates.csv").set_index("EventId").EventTemplate
scored = test.assign(score=p_test)
detected = scored[(scored.y == 1) & (scored.score >= THR["rnn"])].sample(2, random_state=SEED)
missed = scored[(scored.y == 1) & (scored.score < THR["rnn"])]
missed = missed.sample(min(1, len(missed)), random_state=SEED)
for kind, part in (("DETECTED anomaly", detected), ("MISSED anomaly", missed)):
    for _, b in part.iterrows():
        print(f"\n=== {kind} | {b.BlockId} | score {b.score:.4f} | {len(b.events)} events")
        print(" ".join(b.events))
        for e, n in pd.Series(b.events).value_counts(sort=False).items():
            print(f"  {e:4s} x{n:<3d} {templates[e]}")
''',
r'''
MODELS.mkdir(exist_ok=True); ARTIFACTS.mkdir(exist_ok=True)
torch.save({"state_dict": {k: v.cpu() for k, v in rnn.state_dict().items()}, "vocab": vocab, "max_len": MAX_LEN}, MODELS / "log_rnn.pt")
joblib.dump({"vocab": vocab, "model": lr}, MODELS / "log_counts.joblib", compress=3)
(MODELS / "log_thresholds.json").write_text(json.dumps(THR, indent=2))
test.assign(events=test.events.map(" ".join))[["BlockId", "events", "y"]].to_csv(DATA / "log_test_split.csv", index=False)
(ARTIFACTS / "part2.json").write_text(json.dumps({
    "sample": len(blocks), "anomaly_share": float(blocks.y.mean()), "L": MAX_LEN, "parameters": n_params,
    "unseen_test_blocks": int(unseen.sum()), "seen_test_blocks": int((~unseen).sum()), "rnn": info, "thresholds": THR,
    "history": history.to_dict(orient="records"),
    "test": {f"{p} | {m}": v for (p, m), v in rows.items()}, "order_test": order}, indent=2))
print("saved models/log_* and artifacts/part2.json")
''',
"#md ### Questions (Part 2) and the three blocks\n*To be written by the team.*\n1. In Assignment 1 we removed duplicates. Why do we keep repeated sequences here, and why report unseen sequences separately?\n2. Does your RNN use the order of events? Use the order test to answer.\n3. What would go wrong without pack_padded_sequence?\n4. Two or three sentences for each of the three blocks above.",
]
