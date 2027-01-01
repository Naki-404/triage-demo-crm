"""Write the Word draft of the Midterm report. Every result of ours is read from results/results.json.

Red [Team] blocks are for the team to write. Once the .docx has been edited by hand it is the master copy,
so an existing file is replaced only when the script is called with --overwrite.
"""
import json
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).resolve().parent
RESULTS = HERE.parent / "results"
OUT = HERE / "DLC_Midterm_KimTilektes_report.docx"
TITLE = "Phishing Detection on Unseen Domains: Data, Split and Baselines"
RED = RGBColor(0xBF, 0, 0)

if OUT.exists() and "--overwrite" not in sys.argv:
    sys.exit(f"{OUT.name} exists and may hold your text. Run with --overwrite to replace it.")

R = json.loads((RESULTS / "results.json").read_text(encoding="utf-8"))
DATA, SET = R["dataset"], R["settings"]
CLEAN = R["cleaning"]
TRAIN, VAL, TEST = R["split"]
LR, MLP = R["baselines"]
RAW, RANDOM, OURS = R["audit"]
ROT = R["rotation"]
WWW, PATH, INDEX = R["shortcuts"]
COPIES = ("exact duplicates", "near duplicates (differ only in digits)", "rows from a shared domain")
assert all(check[key] == 0 for check in R["leakage_checks"] for key in COPIES)      # Section 2 says "0" three times
mean = {name: sum(row[name] for row in ROT) / len(ROT) for name in ("random split", "split by domain")}
higher = sum(row["difference"] > 0 for row in ROT)

doc = Document()
doc.core_properties.author = doc.core_properties.last_modified_by = "Team KimTilektes"
doc.core_properties.title, doc.core_properties.comments = TITLE, ""
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Cm(2)
sec.footer_distance = Cm(1)
for name, size, before, after in (("Normal", 11, 0, 4), ("Title", 16, 0, 4), ("Heading 1", 13, 10, 3), ("Caption", 10, 4, 3)):
    style = doc.styles[name]
    style.font.name, style.font.size = "Times New Roman", Pt(size)
    fonts = style.element.get_or_add_rPr().get_or_add_rFonts()
    fonts.set(qn("w:eastAsia"), "Times New Roman")
    for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:cstheme", "w:eastAsiaTheme"):
        fonts.attrib.pop(qn(attr), None)
    style.paragraph_format.space_before, style.paragraph_format.space_after = Pt(before), Pt(after)
    style.paragraph_format.line_spacing = 1.0
    if name != "Normal":
        style.font.color.rgb = RGBColor(0, 0, 0)
for border in doc.styles["Title"].element.findall(f".//{qn('w:pBdr')}"):
    border.getparent().remove(border)

n_tab = n_fig = 0


def add_runs(par, text, size=None, color=None):
    """Put text into a paragraph; **word** becomes bold."""
    for i, piece in enumerate(re.split(r"\*\*", text)):
        if piece:
            run = par.add_run(piece)
            run.bold = True if i % 2 else None
            if size:
                run.font.size = Pt(size)
            if color:
                run.font.color.rgb = color
    return par


def p(text, size=None):
    par = add_runs(doc.add_paragraph(), text, size)
    par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    return par


def team(text):
    return add_runs(doc.add_paragraph(), "**[Team]** " + text, color=RED)


def line(cell, **edges):
    """Draw borders of a cell, for example top=8 (in eighths of a point)."""
    borders = OxmlElement("w:tcBorders")
    for edge in ("top", "bottom"):
        if edge in edges:
            el = OxmlElement(f"w:{edge}")
            for key, value in (("val", "single"), ("sz", str(edges[edge])), ("space", "0"), ("color", "404040")):
                el.set(qn(f"w:{key}"), value)
            borders.append(el)
    cell._tc.get_or_add_tcPr().append(borders)


