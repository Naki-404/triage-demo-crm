"""Cells of notebooks/part3_handover.ipynb."""

CELLS = [
"#md # Part 3. The handover",
r'''
import sys, json, subprocess
from pathlib import Path
ROOT = Path.cwd().parent
import pandas as pd

def run(*args):
    r = subprocess.run([sys.executable, *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    print(r.stdout[-4000:], r.stderr[-2000:])
    r.check_returncode()
''',
"#md ## 3.1 Prediction tool\n`predict.py` is run on the red-team URLs and on 20 random blocks of the test split.",
r'''
print((ROOT / "predict.py").read_text(encoding="utf-8"))
''',
r'''
run("predict.py", "redteam/redteam_urls.csv", "-o", "outputs/redteam_urls_scored.csv")
''',
r'''
blocks = pd.read_csv(ROOT / "data" / "log_test_split.csv").sample(20, random_state=42)
blocks.to_csv(ROOT / "outputs" / "blocks20.csv", index=False)
run("predict.py", "outputs/blocks20.csv", "-o", "outputs/blocks20_scored.csv")
''',
r'''
for name in ("redteam_urls_scored.csv", "blocks20_scored.csv"):
    print(name); display(pd.read_csv(ROOT / "outputs" / name).head(8))
''',
"#md ## 3.2 Forecast and CISO brief\nThe table shows the alerts per 10,000 inputs that the **test** recall and FPR give at different shares of bad inputs.",
r'''
p1 = json.loads((ROOT / "artifacts" / "part1.json").read_text())
p2 = json.loads((ROOT / "artifacts" / "part2.json").read_text())
rows = []
for name, m in (("URL CNN", p1["test"]["char CNN"]), ("block LSTM", p2["test"]["all test blocks | LSTM"]),
                ("block LSTM, unseen", p2["test"]["unseen sequences | LSTM"])):
    for share in (0.001, 0.01, 0.03, 0.10):
        true, false = 10_000 * share * m["recall"], 10_000 * (1 - share) * m["FPR"]
        rows.append({"detector": name, "bad share": share, "test PR-AUC": m["PR-AUC"], "alerts per 10k": round(true + false, 1),
                     "of them false": round(false, 1)})
display(pd.DataFrame(rows))
''',
"#md ### Forecast\n*To be written by the team:* expected PR-AUC and alerts per 10,000 for new URLs from unseen domains and for new log blocks, each justified with a test result.\n\n### CISO brief (100-150 words)\n*To be written by the team.*\n\n### Question\nWhy could your detectors perform worse on real new traffic than on your test split, even with a correct split?",
]
