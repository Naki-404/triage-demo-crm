# DLC Assignment 1: leakage-free data preparation and MLP-based intrusion detection

Deep Learning in Cybersecurity, Weeks 1-2. Binary detector on CIC-IDS2017 (BENIGN = 0, any attack = 1).
The task text is shown in the CRM under the "Deep Learning" tab.

## Data
Not stored in git or in the Moodle archive. Download `MachineLearningCSV.zip` and `MachineLearningCSV.md5`
from the official CIC-IDS2017 page, check the MD5, and unpack so that the eight CSV files are in

    Deep Learning/data/MachineLearningCSV/MachineLearningCVE/

(The folder is in `.gitignore`; the path is set in `src/dlc/config.py`.)

## Setup
```powershell
cd "Deep Learning"
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Run order
| # | Notebook | Task | Writes |
|---|----------|------|--------|
| 1 | `notebooks/01_audit.ipynb` | 1 data audit | `artifacts/audit.json` |
| 2 | `notebooks/02_cleaning_splits.ipynb` | 2 cleaning, splits, overlap proof | `artifacts/splits.json`, split manifest |
| 3 | `notebooks/03_baselines.ipynb` | 3 logistic regression, gradient boosting | `artifacts/baselines.json` |
| 4 | `notebooks/04_mlp.ipynb` | 4 MLP, 3 seeds | `artifacts/mlp.json` |
| 5 | `notebooks/05_evaluation.ipynb` | 5 test set (once), error analysis | `artifacts/test_metrics.json` |
| 6 | `notebooks/06_leakage.ipynb` | 6 naive vs clean | `artifacts/leakage.json` |

Run every notebook top to bottom. Result numbers are produced by code and saved with `dlc.save_artifact`.

## Seeds
`SEED = 42` for splits and baselines; MLP seeds `42, 43, 44` (see `src/dlc/config.py`).

## Hardware and run time
To be filled in after the first full run (CPU, RAM, time per notebook).

## Reuse and AI disclosure
See Appendix B of the report.
