"""Write the midterm results and both baselines for the CRM page (Assignments > Mid term).

    python tools/export_web.py        # from "Deep Learning/midterm", after the notebook

Reads results/results.json, models/ and the test ids, and writes ../artifacts/midterm/results.json and models.json.
The page scores addresses in the browser, so the server needs neither scikit-learn nor PyTorch. Before writing, the
saved models have to reproduce the confusion matrices of the notebook. `checks` holds example addresses with the
scores of the Python models; the frontend tests compare against them.
"""
import base64
import json
import re
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import torch

HERE = Path(__file__).resolve().parents[1]
OUT = HERE.parent / "artifacts" / "midterm"
CSV = next(p for p in (HERE / "data", HERE.parent / "assignment2" / "data") if p.exists()) / "PhiUSIIL_Phishing_URL_Dataset.csv"
# made-up addresses on reserved names, except for two well-known sites
EXAMPLES = [
    "https://www.wikipedia.org/",
    "https://www.python.org/downloads/",
    "https://library.example.edu/catalogue?q=maps",
    "http://secure-login.account-verify-4821.example.net/confirm.php?id=7",
    "http://user@shop.example.org:8080/cart#top",
    "http://192.0.2.15/login",
    "https://a-very-long-made-up-name-that-goes-past-the-input-length.example.com/",
    "https://\u043a\u0456\u0442\u0430\u043f\u0445\u0430\u043d\u0430.example/",
    "a",
]


def host_name(url: str) -> str:
    """The same function as in the notebook."""
    url = re.sub(r"^https?://", "", url.strip().lower())
    host = re.split(r"[/?#]", url, maxsplit=1)[0]
    host = host.split("@")[-1].split(":")[0].rstrip(".")
    return re.sub(r"^www\.", "", host)


def b64(values) -> str:
    return base64.b64encode(np.asarray(values, dtype="<f4").tobytes()).decode("ascii")


def load_models():
    """Both saved baselines as {name: (scores for a list of host names, threshold)}, then their saved parts."""
    classical = joblib.load(HERE / "models" / "tfidf_lr.joblib")
    net = torch.load(HERE / "models" / "mlp.pt")
    w = net["state_dict"]

    def score_classical(hosts):
        start, end = classical["marks"]
        return classical["classifier"].predict_proba(classical["vectorizer"].transform([start + h + end for h in hosts]))[:, 1]

    def score_mlp(hosts):
        x = torch.zeros((len(hosts), net["max_len"]), dtype=torch.int64)
        for row, host in enumerate(hosts):
            ids = [net["chars"].get(c, 1) for c in host[-net["max_len"]:]]      # the end of the name, right-aligned
            x[row, net["max_len"] - len(ids):] = torch.tensor(ids, dtype=torch.int64)
        h = torch.relu(w["embedding.weight"][x].flatten(1) @ w["hidden.weight"].T + w["hidden.bias"])
        return torch.sigmoid(h @ w["out.weight"].T + w["out.bias"]).squeeze(1).numpy()

    models = {"TF-IDF + logistic regression": (score_classical, classical["threshold"]), "MLP": (score_mlp, net["threshold"])}
    return models, classical, net


def load_test():
    """Host names of the test part and whether each one is phishing (label 0 in the file)."""
    ids = pd.read_csv(HERE / "splits" / "test_ids.csv").row_id
    test = pd.read_csv(CSV, usecols=["URL", "label"], encoding="utf-8-sig").loc[ids]
    return test.URL.map(host_name).tolist(), test.label.to_numpy() == 0


def main() -> None:
    results = json.loads((HERE / "results" / "results.json").read_text(encoding="utf-8"))
    models, classical, net = load_models()
    test_hosts, phishing = load_test()
    for row in results["baselines"]:
        score, threshold = models[row["model"]]
        alarm = score(test_hosts) >= threshold
        found = {"TP": int((alarm & phishing).sum()), "FP": int((alarm & ~phishing).sum())}
        if found != {k: row[k] for k in found}:
            raise SystemExit(f"{row['model']}: the saved model gives {found}, the notebook {row['TP']} TP and {row['FP']} FP")

    vectorizer, classifier = classical["vectorizer"], classical["classifier"]
    fragments = sorted(vectorizer.vocabulary_, key=vectorizer.vocabulary_.get)
    hosts = [host_name(u) for u in EXAMPLES]
    tfidf_scores, mlp_scores = (score(hosts) for score, _ in models.values())
    exported = {
        "tfidf": {"min_n": vectorizer.ngram_range[0], "max_n": vectorizer.ngram_range[1], "fragments": "\n".join(fragments),
                  "idf": b64(vectorizer.idf_), "weights": b64(classifier.coef_[0]), "bias": float(classifier.intercept_[0]),
                  "threshold": classical["threshold"]},
        "mlp": {"chars": net["chars"], "max_len": net["max_len"], "threshold": net["threshold"],
                "weights": {name: {"shape": list(t.shape), "data": b64(t.numpy())} for name, t in net["state_dict"].items()}},
        "checks": [{"input": u, "host": h, "tfidf": float(a), "mlp": float(b)}
                   for u, h, a, b in zip(EXAMPLES, hosts, tfidf_scores, mlp_scores)],
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, content in (("results", results), ("models", exported)):
        path = OUT / f"{name}.json"
        path.write_text(json.dumps(content), encoding="utf-8")
        print(path.relative_to(HERE.parent).as_posix(), f"{path.stat().st_size / 1024:,.0f} KB")
    for c in exported["checks"]:
        print(f"  {c['host'][:60]!a:62s} TF-IDF {c['tfidf']:.4f}  MLP {c['mlp']:.4f}")


if __name__ == "__main__":
    main()
