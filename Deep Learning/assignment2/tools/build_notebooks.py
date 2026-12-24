"""Write the three notebooks from the cell sources below and execute them.

Usage (from assignment2/): python tools/build_notebooks.py part1 [part2 part3]
"""
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient

sys.path.insert(0, str(Path(__file__).parent))
from cells_part1 import CELLS as PART1  # noqa: E402
from cells_part2 import CELLS as PART2  # noqa: E402
from cells_part3 import CELLS as PART3  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOKS = {"part1": ("part1_phishing", PART1), "part2": ("part2_logs", PART2), "part3": ("part3_handover", PART3)}


def build(key: str) -> None:
    name, cells = NOTEBOOKS[key]
    nb = nbformat.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    for text in cells:
        text = text.strip("\n")
        if text.startswith("#md "):
            nb.cells.append(nbformat.v4.new_markdown_cell(text[4:]))
        else:
            nb.cells.append(nbformat.v4.new_code_cell(text))
    path = ROOT / "notebooks" / f"{name}.ipynb"
    client = NotebookClient(nb, timeout=3600, kernel_name="python3", resources={"metadata": {"path": str(path.parent)}})
    try:
        client.execute()
    finally:
        nbformat.write(nb, path)  # keep the partial outputs when a cell fails
    print("executed", path)


if __name__ == "__main__":
    for key in sys.argv[1:] or list(NOTEBOOKS):
        build(key)