def table(caption, header, rows, widths, text_columns=1):
    """A table with three lines; the columns after the first text_columns hold centred numbers."""
    global n_tab
    if caption:
        n_tab += 1
        doc.add_paragraph(f"Table {n_tab}. {caption}", style="Caption").paragraph_format.keep_with_next = True
    grid = [header, *rows] if header else rows
    t = doc.add_table(rows=len(grid), cols=len(widths))
    t.alignment, t.autofit = WD_TABLE_ALIGNMENT.CENTER, False
    margins = OxmlElement("w:tblCellMar")
    for side in ("left", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), "60")
        el.set(qn("w:type"), "dxa")
        margins.append(el)
    t._tbl.tblPr.append(margins)
    for i, row in enumerate(grid):
        props = t.rows[i]._tr.get_or_add_trPr()
        props.append(OxmlElement("w:cantSplit"))
        if header and i == 0:
            props.append(OxmlElement("w:tblHeader"))
        for j, value in enumerate(row):
            cell = t.cell(i, j)
            cell.width = Cm(widths[j])
            par = cell.paragraphs[0]
            add_runs(par, f"**{value}**" if header and i == 0 else str(value), size=9.5)
            par.paragraph_format.space_after = Pt(1)
            par.paragraph_format.keep_with_next = i < len(grid) - 1
            if j >= text_columns:
                par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            edges = {"top": 8} if i == 0 else {}
            if header and i == 0:
                edges["bottom"] = 4
            if i == len(grid) - 1:
                edges["bottom"] = 8
            line(cell, **edges)
    gap = doc.add_paragraph().paragraph_format
    gap.space_after, gap.line_spacing = Pt(0), 0.6


def figure(name, caption, width, alt):
    global n_fig
    n_fig += 1
    doc.add_picture(str(RESULTS / name), width=Cm(width))
    doc.inline_shapes[-1]._inline.docPr.set("descr", alt)
    par = doc.paragraphs[-1]
    par.alignment, par.paragraph_format.keep_with_next = WD_ALIGN_PARAGRAPH.CENTER, True
    par.paragraph_format.space_after = Pt(0)
    doc.add_paragraph(f"Figure {n_fig}. {caption}", style="Caption").alignment = WD_ALIGN_PARAGRAPH.CENTER


def classes(rows, legitimate, phishing):
    return f"{rows:,}: legitimate {legitimate:,} ({legitimate / rows:.1%}), phishing {phishing:,} ({phishing / rows:.1%})"


def scores(m):
    return [f"{m[key]:.4f}" for key in ("PR-AUC", "F1", "precision", "recall", "FPR")]


footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
for kind, text in (("begin", None), (None, "PAGE"), ("end", None)):
    el = OxmlElement("w:fldChar" if kind else "w:instrText")
    if kind:
        el.set(qn("w:fldCharType"), kind)
    else:
        el.text = text
    footer.add_run()._r.append(el)

doc.add_paragraph(TITLE, style="Title").alignment = WD_ALIGN_PARAGRAPH.CENTER
team("Full names of both members. Team KimTilektes.").alignment = WD_ALIGN_PARAGRAPH.CENTER
p("Astana IT University. Deep Learning in Cybersecurity, research project, Midterm.").alignment = WD_ALIGN_PARAGRAPH.CENTER

doc.add_heading("1 Key contributions and literature review", 1)
p("**Research question.** Once the format shortcuts of the dataset are removed, does a character-level neural network "
  "find phishing on domains it has never seen better than a classical model?")
p("**Hypothesis.** On unseen domains a character-level CNN reaches a higher PR-AUC than TF-IDF with logistic regression. "
  "The idea comes from a short pilot on part of this dataset. It will be tested at the Endterm on the split saved here.")
p("**Main metric.** PR-AUC on the test part, with phishing as the positive class. It needs no threshold and suits classes "
  f"of unequal size. Random guessing would give {TEST['phishing share']:.3f}, the share of phishing.")
