"""Draw the precision-recall curves of notebook cell 12 again, with letters that can be read on a projector.

    python tools/slide_chart.py        # from "Deep Learning/midterm", after the notebook

Scores the test part with the saved models and writes slides/pr_curves.png, the picture on slide 3. It stops if a
PR-AUC differs from results/results.json.
"""
import json

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.metrics import average_precision_score, precision_recall_curve

from export_web import HERE, load_models, load_test

COLORS = {"TF-IDF + logistic regression": "#257de0", "MLP": "#f47230"}  # the same as in the notebook
GRAY = "#52637a"


def main() -> None:
    saved = json.loads((HERE / "results" / "results.json").read_text(encoding="utf-8"))["baselines"]
    models, _, _ = load_models()
    hosts, phishing = load_test()
    plt.rcParams.update({"font.family": ["Calibri", "DejaVu Sans"], "font.size": 15, "axes.spines.top": False,
                         "axes.spines.right": False, "axes.edgecolor": "#a9bcd0", "xtick.color": GRAY, "ytick.color": GRAY})
    fig, ax = plt.subplots(figsize=(6.08, 4.1), dpi=220)
    for row in saved:
        scores = models[row["model"]][0](hosts)
        pr_auc = average_precision_score(phishing, scores)
        if abs(pr_auc - row["PR-AUC"]) > 1e-6:
            raise SystemExit(f"{row['model']}: PR-AUC {pr_auc}, but results.json has {row['PR-AUC']}")
        precision, recall, _ = precision_recall_curve(phishing, scores)
        ax.plot(recall, precision, color=COLORS[row["model"]], lw=2.5, label=row["model"])
        ax.plot(row["recall"], row["precision"], "o", ms=11, color=COLORS[row["model"]], mec="white", mew=2, zorder=3)  # chosen threshold
        print(f"{row['model']}: PR-AUC {pr_auc:.4f}, the same as in results.json")
    ax.axhline(phishing.mean(), color=GRAY, lw=1.5, ls=(0, (4, 2.7)))
    ax.text(0.01, phishing.mean() + 0.015, "guessing", color=GRAY)
    ax.set(xlim=(0, 1), ylim=(0.3, 1.01), xlabel="Recall: share of phishing found", ylabel="Precision: share of right alarms")
    ax.grid(color="#e6ecf2", lw=1)
    ax.set_axisbelow(True)
    ax.legend(frameon=False, loc="lower left", bbox_to_anchor=(-0.01, 0.2), handlelength=1.4)
    fig.tight_layout(pad=0.3)
    fig.savefig(HERE / "slides" / "pr_curves.png")


if __name__ == "__main__":
    main()
