"""Write the Word draft of the report. Every number comes from artifacts/*.json or the scored red-team file.

Red [Team] blocks are for the team to write. Once the .docx has been edited by hand it is the master copy:
running this script again overwrites it.
"""
import base64
import csv
import io
import json
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

from render_evidence import CELLS

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "DLC_A2_KimTilektes_report.docx"
RED = RGBColor(0xBF, 0, 0)
P1, P2 = (json.loads((ROOT / "artifacts" / f"part{i}.json").read_text()) for i in (1, 2))
RED_URLS = list(csv.DictReader((ROOT / "redteam" / "redteam_scored.csv").open(encoding="utf-8")))

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Cm(2)
for name in ("Heading 1", "Heading 2"):
    fmt = doc.styles[name].paragraph_format
    fmt.space_before, fmt.space_after = Pt(6), Pt(2)
for style in ("Normal", "Heading 1", "Heading 2", "Title", "Caption"):
    st = doc.styles[style]
    st.font.name = "Times New Roman"
    st.element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), "Times New Roman")
    for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:cstheme", "w:eastAsiaTheme"):
        st.element.rPr.rFonts.attrib.pop(qn(attr), None)
    if style != "Normal":
        st.font.color.rgb = RGBColor(0, 0, 0)
doc.styles["Normal"].font.size = Pt(10)
doc.styles["Normal"].paragraph_format.space_after = Pt(2)
doc.styles["Title"].font.size = Pt(14)
doc.styles["Heading 1"].font.size = Pt(12)
doc.styles["Heading 2"].font.size = Pt(10)
doc.styles["Caption"].font.size = Pt(9)

n_tab = n_fig = 0


def h(text, level=1):
    doc.add_heading(text, level)


def p(text, justify=True):
    par = doc.add_paragraph(text)
    if justify:
        par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    return par


def team(text):
    r = doc.add_paragraph().add_run("[Team] " + text)
    r.font.color.rgb = RED


def table(caption, rows):
    global n_tab
    n_tab += 1
    c = doc.add_paragraph(f"Table {n_tab}. {caption}", style="Caption")
    c.paragraph_format.keep_with_next = True
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style, t.alignment = "Light Grid Accent 1", WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j, value in enumerate(row):
            cell = t.cell(i, j)
            cell.text = str(value)
            par = cell.paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            par.paragraph_format.keep_with_next = i < len(rows) - 1
            par.runs[0].font.size = Pt(9)
    gap = doc.add_paragraph().paragraph_format
    gap.space_after, gap.line_spacing = Pt(0), 0.5


def figure(stream, caption, width):
    global n_fig
    n_fig += 1
    doc.add_picture(stream, width=Cm(width))
    par = doc.paragraphs[-1]
    par.alignment, par.paragraph_format.keep_with_next = WD_ALIGN_PARAGRAPH.CENTER, True
    doc.add_paragraph(f"Figure {n_fig}. {caption}", style="Caption").alignment = WD_ALIGN_PARAGRAPH.CENTER


def plot(notebook, counter):
    """The first PNG output of a notebook cell."""
    nb = json.loads((ROOT / "notebooks" / f"{notebook}.ipynb").read_text(encoding="utf-8"))
    cell = next(c for c in nb["cells"] if c["cell_type"] == "code" and c["execution_count"] == counter)
    png = next(o["data"]["image/png"] for o in cell["outputs"] if "image/png" in o.get("data", {}))
    return io.BytesIO(base64.b64decode(png))


def metrics(m):
    return [f"{m['PR-AUC']:.4f}", f"{m['F1']:.4f}", f"{m['precision']:.4f}", f"{m['recall']:.4f}", f"{100 * m['FPR']:.3f}%"]


cnn, tfidf = P1["test"]["char CNN"], P1["test"]["TF-IDF + LR"]
rnn_all, rnn_new = P2["test"]["all test blocks | LSTM"], P2["test"]["unseen sequences | LSTM"]
lr_all, lr_new = P2["test"]["all test blocks | count LR"], P2["test"]["unseen sequences | count LR"]
order = P2["order_test"]