team("Check that you agree with the question and the hypothesis and can defend both. The last row of Table 1 points in the "
     f"same direction (0.908 against 0.898), but our tuned baseline already has {LR['PR-AUC']:.3f}, so the gain may be small.")
p("**Key contributions.**").paragraph_format.keep_with_next = True
team("Two or three points in your own words. What this project adds: (a) one fixed split with no copies, no names that "
     "differ only in digits and no shared domains between the parts, saved as row numbers; (b) an audit that changes the "
     f"input and the split one at a time and is repeated on {len(ROT)} test parts; (c) two baselines whose settings and thresholds "
     "come from validation data. Do not claim to be the first to remove the shortcuts or to split by domain: [7] did both in "
     f"December 2026 and also kept {CLEAN[-1]['rows left']:,} host names.")
p("**Literature review.** Table 1 lists published results on the same dataset, PhiUSIIL [1]: what the model reads, how the "
  "data was split and what was reported.").paragraph_format.keep_with_next = True
table("Published results on PhiUSIIL", ["Study", "The model reads", "Split", "Reported result"], [
    ["Srinivasan and Redhu, 2026 [2]", "whole URL; character CNN", "random, 80:20", "F1 0.998"],
    ["Ahamed et al., 2026 [3]", "whole URL; four models", "by host name",
     "accuracy: logistic regression 0.996, character CNN 0.998, BERT 0.998"],
    ["Butt et al., 2026 [4]", "URL features; four models", "random",
     "macro F1: all features 0.999, seven format features alone 0.993, host name features 0.80 to 0.83"],
    ["Kabir et al., 2026 [5]", "features; five models", "five folds, by domain where possible",
     "four models reach 100% accuracy, a one-line rule 99.68%; without the shortcut URL-based models fall to 84.9 to 86.0%"],
    ["Jasim, 2026 [6]", "URL without scheme and www.; character CNN", "by registered domain",
     "accuracy falls from 0.999 to 0.901 when scheme and www. are removed"],
    ["Sevri, 2026 [7]", "host name only; seven models", "five folds, by registered domain",
     "PR-AUC: logistic regression on n-grams 0.898, character CNN 0.908, n-grams with 19 host features 0.919"],
], [3.6, 4.1, 3.3, 6.0], text_columns=4)
team("About ten sentences in your own words. Group the studies by idea, do not retell them one by one. Who reads the whole "
     "URL and reports 99%? What happens when the format is removed? What did [7] find for neural and linear models? Where do "
     "character-level CNNs for URLs come from [8], [9]? Which pitfalls from [10] apply to this dataset? What is still open, "
     "and what do you do about it?")

doc.add_heading("2 Data and splits", 1)
table("Dataset card", None, [
    ["**Source**", "PhiUSIIL Phishing URL Dataset [1], UCI Machine Learning Repository, archive.ics.uci.edu/dataset/967"],
    ["**Licence**", "CC BY 4.0"],
    ["**Time period**", "no exact dates; published in August 2023, and the authors say that the URLs are mostly from 2023"],
    ["**Rows in the file**", classes(DATA["rows"], DATA["legitimate"], DATA["phishing"])],
    ["**After cleaning**", classes(CLEAN[-1]["rows left"], sum(s["legitimate"] for s in R["split"]),
                                   sum(s["phishing"] for s in R["split"]))],
    ["**Input**", f"one text string per row, the host name; the other {CLEAN[0]['columns removed']} of {DATA['columns']} "
                  "columns are not used"],
    ["**Missing values**", f"{DATA['missing_values']}"],
    ["**Duplicates**", f"{CLEAN[2]['rows removed']:,} repeated URLs, then {CLEAN[4]['rows removed']:,} repeated host names"],
    ["**Wrong labels**", f"{DATA['host_names_with_both_labels']} host names are marked both as phishing and as legitimate; "
                         "the other labels were not checked"],
], [3.2, 13.8], text_columns=2)
p(f"**Shortcuts.** In this file every legitimate URL starts with https://www. and none has a path after the host name. Among "
  f"phishing URLs the shares are {WWW['phishing']:.1%} and {PATH['phishing']:.1%}. One rule, \"no https://www. at the start means "
  f"phishing\", is right for {R['one_rule_accuracy']:.2%} of the rows. The ready-made feature URLSimilarityIndex equals 100 for "
  f"every legitimate URL and for {INDEX['phishing']:.1%} of the phishing URLs. These traits show how the file was built, not what "
  "phishing looks like. So we use none of the ready-made features and reduce every URL to its host name: "
  "https://www.shop.example.com/a?b=1 becomes shop.example.com.")
