# Midterm: phishing on unseen domains

Deep Learning in Cybersecurity, research project, stage 1. Team KimTilektes.

## Data (not included)
Download the PhiUSIIL Phishing URL Dataset (UCI 967, CC BY 4.0) from
https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset
and put `PhiUSIIL_Phishing_URL_Dataset.csv` into `data/`.

## Run
```
pip install -r requirements.txt
jupyter execute --inplace midterm_baseline.ipynb
```
Or open the notebook and choose Run All. It needs only a CPU and takes three to six minutes.
Seed 42 everywhere. The split is rebuilt from the data and compared with `splits/`; the notebook stops if it differs.

## Layout
| Path | Content |
|---|---|
| `midterm_baseline.ipynb` | data, split, leakage checks, two baselines, leakage audit |
| `splits/` | row numbers of the CSV file (counted from 0) for train, val and test |
| `tools/compare_variants.py` | compares variants of both models on the validation part only, writes `results/variants.json` |
| `results/` | all numbers and both figures, written by the notebook; `variants.json` is its input, `results_first_version.json` keeps the numbers before the improvements |
| `models/` | both trained baselines, written by the notebook, not in git |

Only in the repository, not in the archive for Moodle:

| Path | Content |
|---|---|
| `report/` | the report in Word and the script that wrote its first version (the Word file is now the master copy, do not run the script again) |
| `slides/` | the slides in PowerPoint and PDF, and the chart of slide 3 |
| `tools/export_web.py` | copies the results and the models to the CRM page |
| `tools/slide_chart.py` | draws the chart of slide 3 from the saved models |

## Files for Moodle
The report is saved as PDF from Word, the slides are `slides/Midterm_slides.pdf`. The other two files are made with
```
jupyter nbconvert --to html --output-dir submission midterm_baseline.ipynb
tar -a -cf submission/Midterm_baseline.zip midterm_baseline.ipynb splits results tools/compare_variants.py README.md requirements.txt
```
The first command needs `nbconvert` and creates the folder `submission/`.
