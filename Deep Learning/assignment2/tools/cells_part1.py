"""Cells of notebooks/part1_phishing.ipynb."""

CELLS = [
"#md # Part 1. The phishing wave\nLabel convention everywhere: **1 = phishing**, 0 = legitimate. URLs are treated as strings only; none is opened or resolved.",

r'''
import sys, json, time, hashlib
from pathlib import Path
sys.path.insert(0, str(Path.cwd().parent / "src"))

import numpy as np, pandas as pd, matplotlib.pyplot as plt, joblib, sklearn, torch
from torch import nn
from sklearn.model_selection import GroupShuffleSplit
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, ConfusionMatrixDisplay
from a2.common import (ROOT, DATA, MODELS, ARTIFACTS, SEED, set_seeds, build_vocab, encode,
                       normalise_url, best_f1_threshold, evaluate)

set_seeds(SEED)
pd.set_option("display.width", 200); pd.set_option("display.max_colwidth", 120)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
print("torch", torch.__version__, "| scikit-learn", sklearn.__version__, "| device", DEVICE, "| seed", SEED)
''',

"#md ## 1.1 Explore the URLs and find the shortcut",
r'''
df = pd.read_csv(DATA / "PhiUSIIL_Phishing_URL_Dataset.csv", usecols=["URL", "Domain", "label"], encoding="utf-8-sig")
df["y"] = 1 - df.pop("label")          # in the file 1 means legitimate: invert it
print(f"rows: {len(df):,} | unique domains: {df.Domain.nunique():,} | duplicated URL strings: {df.URL.duplicated().sum()}")
print(df.y.map({1: "phishing (1)", 0: "legitimate (0)"}).value_counts().to_string())
print(f"phishing share: {df.y.mean():.2%}")
''',
r'''
low = df.URL.str.lower()
traits = pd.DataFrame({
    "length (median)": df.URL.str.len(),
    "starts with https://": low.str.startswith("https://"),
    "contains www.": low.str.contains("www.", regex=False),
    "has a path or query": low.str.replace(r"^https?://", "", regex=True).str.rstrip("/").str.contains(r"[/?]"),
    "starts with https://www.": low.str.startswith("https://www."),
})
table = traits.groupby(df.y).agg({c: ("median" if "median" in c else "mean") for c in traits}).T
table.columns = ["legitimate", "phishing"]
display(table.round(4))

fig, ax = plt.subplots(figsize=(8, 3.5))
for y, name in ((0, "legitimate"), (1, "phishing")):
    ax.hist(df.URL.str.len()[df.y == y].clip(upper=150), bins=75, alpha=0.6, label=name)
ax.set_xlabel("URL length (clipped at 150)"); ax.set_ylabel("URLs"); ax.legend(); plt.tight_layout(); plt.show()

rule = (~low.str.startswith("https://www.")).astype(int)
print(f"one rule 'does not start with https://www. => phishing': accuracy {(rule == df.y).mean():.4%}")
''',

"#md ## 1.2 Split by domain and build the baseline",
r'''
outer = GroupShuffleSplit(n_splits=1, train_size=0.70, random_state=SEED)
tr_idx, rest_idx = next(outer.split(df, df.y, groups=df.Domain))
inner = GroupShuffleSplit(n_splits=1, train_size=0.50, random_state=SEED)
va_rel, te_rel = next(inner.split(df.iloc[rest_idx], groups=df.Domain.iloc[rest_idx]))
train, val, test = df.iloc[tr_idx], df.iloc[rest_idx[va_rel]], df.iloc[rest_idx[te_rel]]

for name, part in (("train", train), ("val", val), ("test", test)):
    print(f"{name:5s} rows {len(part):>7,} | domains {part.Domain.nunique():>7,} | phishing share {part.y.mean():.2%}")
doms = {n: set(p.Domain) for n, p in (("train", train), ("val", val), ("test", test))}
print("shared domains  train&val:", len(doms["train"] & doms["val"]),
      "| train&test:", len(doms["train"] & doms["test"]), "| val&test:", len(doms["val"] & doms["test"]))
assert not (doms["train"] & doms["val"]) and not (doms["train"] & doms["test"]) and not (doms["val"] & doms["test"])
print("test split sha256:", hashlib.sha256("\n".join(test.URL).encode()).hexdigest()[:16])
''',
r'''
def fit_tfidf(texts_tr, y_tr, C):
    vec = TfidfVectorizer(analyzer="char", ngram_range=(3, 5), lowercase=False, min_df=3,
                          max_features=200_000, sublinear_tf=True, dtype=np.float32)
    Xtr = vec.fit_transform(texts_tr)                       # fitted on the training split only
    clf = LogisticRegression(alpha=1.0 / C, class_weight="balanced", max_iter=2000, random_state=SEED)  # alpha = 1/C
    clf.fit(Xtr, y_tr)
    return vec, clf

rows, fitted = [], {}
for C in (0.1, 1, 10):
    t0 = time.time()
    vec, clf = fit_tfidf(train.URL, train.y, C)
    fitted[C] = (vec, clf)
    rows.append({"C": C, "val PR-AUC": average_precision_score(val.y, clf.decision_function(vec.transform(val.URL))),
                 "fit, s": round(time.time() - t0, 1)})
grid = pd.DataFrame(rows); display(grid)
BEST_C = float(grid.loc[grid["val PR-AUC"].idxmax(), "C"])
tfidf_vec, tfidf_clf = fitted[BEST_C]
print("chosen C:", BEST_C)
''',
r'''
# Format check: the same baseline on normalised URLs, retrained once. Validation only.
n_train, n_val = train.URL.map(normalise_url), val.URL.map(normalise_url)
vec_n, clf_n = fit_tfidf(n_train, train.y, BEST_C)
raw_ap = float(grid["val PR-AUC"].max())
norm_ap = average_precision_score(val.y, clf_n.decision_function(vec_n.transform(n_val)))
print(f"validation PR-AUC  raw URLs {raw_ap:.6f} | normalised URLs {norm_ap:.6f} | drop {raw_ap - norm_ap:.6f}")
''',

"#md ## 1.3 Character-level CNN",
r'''
vocab = build_vocab(train.URL)                                   # characters of the training split only
MAX_LEN = int(np.percentile(train.URL.str.len(), 95))
print("vocabulary size V (with padding and unknown):", len(vocab) + 2, "| L = 95th percentile of train lengths:", MAX_LEN)
Xtr, _ = encode(list(train.URL), vocab, MAX_LEN)
Xva, _ = encode(list(val.URL), vocab, MAX_LEN)
''',
r'''%%writefile ../src/a2/urlcnn.py
"""Character-level CNN (written by notebooks/part1_phishing.ipynb)."""
from torch import nn


class CharCNN(nn.Module):
    def __init__(self, vocab_size: int, emb: int = 32, filters: int = 128, kernel: int = 5, dropout: float = 0.3):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, emb, padding_idx=0)
        self.conv = nn.Conv1d(emb, filters, kernel)
        self.dropout = nn.Dropout(dropout)
        self.out = nn.Linear(filters, 1)

    def forward(self, x):                                   # x: (batch, L) character indices
        h = self.embedding(x).transpose(1, 2)               # (batch, emb, L)
        h = self.conv(h).relu().amax(dim=2)                 # global max pooling: (batch, filters)
        return self.out(self.dropout(h)).squeeze(1)         # one logit per URL
''',
r'''%%writefile ../src/a2/train.py
"""Training loop shared by the CNN and the recurrent model (written by notebooks/part1_phishing.ipynb)."""
import copy
import time

import numpy as np
import pandas as pd
import torch
from torch import nn
from sklearn.metrics import average_precision_score


@torch.no_grad()
def predict_proba(model, inputs, batch_size: int = 2048) -> np.ndarray:
    """Scores in [0, 1]. `inputs` is a tuple of tensors passed to model(*batch); lengths stay on the CPU."""
    model.eval()
    device = next(model.parameters()).device
    out = []
    for i in range(0, len(inputs[0]), batch_size):
        batch = [inputs[0][i:i + batch_size].to(device)] + [t[i:i + batch_size] for t in inputs[1:]]
        out.append(torch.sigmoid(model(*batch).double()).cpu())
    return torch.cat(out).numpy()


def fit(model, train_inputs, y_train, val_inputs, y_val, *, lr=1e-3, batch_size=256, max_epochs=10,
        patience=2, seed=42):
    """Adam + weighted BCE, early stopping on validation PR-AUC, returns the best checkpoint and the history."""
    device = next(model.parameters()).device
    y = torch.as_tensor(np.asarray(y_train), dtype=torch.float32)
    pos_weight = float((y == 0).sum() / (y == 1).sum())          # negatives / positives on train
    loss_fn = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(pos_weight, device=device))
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    gen = torch.Generator().manual_seed(seed)
    history, best_ap, best_state, best_epoch, bad = [], -1.0, None, 0, 0
    for epoch in range(1, max_epochs + 1):
        model.train()
        t0, total = time.time(), 0.0
        for idx in torch.randperm(len(y), generator=gen).split(batch_size):
            batch = [train_inputs[0][idx].to(device)] + [t[idx] for t in train_inputs[1:]]
            opt.zero_grad(set_to_none=True)
            loss = loss_fn(model(*batch), y[idx].to(device))
            loss.backward()
            opt.step()
            total += loss.item() * len(idx)
        val_ap = float(average_precision_score(y_val, predict_proba(model, val_inputs)))
        history.append({"epoch": epoch, "train_loss": total / len(y), "val_PR_AUC": val_ap, "seconds": time.time() - t0})
        print(f"epoch {epoch:2d}  train loss {total / len(y):.5f}  val PR-AUC {val_ap:.6f}  ({time.time() - t0:.1f} s)")
        if val_ap > best_ap:
            best_ap, best_state, best_epoch, bad = val_ap, copy.deepcopy(model.state_dict()), epoch, 0
        else:
            bad += 1
            if bad >= patience:
                print(f"early stop; best epoch {best_epoch}")
                break
    model.load_state_dict(best_state)
    return model, pd.DataFrame(history), {"best_epoch": best_epoch, "best_val_PR_AUC": best_ap, "pos_weight": pos_weight}
''',
r'''
from a2.urlcnn import CharCNN
from a2.train import fit, predict_proba

set_seeds(SEED)
cnn = CharCNN(len(vocab) + 2).to(DEVICE)
print(cnn)
n_params = sum(p.numel() for p in cnn.parameters() if p.requires_grad)
print(f"trainable parameters: {n_params:,}")
cnn, history, info = fit(cnn, (Xtr,), train.y.values, (Xva,), val.y.values, seed=SEED)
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
# Thresholds from validation, then ONE evaluation of both models on the test split.
p_val = predict_proba(cnn, (Xva,))
b_val = tfidf_clf.predict_proba(tfidf_vec.transform(val.URL))[:, 1]
THR = {"cnn": best_f1_threshold(val.y, p_val), "tfidf": best_f1_threshold(val.y, b_val)}
print("thresholds chosen on validation:", THR)

Xte, _ = encode(list(test.URL), vocab, MAX_LEN)
p_test = predict_proba(cnn, (Xte,))
b_test = tfidf_clf.predict_proba(tfidf_vec.transform(test.URL))[:, 1]
results = pd.DataFrame({"char CNN": evaluate(test.y, p_test, THR["cnn"]), "TF-IDF + LR": evaluate(test.y, b_test, THR["tfidf"])}).T
display(results)
ConfusionMatrixDisplay(confusion_matrix(test.y, p_test >= THR["cnn"]), display_labels=["legitimate", "phishing"]).plot(values_format=",d", cmap="Blues", colorbar=False)
plt.title("CNN, test split"); plt.tight_layout(); plt.show()
''',
r'''
scored = test.assign(score=p_test)
missed = scored[(scored.y == 1) & (scored.score < THR["cnn"])]
flagged = scored[(scored.y == 0) & (scored.score >= THR["cnn"])]
print(f"missed phishing: {len(missed)} | legitimate flagged: {len(flagged)}")
for title, part in (("phishing URLs the CNN missed", missed), ("legitimate URLs the CNN flagged", flagged)):
    print(f"\n5 {title}:")
    display(part.sample(min(5, len(part)), random_state=SEED)[["URL", "score"]])
''',
r'''
MODELS.mkdir(exist_ok=True); ARTIFACTS.mkdir(exist_ok=True)
torch.save({"state_dict": {k: v.cpu() for k, v in cnn.state_dict().items()}, "vocab": vocab, "max_len": MAX_LEN}, MODELS / "url_cnn.pt")
joblib.dump({"vectorizer": tfidf_vec, "model": tfidf_clf}, MODELS / "url_tfidf.joblib", compress=3)
(MODELS / "url_thresholds.json").write_text(json.dumps(THR, indent=2))
test[["URL", "y"]].to_csv(DATA / "url_test_split.csv", index=False)
(ARTIFACTS / "part1.json").write_text(json.dumps({
    "rows": len(df), "domains": int(df.Domain.nunique()), "V": len(vocab) + 2, "L": MAX_LEN, "parameters": n_params,
    "splits": {n: len(p) for n, p in (("train", train), ("val", val), ("test", test))},
    "C": BEST_C, "val_PR_AUC_raw": raw_ap, "val_PR_AUC_normalised": float(norm_ap), "cnn": info, "thresholds": THR,
    "history": history.to_dict(orient="records"), "test": results.to_dict(orient="index")}, indent=2))
for f in sorted(MODELS.glob("url_*")): print(f"{f.name:22s} {f.stat().st_size / 1e6:6.2f} MB")
''',

"#md ## 1.4 Red team our own detector\nThe URLs use made-up domains and are only scored as strings. `redteam/attack.py` is the search tool used to explore techniques.",
r'''
red = pd.read_csv(ROOT / "redteam" / "redteam_urls.csv")
Xr, _ = encode(list(red.url), vocab, MAX_LEN)
red["score"] = predict_proba(cnn, (Xr,))
red["alert"] = (red.score >= THR["cnn"]).astype(int)
red["fooled"] = np.where(red.intent == "phishing", red.alert == 0, red.alert == 1)
red.to_csv(ROOT / "redteam" / "redteam_scored.csv", index=False)
print(f"threshold {THR['cnn']:.4f} | fooled {int(red.fooled.sum())} of {len(red)}")
display(red[["url", "intent", "technique", "score", "fooled"]])
''',
"#md ### Questions (Part 1)\n*To be written by the team.*\n1. Why do we split by domain and not by URL?\n2. Which shortcut did you find, and what does the format check tell you about the dataset?\n3. What does a kernel of size 5 look at in a URL, and why do we use global max pooling?\n4. Is the CNN worth it compared with TF-IDF?\n5. Could a real attacker control the features your successful red-team URLs exploit?",
]