table("Cleaning steps in order", ["Step", "Rows removed", "Columns removed", "Rows left"],
      [[c["step"], f"{c['rows removed']:,}", c["columns removed"], f"{c['rows left']:,}"] for c in CLEAN], [9.2, 2.5, 2.9, 2.4])
p("**Split by domain.** A random split would put addresses of one hosting service, for example web.app, into both the training "
  "and the test part, and the model would recognise the service, so all addresses of one registered domain stay in one part. "
  "Domains that differ only in digits (shop1.top and shop2.top) also stay together. As the registered domain we take the last "
  f"two labels of the host name, or three for endings such as co.uk. StratifiedGroupKFold with seed {SET['seed']} cuts the data "
  f"into {len(ROT)} parts with equal class shares. The two parts that depend least on a single domain are the test and the "
  "validation part, the other five are the training part.")
table("Size and class counts of the parts", ["Part", "Rows", "Domains", "Legitimate", "Phishing", "Share of phishing"],
      [[name, *(f"{s[key]:,}" for key in ("rows", "domains", "legitimate", "phishing")), f"{s['phishing share']:.1%}"]
       for name, s in (("training", TRAIN), ("validation", VAL), ("test", TEST))], [3, 2.6, 2.6, 2.6, 2.6, 3.2])
p("The row numbers of all three parts are saved in splits/ and uploaded with the notebook. The notebook rebuilds the split and "
  "stops if it differs from these files. The Endterm uses the same files.")
p("**Leakage checks.** Two sources of leakage are possible in this dataset: copies (the same host name, or one that differs only "
  "in digits, in two parts) and shared domains (addresses of one registered domain in two parts). The code counts both for every "
  "pair of parts and finds 0 exact copies, 0 near copies and 0 rows from a shared domain. The vocabulary, the IDF weights, the "
  "list of characters and the input length come from the training part only.")

doc.add_heading("3 Baselines", 1)
p("Both models read the same host names and run on the CPU. Settings and thresholds are chosen on the validation part. Nothing is "
  "tuned on the test part.")
p("**TF-IDF with logistic regression** (scikit-learn [11]). A host name becomes the TF-IDF weights of its character fragments. Two "
  "fragment lengths (2 to 4 and 3 to 5 characters) and three strengths of regularisation were compared. Fragments of "
  f"{SET['fragment_length'][0]} to {SET['fragment_length'][1]} characters with alpha = {SET['alpha']:g} had the best validation "
  f"PR-AUC, {R['validation_pr_auc'][LR['model']]:.4f}. The vocabulary holds {SET['fragments']:,} fragments.")
p(f"**MLP** (PyTorch [12]). Each of the first {SET['mlp_input_length']} characters of a host name becomes a vector of 16 values, and "
  f"a hidden layer of 128 units with ReLU and dropout of 0.3 reads all of them at once ({SET['mlp_parameters']:,} parameters). "
  f"{SET['mlp_input_length']} is the 95th percentile of the training lengths. The optimiser is Adam with a learning rate of 0.001 "
  "and batches of 512. Training stops when the validation PR-AUC has not improved for two epochs; epoch "
  f"{SET['mlp_best_epoch']} was the best with {R['validation_pr_auc']['MLP']:.4f}.")
