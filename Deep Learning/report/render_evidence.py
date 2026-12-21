"""Render selected cells of the executed notebooks as images for Appendix A.

Every image shows one code cell with its execution counter and its saved output, exactly as stored in the .ipynb file.
Nothing is executed here. Needs Jupyter nbconvert and Google Chrome (or Edge) on the machine:

    .venv\\Scripts\\python report\\render_evidence.py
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

# file name -> (notebook, execution counter)
CELLS = {
    "t1_labels_per_day": ("01_audit", 3),
    "t1_duplicates": ("01_audit", 6),
    "t1_audit_table": ("01_audit", 13),
    "t2_dedup": ("02_cleaning_splits", 4),
    "t2_conflicts": ("02_cleaning_splits", 5),
    "t2_pipeline": ("02_cleaning_splits", 9),
    "t2_overlap": ("02_cleaning_splits", 8),
    "t2_splits": ("02_cleaning_splits", 7),
    "t3_logreg": ("03_baselines", 4),
    "t3_hgb": ("03_baselines", 5),
    "t4_model": ("04_mlp", 3),
    "t4_loop": ("04_mlp", 4),
    "t4_search": ("04_mlp", 7),
    "t4_curves": ("04_mlp", 9),
    "t4_seeds": ("04_mlp", 10),
    "t4_cost": ("04_mlp", 11),
    "t5_metrics": ("05_evaluation", 4),
    "t5_confusion": ("05_evaluation", 7),
    "t5_recall": ("05_evaluation", 8),
    "t6_pipeline": ("06_leakage", 2),
    "t6_copies": ("06_leakage", 3),
    "t6_metrics": ("06_leakage", 5),
    "t6_contradictions": ("06_leakage", 7),
}
BROWSERS = [Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"), Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")]
CSS = "<style>body{background:#fff!important;margin:0;padding:8px!important} .jp-OutputArea-output{overflow:visible!important} .highlight pre{white-space:pre-wrap!important;overflow-wrap:anywhere}</style></head>"


def crop(path: Path, margin: int = 12) -> None:
    image = Image.open(path).convert("RGB")
    ink = np.asarray(image).min(axis=2) < 250
    rows, cols = np.flatnonzero(ink.any(axis=1)), np.flatnonzero(ink.any(axis=0))
    if rows[-1] >= image.height - 2:
        raise RuntimeError(f"{path.name}: the cell is taller than the window")
    box = (max(cols[0] - margin, 0), max(rows[0] - margin, 0), min(cols[-1] + margin, image.width), min(rows[-1] + margin, image.height))
    image.crop(box).save(path, optimize=True)


def main() -> None:
    browser = next(b for b in BROWSERS if b.exists())
    jupyter = shutil.which("jupyter-nbconvert")
    if jupyter is None:
        raise SystemExit("jupyter-nbconvert not found on PATH")
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp_name:
        tmp = Path(tmp_name)
        for name, (notebook, counter) in CELLS.items():
            nb = nbformat.read(NOTEBOOKS / f"{notebook}.ipynb", 4)
            nb.cells = [c for c in nb.cells if c.cell_type == "code" and c.execution_count == counter]
            if len(nb.cells) != 1:
                raise RuntimeError(f"{notebook}: expected one cell with counter {counter}, found {len(nb.cells)}")
            nbformat.write(nb, tmp / f"{name}.ipynb")
        subprocess.run([jupyter, "--to", "html", "--log-level", "ERROR", *[str(tmp / f"{n}.ipynb") for n in CELLS]], check=True)
        for name in CELLS:
            html = tmp / f"{name}.html"
            html.write_text(html.read_text(encoding="utf-8").replace("</head>", CSS, 1), encoding="utf-8")
            target = OUT / f"{name}.png"
            subprocess.run([str(browser), "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={tmp / 'profile'}",
                            "--force-device-scale-factor=2", "--window-size=1250,3200", "--virtual-time-budget=4000",
                            f"--screenshot={target}", html.as_uri()], check=True, capture_output=True)
            crop(target)
            print(name, Image.open(target).size)


if __name__ == "__main__":
    main()