doc.add_paragraph("Operation Night Shift: a Character-Level CNN for Phishing URLs and an LSTM for HDFS Log Anomalies",
                  style="Title").alignment = WD_ALIGN_PARAGRAPH.CENTER
team("Full names of the members. Team KimTilektes.")
p("Astana IT University. Deep Learning in Cybersecurity, Assignment 2.", justify=False)

h("Abstract")
p(f"We built two detectors for a security operations centre. A character-level CNN flags phishing URLs (test PR-AUC "
  f"{cnn['PR-AUC']:.4f}) and an LSTM flags anomalous HDFS blocks (test PR-AUC {rnn_all['PR-AUC']:.4f}; "
  f"{rnn_new['PR-AUC']:.4f} on sequences not seen in training). The CNN did not beat a TF-IDF baseline "
  f"({tfidf['PR-AUC']:.4f}). The URL data contains a format shortcut: one rule, \"does not start with https://www.\", "
  f"is 98.96% accurate. Ten red-team URLs built around this shortcut and the input limit of the CNN all fooled it. "
  f"The LSTM depends on the order of events: shuffling them reduced PR-AUC to {order['all test blocks']['PR-AUC shuffled']:.3f}.")

h("Introduction")
team("About 150 words in your own words: the two incidents (the phishing wave and the silent cluster) and what you set "
     "out to measure.")

h("Part 1: phishing URLs")
h("Data and shortcut", 2)
p(f"PhiUSIIL [1] has {P1['rows']:,} URLs with {P1['domains']:,} unique domains; after inverting the label, 1 means "
  f"phishing (42.81% of rows). Every legitimate URL starts with https://www. and none has a path or query; only 2.43% of "
  f"phishing URLs start that way (Table 1). This is a property of how the data was collected, not of phishing.")
table("Class comparison", [["Trait", "Legitimate", "Phishing"], ["Median length", "27", "34"],
                           ["Starts with https://", "100%", "48.74%"], ["Contains www.", "100%", "41.45%"],
                           ["Has a path or query", "0%", "28.42%"], ["Starts with https://www.", "100%", "2.43%"]])
figure(plot("part1_phishing", 3), "URL length by class (clipped at 150 characters)", 8)

h("Split, baseline and model", 2)
s = P1["splits"]
p(f"GroupShuffleSplit with groups = Domain and seed 42 gave {s['train']:,} training, {s['val']:,} validation and "
  f"{s['test']:,} test URLs that share no domain. The row and block "
  f"ids of all splits are in artifacts/split_manifest.npz, with SHA-256 hashes. The baseline is TF-IDF of character 3-5-grams (fitted on training "
  f"only, at most 200,000 features) with balanced logistic regression; C = {P1['C']:g} had the best validation PR-AUC. "
  f"On normalised URLs (lower case, no scheme, no www., no trailing slash) the validation PR-AUC fell from "
  f"{P1['val_PR_AUC_raw']:.4f} to {P1['val_PR_AUC_normalised']:.4f}. The CNN is Embedding(32), Conv1d(128, kernel 5), "
  f"ReLU, global max pooling, dropout 0.3 and one linear output: {P1['parameters']:,} trainable parameters, a vocabulary "
  f"of {P1['V']} from training characters and L = {P1['L']}, the 95th percentile of training lengths. It was trained with "
  f"weighted BCE (pos_weight {P1['cnn']['pos_weight']:.3f}), Adam (0.001), batch 256, early stopping with patience 2; "
  f"the best epoch was {P1['cnn']['best_epoch']} (Figure 2). Thresholds (maximum validation F1) were "
  f"{P1['thresholds']['cnn']:.3f} for the CNN and {P1['thresholds']['tfidf']:.3f} for the baseline.")
figure(plot("part1_phishing", 11), "CNN training loss and validation PR-AUC", 10)