p("The threshold of each model is the one with the best F1 on the validation part: "
  f"{R['thresholds'][LR['model']]:.4f} for logistic regression and {R['thresholds']['MLP']:.4f} for the MLP.")
table(f"Both baselines on the test part ({TEST['rows']:,} host names)",
      ["Model", "PR-AUC", "F1", "Precision", "Recall", "FPR", "Training time, s", "Inference time per 1,000, ms"],
      [[m["model"], *scores(m), f"{m['training time, s']:.1f}", f"{m['inference, ms per 1,000']:.1f}"] for m in (LR, MLP)],
      [4.7, 1.6, 1.5, 1.8, 1.5, 1.5, 1.7, 2.7])
p(f"Logistic regression misses {LR['FN']:,} of the {TEST['phishing']:,} phishing host names and flags {LR['FP']:,} of the "
  f"{TEST['legitimate']:,} legitimate ones. The MLP misses {MLP['FN']:,} and flags {MLP['FP']:,}. The inference time is the median "
  "of 20 runs, from the text to the probability.")
figure("pr_curves.png", "Precision and recall on the test part for every threshold", 10.5,
       "Precision-recall curves of both baselines on the test part; logistic regression lies above the MLP")
team("3 to 5 sentences. Which model is better, and on which measures? How much phishing does each model miss, and how many "
     "legitimate names does it flag? What must the main model improve at the Endterm, and which number must it beat?")

doc.add_heading("4 Extension M1: leakage audit", 1)
p("The classical baseline is trained again with the same settings. Only the input and the split change, one at a time. Near copies "
  "are rows that differ only in digits from a training row.")
table("The same model with other inputs and splits",
      ["Input and split", "Test rows", "PR-AUC", "F1", "Precision", "Recall", "FPR", "Exact copies", "Near copies",
       "Rows from a shared domain"],
      [[label, f"{a['test rows']:,}", *scores(a), *(f"{a[key]:,}" for key in COPIES)]
       for label, a in (("raw URLs, random split", RAW), ("host names, random split", RANDOM),
                        ("host names, split by domain (ours)", OURS))],
      [3.6, 1.35, 1.55, 1.4, 1.75, 1.45, 1.4, 1.25, 1.25, 2.0])
p(f"One split can be lucky, so the last two rows were repeated with each of the {len(ROT)} parts as the test part. The mean PR-AUC is "
  f"{mean['random split']:.4f} with the random split and {mean['split by domain']:.4f} with the split by domain. The random split is "
  f"higher on {higher} of {len(ROT)} parts.")
figure("leakage_audit.png", f"PR-AUC of the classical baseline, one dot for each of the {len(ROT)} test parts", 10.5,
       "Dot plot: the seven results of the random split lie slightly to the right of the split by domain")
team("3 to 5 sentences. Which change lowers the result more, the input or the split? Why does the split by domain change so "
     "little once every host name is kept only once (compare rows and domains in Table 4)? What does the first row of Table 6 say "
     "about the 99% results in Table 1?")

doc.add_heading("Contribution statement", 1)
team("One line for each member: who did what (data and split, baselines, leakage audit, report, slides).")

doc.add_heading("AI-use statement", 1)
p("Claude (Anthropic) was used in Claude Code for the following work.").paragraph_format.keep_with_next = True
table(None, ["Used for", "How the result was checked"], [
    ["Comparing the topics, a short pilot, the first wording of the question and the hypothesis",
     "The numbers of the pilot are not used here; the hypothesis will be tested at the Endterm"],
    ["Code of the notebook: cleaning, split, leakage checks, both baselines, leakage audit",
     "Two runs from top to bottom gave the same results; the split is rebuilt and compared in every run"],
    ["Search for related work, Table 1 and the references",
     "Every reference was found at its publisher, in Crossref or on arXiv; the numbers come from the papers or their abstracts"],
    ["Descriptive text, tables and figures of this report, the slides",
     "A script reads our results from the file that the notebook writes"],
    ["A demo page with both models in our own web application",
     "Same verdicts as in Python for 5,000 test host names"],
], [8.0, 9.0], text_columns=2)
team("Add who allowed AI-written code and when, how you checked the work yourselves (cells you ran, numbers you compared, papers "
     "you read) and any other AI tool you used.")

