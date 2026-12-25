"""Render selected cells of the executed notebooks as images for Appendix A.

Each image is one code cell with its execution counter and saved output, exactly as stored in the .ipynb file.
Nothing is executed. Needs jupyter-nbconvert and Chrome or Edge.
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

import nbformat
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
NOTEBOOKS = HERE.parent / "notebooks"
OUT = HERE / "evidence"

# (file name, step label, notebook, execution counter, caption) in the order of Appendix A
CELLS = [
    ("p1_compare", "1.1", "part1_phishing", 3, "class comparison and the shortcut"),
    ("p1_overlap", "1.2", "part1_phishing", 4, "split by domain, zero shared domains"),
    ("p1_baseline", "1.2", "part1_phishing", 5, "TF-IDF baseline, C chosen on validation"),
    ("p1_format", "1.2", "part1_phishing", 6, "format check"),
    ("p1_class", "1.3", "part1_phishing", 8, "CNN class"),
    ("p1_loop", "1.3", "part1_phishing", 9, "training loop"),
    ("p1_train", "1.3", "part1_phishing", 10, "parameter count and training log"),
    ("p1_curves", "1.3", "part1_phishing", 11, "learning curves"),
    ("p1_test", "1.3", "part1_phishing", 12, "test table and confusion matrix"),
    ("p1_errors", "1.3", "part1_phishing", 13, "misclassified URLs"),
    ("p1_red", "1.4", "part1_phishing", 15, "scored red-team table"),
    ("p2_stats", "2.1", "part2_logs", 2, "sample statistics"),
    ("p2_split", "2.1", "part2_logs", 3, "split and seen/unseen counts"),
    ("p2_base", "2.2", "part2_logs", 4, "count baseline"),
    ("p2_class", "2.3", "part2_logs", 5, "model class with packing"),
    ("p2_train", "2.3", "part2_logs", 6, "parameter count and training log"),
    ("p2_curves", "2.3", "part2_logs", 7, "learning curves"),
    ("p2_test", "2.3", "part2_logs", 8, "test table"),
    ("p2_order", "2.3", "part2_logs", 9, "order test"),
    ("p2_blocks", "2.4", "part2_logs", 10, "three explained blocks"),
    ("p3_urls", "3.1", "part3_handover", 3, "predict.py on the red-team URLs"),
    ("p3_blocks", "3.1", "part3_handover", 4, "predict.py on 20 test blocks"),
    ("p3_rows", "3.1", "part3_handover", 5, "first rows of each output"),
    ("p3_alerts", "3.2", "part3_handover", 6, "alerts per 10,000 inputs from test recall and FPR"),
]
BROWSERS = [Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")]
CSS = ("<style>body{background:#fff!important;margin:0;padding:8px!important} .jp-OutputArea-output{overflow:visible!important}"
       " .highlight pre,.jp-OutputArea-output pre{white-space:pre-wrap!important;overflow-wrap:anywhere}</style></head>")


def crop(path: Path, margin: int = 12) -> None:
    image = Image.open(path).convert("RGB")
    ink = np.asarray(image).min(axis=2) < 250
    rows, cols = np.flatnonzero(ink.any(axis=1)), np.flatnonzero(ink.any(axis=0))
    if rows[-1] >= image.height - 2:
        raise RuntimeError(f"{path.name}: the cell is taller than the window")
    box = (max(cols[0] - margin, 0), max(rows[0] - margin, 0),
           min(cols[-1] + margin, image.width), min(rows[-1] + margin, image.height))
    image.crop(box).save(path, optimize=True)


def main() -> None:
    browser = next(b for b in BROWSERS if b.exists())
    jupyter = shutil.which("jupyter-nbconvert")
    if jupyter is None:
        raise SystemExit("jupyter-nbconvert not found on PATH")
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp_name:
        tmp = Path(tmp_name)
        for name, _, notebook, counter, _ in CELLS:
            nb = nbformat.read(NOTEBOOKS / f"{notebook}.ipynb", 4)
            nb.cells = [c for c in nb.cells if c.cell_type == "code" and c.execution_count == counter]
            if len(nb.cells) != 1:
                raise RuntimeError(f"{notebook}: expected one cell with counter {counter}")
            nbformat.write(nb, tmp / f"{name}.ipynb")
        subprocess.run([jupyter, "--to", "html", "--log-level", "ERROR",
                        *[str(tmp / f"{c[0]}.ipynb") for c in CELLS]], check=True)
        for name, *_ in CELLS:
            html = tmp / f"{name}.html"
            html.write_text(html.read_text(encoding="utf-8").replace("</head>", CSS, 1), encoding="utf-8")
            target = OUT / f"{name}.png"
            subprocess.run([str(browser), "--headless=new", "--disable-gpu", "--hide-scrollbars",
                            f"--user-data-dir={tmp / 'profile'}", "--force-device-scale-factor=1.5",
                            "--window-size=1150,5000", "--virtual-time-budget=4000",
                            f"--screenshot={target}", html.as_uri()], check=True, capture_output=True)
            crop(target)
            print(name, Image.open(target).size)


if __name__ == "__main__":
    main()