h("Test results and errors", 2)
table("URL test split, one evaluation", [["Model", "PR-AUC", "F1", "Precision", "Recall", "FPR"],
                                        ["Char CNN", *metrics(cnn)], ["TF-IDF + LR", *metrics(tfidf)]])
p(f"The CNN missed {cnn['FN']:.0f} phishing URLs and flagged {cnn['FP']:.0f} legitimate ones. Missed URLs shown by the notebook "
  "use the https://www. form without a path, for example https://www.camera-access.com. Flagged legitimate URLs include "
  "names with many digits, for example https://www.12x12cardstock.shop.")
team("Two or three sentences: what the 5 missed and the 5 flagged URLs have in common.")

h("Red team", 2)
p("All domains are made up and were only scored as strings. A search tool (redteam/attack.py) compared manipulations "
  "and searched greedily for the smallest edit that passes. Table 3 lists the final ten URLs.")
table(f"Red-team URLs, CNN threshold {P1['thresholds']['cnn']:.3f}",
      [["URL", "Intent", "Technique", "Score", "Fooled"]]
      + [[r["url"], r["intent"], r["technique"], f"{float(r['score']):.3f}", "yes" if r["fooled"] == "True" else "no"]
         for r in RED_URLS])
team("Two or three sentences: the weakness the successful URLs exploit and one way to fix it.")

h("Questions", 2)
for q in ("Why do we split by domain and not by URL?",
          "Which shortcut did you find, and what does the format check tell you about the dataset?",
          "What does a kernel of size 5 look at in a URL, and why do we use global max pooling?",
          "Is the CNN worth it compared with TF-IDF?",
          "Could a real attacker control the features your successful red-team URLs exploit?"):
    p(q, justify=False).runs[0].bold = True
    team("Answer with your own numbers.")

h("Part 2: HDFS log sequences")
h("Data, split and models", 2)
p(f"From {575061:,} blocks of Loghub HDFS_v1 [2], [3] we took a stratified sample of {P2['sample']:,} (seed 42), "
  f"{100 * P2['anomaly_share']:.2f}% anomalies. Sequence length has median 19, 95th percentile 28 and maximum 298; "
  f"there are 29 event IDs. The 70/15/15 split is by block and stratified by label. Of the 22,500 test blocks, "
  f"{P2['seen_test_blocks']:,} have an event sequence that also occurs in training and {P2['unseen_test_blocks']} do not; "
  f"167 of the 659 test anomalies are among the unseen ones. The baseline is balanced logistic regression on event "
  f"counts. The recurrent model is Embedding(16), one LSTM layer with 64 units on packed sequences and a linear output "
  f"({P2['parameters']:,} parameters). L = {P2['L']} is the longest training sequence, so no training block is cut. The "
  f"best epoch was {P2['rnn']['best_epoch']} of at most 10 (Figure 3), so the model was still improving at the limit.")
figure(plot("part2_logs", 7), "LSTM training loss and validation PR-AUC", 10)

h("Results", 2)
table("HDFS test split", [["Test blocks, model", "PR-AUC", "F1", "Precision", "Recall", "FPR"],
                          ["All, LSTM", *metrics(rnn_all)], ["All, count LR", *metrics(lr_all)],
                          ["Unseen, LSTM", *metrics(rnn_new)], ["Unseen, count LR", *metrics(lr_new)]])
table("Order test: events shuffled inside each test sequence", [["Test blocks", "PR-AUC original", "PR-AUC shuffled", "Change"]]
      + [[k, f"{v['PR-AUC original']:.4f}", f"{v['PR-AUC shuffled']:.4f}", f"{v['change']:+.4f}"] for k, v in order.items()])
p(f"The LSTM has higher precision and PR-AUC; the count baseline has higher recall ({lr_all['recall']:.4f} against "
  f"{rnn_all['recall']:.4f}). Shuffled sequences are unlike anything seen in training, so the order test shows that the "
  "model depends on order, not how much of the signal a real reordering would carry.")

