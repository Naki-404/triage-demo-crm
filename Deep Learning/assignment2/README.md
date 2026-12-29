# DLC Assignment 2: Operation Night Shift

## Datasets (not included)
Put these four files into `data/`:
- `PhiUSIIL_Phishing_URL_Dataset.csv` (UCI dataset 967)
- `Event_traces.csv`, `anomaly_label.csv`, `HDFS.log_templates.csv` (Loghub HDFS_v1, folder `preprocessed/`)

## Run order
```
pip install -r requirements.txt
python tools/build_notebooks.py part1 part2 part3
python tools/make_manifests.py       # split ids and hashes; stops if they differ from the notebooks
python redteam/attack.py
python tools/export_web_models.py    # weights for the check form on the CRM page
python predict.py input.csv -o output.csv
```
`tools/build_notebooks.py` writes the notebooks from `tools/cells_part*.py` and executes them.
Part 2 imports the training loop that part 1 writes, and part 3 needs the outputs of parts 1 and 2.
Seed 42 everywhere. `predict.py` runs on a CPU.

## Layout
| Path | Content |
|---|---|
| `notebooks/` | the three executed notebooks |
| `src/a2/` | shared code, the CNN, the LSTM, the training loop |
| `predict.py` | scores a CSV with a column `url` or `events` |
| `models/` | checkpoints, baselines, thresholds |
| `redteam/` | the 10 URLs, their scores, the search tool |
| `artifacts/` | numbers for the report, split manifests (`split_manifest.npz` ids, `split_manifest.json` sizes and SHA-256) |
| `outputs/` | predict.py outputs |

## Report
```
python report/render_evidence.py   # screenshots, needs jupyter-nbconvert and Chrome or Edge
cd report && python build_report.py  # overwrites the .docx: do not run after editing it by hand
```
