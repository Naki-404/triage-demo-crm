"""Write every number, table and plot of the report from the saved results. Nothing in main.tex is typed by hand.

Sources: artifacts/*.json and, for a few counts that exist only there, the saved outputs of the executed notebooks.

    .venv\\Scripts\\python report\\build_assets.py
"""
import json
import re
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import nbformat

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "generated"
OUT.mkdir(exist_ok=True)
A = {n: json.loads((ROOT / "artifacts" / f"{n}.json").read_text(encoding="utf-8"))["data"]
     for n in ("audit", "splits", "baselines", "mlp", "test_metrics", "leakage")}
audit, splits, base, mlp, test, leak = A.values()
macros: dict[str, str] = {}


def cell_text(notebook: str, counter: int) -> str:
    nb = nbformat.read(ROOT / "notebooks" / f"{notebook}.ipynb", 4)
    cell = next(c for c in nb.cells if c.cell_type == "code" and c.execution_count == counter)
    return "\n".join(o.get("text") or o.get("data", {}).get("text/plain", "") for o in cell.outputs)


def grab(pattern: str, text: str) -> tuple[str, ...]:
    m = re.search(pattern, text)
    if m is None:
        raise RuntimeError(f"not found in the notebook output: {pattern}")
    return m.groups()


def n(x) -> str: return f"{int(x):,}".replace(",", "{,}")
def pct(x, d=2) -> str: return f"{100 * x:.{d}f}"
def put(**kw) -> None: macros.update(kw)
def table(name: str, rows: list[list[str]]) -> None:
    (OUT / f"{name}.tex").write_text("\n".join(" & ".join(r) + r" \\" for r in rows) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- data
raw = audit["rows"]
put(RawRows=n(raw), RawFeatures=str(audit["features"]), RawDup=n(audit["exact_duplicates"]), RawDupPct=pct(audit["exact_duplicates"] / raw),
    RawConfVec=n(audit["conflicting_vectors"]), RawConfRows=n(audit["conflicting_rows"]), CrossDay=n(audit["cross_day_vectors"]),
    InvalidRows=n(audit["invalid_rows"]), NegRows=n(audit["negative_rows"]), NegSentinel=n(audit["negative_rows_sentinel_only"]),
    NegOther=n(audit["negative_rows_other"]), NConst=str(len(audit["constant_columns"])), NCopies=str(len(audit["identical_copies"])),
    BrokenRows=n(audit["broken_label_rows"]), BenignPct=pct(audit["label_counts"]["BENIGN"] / raw), RawPortScan=n(audit["label_counts"]["PortScan"]),
    NLabels=str(len(audit["label_counts"])))
put(CleanDup=n(splits["exact_duplicates_removed"]), CleanDupPct=pct(splits["exact_duplicates_removed"] / raw), ConfVec=n(splits["conflicting_vectors"]),
    ConfRows=n(splits["conflicting_rows_dropped"]), CleanRows=n(splits["rows_after_dedup"]), FeatClean=str(splits["feature_columns_clean"]),
    FeatModel=str(splits["feature_columns_model"]), Overlap=" / ".join(str(v) for v in splits["overlap"].values()))
put(CleanPortScan=n(grab(r"PortScan\s+(\d+)", cell_text("02_cleaning_splits", 6))[0]),
    TopPorts=grab(r"top-10 hold ([\d.]+) %", cell_text("01_audit", 13))[0])
names = {"train": "Training", "val": "Validation", "test": "Test"}
table("splits", [[names[s["split"]], n(s["rows"]), n(s["benign"]), n(s["attack"]), f"{s['attack_%']:.2f}"] for s in splits["sizes"]])

# ---------------------------------------------------------------- models
lr, hg = base["final"]["logreg"], base["final"]["hgb"]
lr_pr = [r["val_PR_AUC"] for r in base["logreg_grid"]]
hg_pr = [r["val_PR_AUC"] for r in base["hgb_grid"]]
best_c = max(base["logreg_grid"], key=lambda r: r["val_PR_AUC"])["C"]
p = hg["params"]
put(TuneRows=n(base["tuning_rows"]), LrGridN=str(len(lr_pr)), LrGridMin=f"{min(lr_pr):.4f}", LrGridMax=f"{max(lr_pr):.4f}", LrC=f"{best_c:g}",
    HgbGridN=str(len(hg_pr)), HgbGridMin=f"{min(hg_pr):.5f}", HgbGridMax=f"{max(hg_pr):.5f}", HgbLr=f"{p['learning_rate']:g}",
    HgbLeaves=str(p["max_leaf_nodes"]), HgbLtwo=f"{p['l2_regularization']:g}", HgbIter=str(p["max_iter"]),
    LrVal=f"{lr['val_PR_AUC']:.5f}", HgbVal=f"{hg['val_PR_AUC']:.5f}")
cfg = mlp["config"]
epochs = [s["best_epoch"] for s in mlp["seeds"]]
put(MlpParams=n(mlp["parameters"]), PosWeight=f"{cfg['pos_weight']:.3f}", MlpDropout=f"{cfg['dropout']:g}", MlpBatch=n(cfg["batch_size"]),
    MlpMaxEpochs=str(cfg["max_epochs"]), MlpPatience=str(cfg["patience"]), MlpMean=f"{mlp['val_PR_AUC_mean']:.6f}", MlpStd=f"{mlp['val_PR_AUC_std']:.6f}",
    MlpTrain=f"{mlp['train_s_mean']:.1f}", MlpTrainTotal=f"{mlp['train_s_total']:.0f}", MlpBestEpochs=f"{epochs[0]}, {epochs[1]} and {epochs[2]}",
    MlpSearchN=str(len(mlp["search"])), MlpThreads=str(mlp["threads"]))
table("mlp_search", [[r["hidden"].strip("()").replace(", ", "--"), f"{r['lr']:g}", f"{r['pos_weight']:.3f}", str(r["best_epoch"]), f"{r['val_PR_AUC']:.6f}"]
                     for r in mlp["search"]])

# ---------------------------------------------------------------- test set
M = {r["model"]: r for r in test["models"]}
PM = {r["model"]: r for r in test["per_seed_and_model"]}
std = test["mlp_std"]
title = {"logreg": "Logistic regression", "hgb": "Gradient boosting", "mlp": "MLP (mean of 3 seeds)"}
cols = ["pr_auc", "f1", "precision", "recall", "fpr", "roc_auc", "accuracy"]
rows = [[title[k], *[f"{M[k][c]:.5f}" for c in cols], f"{M[k]['train_s']:.1f}", f"{1000 * M[k]['infer_s_per_10k']:.1f}"] for k in title]
rows.append([r"\quad standard deviation", *[f"{std[c]:.5f}" for c in cols], "--", "--"])
table("test_metrics", rows)
ci = test["pr_auc_ci95"]["hgb - mlp"]
h = PM["hgb"]
put(HgbPr=f"{M['hgb']['pr_auc']:.5f}", MlpPr=f"{M['mlp']['pr_auc']:.5f}", LrPr=f"{M['logreg']['pr_auc']:.5f}", HgbF=f"{M['hgb']['f1']:.5f}",
    MlpF=f"{M['mlp']['f1']:.5f}", LrF=f"{M['logreg']['f1']:.5f}", HgbFpr=pct(M["hgb"]["fpr"], 3), MlpFpr=pct(M["mlp"]["fpr"], 3), LrFpr=pct(M["logreg"]["fpr"], 2),
    HgbAcc=pct(M["hgb"]["accuracy"]), DiffPr=f"{M['hgb']['pr_auc'] - M['mlp']['pr_auc']:.6f}", CiLow=f"{ci[0]:.6f}", CiHigh=f"{ci[1]:.6f}",
    HgbFp=n(h["fp"]), HgbFn=n(h["fn"]), HgbTrain=f"{M['hgb']['train_s']:.1f}", LrTrain=f"{M['logreg']['train_s']:.1f}",
    HgbInfer=f"{1000 * M['hgb']['infer_s_per_10k']:.1f}", MlpInfer=f"{1000 * M['mlp']['infer_s_per_10k']:.1f}",
    LrInfer=f"{1000 * M['logreg']['infer_s_per_10k']:.1f}", TestRows=n(test["test_rows"]), MajorityAcc=pct(test["majority_accuracy"]))


def recall(value: str) -> tuple[str, int, int]:
    hit, total = (int(x) for x in value.split("(")[-1].rstrip(")").split("/"))
    return (f"{hit / total:.4f}" if total >= 30 else f"{hit}/{total}"), hit, total


R = {r["attack label"]: r for r in test["recall_per_label"]}
table("recall", [[k.replace("Web Attack - ", "Web: "), n(r["test flows"]), recall(r["logreg"])[0], recall(r["hgb"])[0], recall(r["mlp (seed 42)"])[0]] for k, r in R.items()])
_, bot_hit, bot_all = recall(R["Bot"]["hgb"])
_, hulk_hit, hulk_all = recall(R["DoS Hulk"]["hgb"])
put(BotHit=str(bot_hit), BotAll=str(bot_all), BotMiss=str(bot_all - bot_hit), BotRecall=pct(bot_hit / bot_all, 1), HulkMiss=str(hulk_all - hulk_hit), HulkAll=n(hulk_all),
    BotHulkShare=pct((bot_all - bot_hit + hulk_all - hulk_hit) / h["fn"], 0), LrSsh=pct(recall(R["SSH-Patator"]["logreg"])[1] / recall(R["SSH-Patator"]["logreg"])[2], 1))
t = cell_text("05_evaluation", 11)
num = r"\s+(-?[\d.]+(?:e[+-]\d+)?)"
hulk = grab(r"DoS Hulk\s+detected\s+\d+" + num * 7 + r".*\n\s+missed\s+\d+" + num * 4, t)
bot = grab(r"Bot\s+detected\s+\d+" + num * 7 + r".*\n\s+missed\s+\d+" + num * 4, t)
fp_med = grab(r"\n\s+FP\s+\d+" + num * 3, t)
put(HulkHitDur=f"{float(hulk[0]) / 1e6:.1f}", HulkMissDur=f"{float(hulk[7]):.0f}", HulkMissFwd=f"{float(hulk[8]):.0f}", HulkMissBwd=f"{float(hulk[9]):.0f}",
    BotHitDur=f"{float(bot[0]) / 1e6:.2f}", BotMissDur=f"{float(bot[7]) / 1e6:.2f}", BotHitFwdLen=f"{float(bot[3]):.0f}", BotMissFwdLen=f"{float(bot[10]):.0f}",
    FpDur=f"{float(fp_med[0]) / 1e6:.1f}", FpBwd=f"{float(fp_med[2]):.0f}")
put(FpHttps=grab(r"\n443\s+(\d+)", cell_text("05_evaluation", 10))[0], NInspected=grab(r"inspected flows: (\d+)", cell_text("05_evaluation", 9))[0],
    FnUnsure=grab(r"FN ([\d.]+)%", t)[0], FpUnsure=grab(r"FP ([\d.]+)%", t)[0], AllUnsure=grab(r"all flows ([\d.]+)%", t)[0])
rescued = [int(x) for x in re.findall(r"mlp_seed\d+\s+detects (\d+) of", t)]
put(MlpRescueMin=str(min(rescued)), MlpRescueMax=str(max(rescued)))

# ---------------------------------------------------------------- leakage
nv, cl, w, wo = leak["naive"], leak["clean"], leak["naive_rows_with_copy"], leak["naive_rows_without_copy"]
nc = leak["naive_without_contradictory_rows"]
label = {"pr_auc": "PR-AUC", "f1": "F1", "precision": "Precision", "recall": "Recall", "fpr": "FPR", "roc_auc": "ROC-AUC", "accuracy": "Accuracy"}
signed = lambda x: f"${x:+.5f}$"
table("leakage", [[label[c], f"{nv[c]:.5f}", f"{cl[c]:.5f}", signed(nv[c] - cl[c]), f"{leak['mlp']['naive'][c]:.5f}", f"{leak['mlp']['clean'][c]:.5f}",
                   signed(leak["mlp"]["naive"][c] - leak["mlp"]["clean"][c])] for c in cols])
copies, total = leak["test_rows_with_train_copy"], leak["test_rows_total"]
LR = {r["attack label"]: r for r in leak["recall_per_label"]}
t = cell_text("06_leakage", 7)
e = {m: grab(m + r": (\d+) of (\d+) errors are on these rows \((\d+) of (\d+) false positives", t) for m in ("hgb", "mlp")}
bot = grab(r"Bot\s+(\d+)/(\d+)\s+[\d.]+\s+(\d+)/(\d+)", cell_text("06_leakage", 8))
put(Copies=n(copies), NaiveTest=n(total), CopiesPct=pct(copies / total, 1), PortScanCopies=pct(LR["PortScan"]["rows with a copy in train"], 0),
    Contra=n(leak["contradictory_test_rows"]), ContraPct=pct(leak["contradictory_test_rows"] / total, 1), HgbErrContra=e["hgb"][0], HgbErr=e["hgb"][1],
    HgbFpContra=e["hgb"][2], NaiveHgbFp=e["hgb"][3], MlpFpContra=e["mlp"][2], MlpNaiveFp=e["mlp"][3],
    NoContraPr=f"{nc['hgb']['pr_auc']:.5f}", MlpNoContraPr=f"{nc['mlp']['pr_auc']:.5f}", MlpSeedClean=f"{leak['mlp']['clean']['pr_auc']:.5f}",
    BotSeen=f"{bot[0]} of {bot[1]}", BotNew=f"{bot[2]} of {bot[3]}", BotSeenPct=pct(int(bot[0]) / int(bot[1]), 1), BotNewPct=pct(int(bot[2]) / int(bot[3]), 1),
    BotNaivePct=pct(LR["Bot"]["naive recall"], 1), NaiveFprRatio=f"{nv['fpr'] / cl['fpr']:.1f}", NaiveFpr=pct(nv["fpr"], 3),
    NaiveRec=pct(nv["recall"]), CleanRec=pct(cl["recall"]), NaiveHgbPr=f"{nv['pr_auc']:.5f}",
    NaiveAttack=grab(r"naive: all test rows\s+\d+\s+([\d.]+)", cell_text("06_leakage", 6))[0], CleanAttack=grab(r"clean pipeline\s+\d+\s+([\d.]+)", cell_text("06_leakage", 6))[0])
for k in ("NaiveAttack", "CleanAttack"):
    macros[k] = pct(float(macros[k]), 1)

(OUT / "numbers.tex").write_text("% generated by build_assets.py\n" + "".join(f"\\newcommand{{\\{k}}}{{{v}}}\n" for k, v in macros.items()), encoding="utf-8")

# ---------------------------------------------------------------- plots
plt.rcParams.update({"font.family": "serif", "font.size": 8, "axes.spines.top": False, "axes.spines.right": False, "pdf.fonttype": 42})
COLORS, STYLES = ("#0072B2", "#D55E00", "#009E73"), ("-", "--", ":")
fig, axes = plt.subplots(1, 2, figsize=(7.1, 2.3))
for (seed, hist), color in zip(mlp["history"].items(), COLORS):
    axes[0].plot(hist["epoch"], hist["train_loss"], color=color, lw=1, ls="--")
    axes[0].plot(hist["epoch"], hist["val_loss"], color=color, lw=1.2, label=f"seed {seed}")
    axes[1].plot(hist["epoch"], hist["val_PR_AUC"], color=color, lw=1.2, label=f"seed {seed}")
    best = next(s for s in mlp["seeds"] if str(s["seed"]) == seed)
    axes[1].plot(best["best_epoch"], best["val_PR_AUC"], "o", color=color, ms=4)
axes[0].set(xlabel="epoch", ylabel="weighted BCE loss", ylim=(0, None))
axes[1].set(xlabel="epoch", ylabel="validation PR-AUC")
axes[1].ticklabel_format(axis="y", useOffset=False)
axes[0].legend(frameon=False); axes[1].legend(frameon=False, loc="lower right")
fig.tight_layout(); fig.savefig(OUT / "curves.pdf"); fig.savefig(OUT / "curves.png", dpi=300); plt.close(fig)

fig, ax = plt.subplots(figsize=(2.7, 1.9))
cm = [[h["tn"], h["fp"]], [h["fn"], h["tp"]]]
share = [[v / sum(r) for v in r] for r in cm]
ax.imshow(share, cmap="Blues", vmin=0, vmax=1, aspect="auto")
for i in range(2):
    for j in range(2):
        ax.text(j, i, f"{int(cm[i][j]):,}\n({100 * share[i][j]:.2f} %)", ha="center", va="center", color="white" if share[i][j] > 0.5 else "black")
ax.set_xticks([0, 1], ["benign", "attack"]); ax.set_yticks([0, 1], ["benign", "attack"])
ax.set(xlabel="predicted class", ylabel="true class")
for s in ax.spines.values(): s.set_visible(False)
ax.tick_params(length=0)
fig.tight_layout(); fig.savefig(OUT / "confusion.pdf"); fig.savefig(OUT / "confusion.png", dpi=300); plt.close(fig)
print(f"{len(macros)} numbers, {len(list(OUT.glob('*.tex'))) - 1} tables, 2 plots (PDF for LaTeX, PNG for Word)")