h("Three blocks", 2)
p("The notebook prints the events and template texts of two detected anomalies and one missed anomaly (Appendix A, 2.4): "
  "blk_4165088950119131396 (redundant addStoredBlock, E27), blk_7588386732289774030 (request for a block that belongs to "
  f"no file, E28) and the missed blk_813175694343462721 (replication timeout, E29; score 0.987, below the threshold "
  f"{P2['thresholds']['rnn']:.3f}).")
team("Two or three sentences for each block: what makes it look abnormal or normal.")

h("Questions", 2)
for q in ("In Assignment 1 we removed duplicates. Why do we keep repeated sequences here, and why report unseen sequences separately?",
          "Does your RNN use the order of events? Use the order test to answer.",
          "What would go wrong without pack_padded_sequence?"):
    p(q, justify=False).runs[0].bold = True
    team("Answer with your own numbers.")

h("Part 3: handover")
h("Prediction tool", 2)
p("predict.py reads a CSV with a column url or events, loads the saved model and its validation threshold on the CPU and "
  "adds the columns score and alert. It was run on the red-team URLs and on 20 random test blocks. The 20 blocks "
  "contained no anomaly; all 20 were scored as normal.")
h("Forecast", 2)
team("Expected PR-AUC and alerts per 10,000 for (a) new URLs from unseen domains and (b) new log blocks. Justify each "
     "number with a test result; Appendix A, 3.2 shows the alert rates that test recall and FPR give.")
h("CISO brief", 2)
team("100-150 words: which detectors to deploy, expected false alarms per 10,000 emails, the main weakness from 1.4, "
     "one next step.")
h("Question", 2)
p("Why could your detectors perform worse on real new traffic than on your test split, even with a correct split?",
  justify=False).runs[0].bold = True
team("Answer.")

h("Discussion, limitations and conclusion")
p("Limitations: the URL scores mostly reflect the data format, so they do not estimate performance on real mail; the "
  "Domain column is a host name, so subdomains of one site can fall into different splits; the CNN reads only the first "
  f"{P1['L']} characters; each model was trained with one seed; the HDFS results come from one cluster and one sample.")
team("A short conclusion in your own words.")

h("References")
for ref in ("[1] A. Prasad and S. Chandra, \"PhiUSIIL: A diverse security profile empowered phishing URL detection framework "
            "based on similarity index and incremental learning,\" Computers & Security, vol. 136, art. 103545, 2024, doi: 10.1016/j.cose.2023.103545.",
            "[2] J. Zhu, S. He, P. He, J. Liu and M. R. Lyu, \"Loghub: A large collection of system log datasets for "
            "AI-driven log analytics,\" in Proc. IEEE ISSRE, 2023, pp. 355-366, doi: 10.1109/ISSRE59848.2023.00071.",
            "[3] W. Xu, L. Huang, A. Fox, D. Patterson and M. Jordan, \"Detecting large-scale system problems by mining "
            "console logs,\" in Proc. ACM SOSP, 2009."):
    p(ref, justify=False)

doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
h("Appendix A: screenshots")
for i, (name, step, _, counter, caption) in enumerate(CELLS, 1):
    path = HERE / "evidence" / f"{name}.png"
    w, hgt = Image.open(path).size
    cap = doc.add_paragraph(f"A{i}. Step {step}: {caption} (cell [{counter}])", style="Caption")
    cap.paragraph_format.keep_with_next = True
    width = min(16.5, 23.0 * w / hgt)
    doc.add_picture(str(path), width=Cm(width))

h("Appendix B: contributions and AI disclosure")
team("Who did what, with commit hashes.")
p("AI disclosure. The instructor allows generative AI for this assignment. Claude (Anthropic, Claude Code) wrote the "
  "code of the notebooks, predict.py and the search tool, ran the training, proposed the ten red-team URLs and drafted "
  "the descriptive text, tables and figures of this report.")
team("State which URLs you changed or wrote yourselves, which parts of this report you wrote, and how you checked the "
     "code and numbers.")

doc.save(OUT)
print("saved", OUT)