doc.add_heading("References", 1)
for i, ref in enumerate((
        "A. Prasad and S. Chandra, \"PhiUSIIL: A diverse security profile empowered phishing URL detection framework based on "
        "similarity index and incremental learning,\" Computers & Security, vol. 136, art. 103545, 2024, "
        "doi: 10.1016/j.cose.2023.103545.",
        "L. Srinivasan and V. Redhu, \"Deep learning-based phishing detection for cyber threat intelligence: Development and "
        "evaluation of the Phishing Guard system,\" Journal of Advance Research in Computer Science & Engineering, vol. 11, no. 1, "
        "pp. 33-45, 2026, doi: 10.61841/eja5n288.",
        "T. Ahamed, S. C. Kakon, F. Al Farid, J. Uddin and H. B. Abdul Karim, \"An integrated evaluation protocol for adversarial "
        "robustness, generalization, and explanation stability in URL-based phishing detection,\" Frontiers in Computer Science, "
        "vol. 8, art. 1834407, 2026, doi: 10.3389/fcomp.2026.1834407.",
        "A. U. R. Butt et al., \"Does phishing detection transfer? A cross-dataset audit of lexical URL classifiers, dataset "
        "artifacts and calibrated abstention,\" International Journal of Advanced Computer Science and Applications, vol. 17, "
        "no. 11, pp. 1170-1181, 2026, doi: 10.14569/IJACSA.2026.0171197.",
        "M. A. Kabir et al., \"Beyond a single benchmark: A multi-dataset evaluation of machine learning classifiers for phishing "
        "website detection,\" Mesopotamian Journal of CyberSecurity, vol. 6, no. 1, pp. 62-80, 2026, "
        "doi: 10.68212/2958-6542.1134.",
        "M. R. Jasim, \"Mitigating false-positive cascades in URL-based phishing detection: A structure-factorized character encoder "
        "with identity-preserving consistency regularization,\" Journal of Al-Farabi for Engineering Sciences, vol. 5, no. 1, "
        "pp. 595-606, 2026, doi: 10.59746/qh2b6881.",
        "M. Sevri, \"Host-level phishing URL detection by shallow fusion of lexical features and character n-grams,\" Bilişim "
        "Teknolojileri Dergisi, vol. 19, special issue, pp. 21-34, 2026, doi: 10.17671/gazibtd.2085445.",
        "J. Saxe and K. Berlin, \"eXpose: A character-level convolutional neural network with embeddings for detecting malicious "
        "URLs, file paths and registry keys,\" arXiv:1702.08568, 2017.",
        "H. Le, Q. Pham, D. Sahoo and S. C. H. Hoi, \"URLNet: Learning a URL representation with deep learning for malicious URL "
        "detection,\" arXiv:1802.03162, 2018.",
        "D. Arp et al., \"Dos and don'ts of machine learning in computer security,\" in Proc. 31st USENIX Security Symposium, 2022, "
        "pp. 3971-3988.",
        "F. Pedregosa et al., \"Scikit-learn: Machine learning in Python,\" Journal of Machine Learning Research, vol. 12, "
        "pp. 2825-2830, 2011.",
        "A. Paszke et al., \"PyTorch: An imperative style, high-performance deep learning library,\" in Advances in Neural "
        "Information Processing Systems 32, 2019."), 1):
    par = add_runs(doc.add_paragraph(), f"[{i}] {ref}", size=9.5)
    par.paragraph_format.space_after = Pt(1)
    par.paragraph_format.left_indent, par.paragraph_format.first_line_indent = Cm(0.7), Cm(-0.7)

doc.save(OUT)
print("saved", OUT.name)
