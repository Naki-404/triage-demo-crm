"""Write the Word version of the report from main.tex, so both versions carry the same text, numbers, tables and figures.

The converter knows only the LaTeX that main.tex uses; an unknown command stops it instead of being dropped silently.
Red [Team] blocks stay red. Run build_assets.py first (it writes the numbers, the tables and the PNG plots).

    .venv\\Scripts\\python report\\build_docx.py
"""
from __future__ import annotations

import re
from dataclasses import dataclass, replace
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE / "DLC_A1_report.docx"
TEAM_RED = RGBColor(0xBF, 0x00, 0x00)  # red!75!black in main.tex
FONT, MONO = "Times New Roman", "Consolas"
TEXT_WIDTH_CM = 16.0
MAX_FIGURE_HEIGHT_CM = 21.5


# ------------------------------------------------------------------------------------------------ source

def braced(s: str, i: int) -> tuple[str, int]:
    """The content of the {...} group that starts at s[i], and the index after it."""
    if s[i] != "{":
        raise ValueError(f"expected '{{' at {s[i:i + 40]!r}")
    depth = 0
    for j in range(i, len(s)):
        if s[j] == "\\":
            continue
        if s[j] == "{" and s[j - 1] != "\\":
            depth += 1
        elif s[j] == "}" and s[j - 1] != "\\":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
    raise ValueError(f"unbalanced braces at {s[i:i + 40]!r}")


def args(s: str, i: int, n: int) -> tuple[list[str], int]:
    out = []
    for _ in range(n):
        while s[i].isspace():
            i += 1
        a, i = braced(s, i)
        out.append(a)
    return out, i


def strip_comments(s: str) -> str:
    return "\n".join(re.sub(r"(?<!\\)%.*$", "", line) for line in s.splitlines())


def load_source() -> str:
    tex = strip_comments((HERE / "main.tex").read_text(encoding="utf-8"))
    numbers = dict(re.findall(r"\\newcommand\{\\(\w+)\}\{(.*)\}", (HERE / "generated" / "numbers.tex").read_text(encoding="utf-8")))
    body = tex[tex.index("\\begin{document}") + len("\\begin{document}"):tex.index("\\end{document}")]
    body = re.sub(r"\\tablerows\{(\w+)\}", lambda m: (HERE / "generated" / f"{m.group(1)}.tex").read_text(encoding="utf-8"), body)
    for name in sorted(numbers, key=len, reverse=True):
        body = re.sub(r"\\" + name + r"(?![A-Za-z])(\{\})?", lambda _m, v=numbers[name]: v.replace("\\", "\\\\"), body)
    return body


# ------------------------------------------------------------------------------------------------ inline text

@dataclass(frozen=True)
class Fmt:
    italic: bool = False
    bold: bool = False
    mono: bool = False
    red: bool = False
    sup: bool = False
    size: float | None = None


Run = tuple[str, Fmt]
CHARS = {",": "\u202f", " ": " ", "_": "_", "%": "%", "&": "&", "#": "#", "$": "$", "{": "{", "}": "}"}
ACCENTS = {("'", "e"): "é", ("'", "E"): "É", ("'", "a"): "á", ("`", "e"): "è", ('"', "o"): "ö", ('"', "u"): "ü"}


class Refs:
    def __init__(self) -> None:
        self.labels: dict[str, str] = {}
        self.cites: dict[str, int] = {}


REFS = Refs()


def inline(s: str, fmt: Fmt = Fmt()) -> list[Run]:
    runs: list[Run] = []
    i = 0
    s = re.sub(r"\s+", " ", s)

    def put(text: str, f: Fmt = fmt) -> None:
        if runs and runs[-1][1] == f:
            runs[-1] = (runs[-1][0] + text, f)
        else:
            runs.append((text, f))

    while i < len(s):
        c = s[i]
        if c == "\\":
            m = re.match(r"\\([A-Za-z]+)\s?", s[i:])
            if not m:
                nxt = s[i + 1]
                if nxt == "\\":
                    put("\n"); i += 2
                elif nxt in "'`\"":
                    put(ACCENTS[(nxt, s[i + 2])]); i += 3
                elif nxt in CHARS:
                    put(CHARS[nxt]); i += 2
                else:
                    raise ValueError(f"unknown escape {s[i:i + 10]!r}")
                continue
            name, j = m.group(1), i + len(m.group(0))
            if name in ("textit", "emph", "textbf", "texttt", "url"):
                (a,), i = args(s, j, 1)
                f = {"textit": replace(fmt, italic=not fmt.italic), "emph": replace(fmt, italic=not fmt.italic),
                     "textbf": replace(fmt, bold=True), "texttt": replace(fmt, mono=True), "url": replace(fmt, mono=True)}[name]
                for t, ff in inline(a, f):
                    put(t, ff)
            elif name == "color":
                (_,), i = args(s, j, 1)
                fmt = replace(fmt, red=True)
            elif name == "cite":
                (a,), i = args(s, j, 1)
                put(", ".join(f"[{REFS.cites[k.strip()]}]" for k in a.split(",")))
            elif name == "ref":
                (a,), i = args(s, j, 1)
                put(REFS.labels[a])
            elif name == "label":
                _, i = args(s, j, 1)
            elif name == "textmu":
                put("µ"); i = j
            elif name == "quad":
                put("\u2003"); i = j
            elif name == "smallskip":
                i = j
            else:
                raise ValueError(f"unknown command \\{name}")
            continue
        if c == "{":
            a, i = braced(s, i)
            for t, ff in inline(a, fmt):
                put(t, ff)
            continue
        if c == "$":
            end = s.index("$", i + 1)
            for t, ff in math(s[i + 1:end], fmt):
                put(t, ff)
            i = end + 1
            continue
        if s.startswith("``", i):
            put("\u201c"); i += 2; continue
        if s.startswith("''", i):
            put("\u201d"); i += 2; continue
        if s.startswith("---", i):
            put("\u2014"); i += 3; continue
        if s.startswith("--", i):
            put("\u2013"); i += 2; continue
        if c == "~":
            put("\u00a0"); i += 1; continue
        put(c); i += 1
    return runs


def math(s: str, fmt: Fmt) -> list[Run]:
    out: list[Run] = []
    i = 0
    words = {"log": "log", "pm": "\u00b1", "Delta": "\u0394", "times": "\u00d7"}
    while i < len(s):
        c = s[i]
        if c == "\\":
            m = re.match(r"\\([A-Za-z]+)", s[i:])
            if not m or m.group(1) not in words:
                raise ValueError(f"unknown math {s!r}")
            out.append((words[m.group(1)], fmt)); i += len(m.group(0))
        elif c == "^":
            a, i = braced(s, i + 1) if s[i + 1] == "{" else (s[i + 1], i + 2)
            out.append((a.replace("-", "\u2212"), replace(fmt, sup=True)))
        elif c == "-":
            out.append(("\u2212", fmt)); i += 1
        elif c in "+=":
            out.append((f" {c} ", fmt)); i += 1
        elif c.isalpha():
            out.append((c, replace(fmt, italic=True))); i += 1
        elif c != " ":
            out.append((c, fmt)); i += 1
        else:
            i += 1
    return out


def write_runs(p, runs: list[Run], size: float | None = None) -> None:
    for text, f in runs:
        parts = text.split("\n")
        for k, part in enumerate(parts):
            if k:
                p.add_run().add_break()
            if not part:
                continue
            r = p.add_run(part)
            r.italic, r.bold = f.italic or None, f.bold or None
            if f.mono:
                r.font.name = MONO
            if f.red:
                r.font.color.rgb = TEAM_RED
            if f.sup:
                r.font.superscript = True
            if size or f.size:
                r.font.size = Pt(size or f.size)


# ------------------------------------------------------------------------------------------------ blocks

BLOCKS = ("section", "subsection", "team", "question", "evidence", "title", "author", "maketitle", "clearpage", "onecolumn",
          "appendices", "renewcommand", "setcounter", "label", "bibitem")


def statements(body: str):
    """Top-level pieces of the document body: (kind, payload)."""
    i, para = 0, []

    def flush():
        text = "".join(para).strip()
        para.clear()
        return ("para", text) if text else None

    while i < len(body):
        if re.match(r"\n[ \t]*\n", body[i:i + 80]):
            if (p := flush()):
                yield p
            i += 1
            continue
        m = re.match(r"\\begin\{(\w+\*?)\}", body[i:])
        if m:
            if (p := flush()):
                yield p
            env = m.group(1)
            end = body.index(f"\\end{{{env}}}", i)
            yield ("env:" + env.rstrip("*"), body[i + len(m.group(0)):end])
            i = end + len(f"\\end{{{env}}}")
            continue
        m = re.match(r"\\([A-Za-z]+)", body[i:])
        if m and m.group(1) in BLOCKS:
            if (p := flush()):
                yield p
            name, j = m.group(1), i + len(m.group(0))
            n = {"section": 1, "subsection": 1, "team": 1, "question": 1, "evidence": 3, "title": 1, "author": 1, "label": 1,
                 "renewcommand": 2, "setcounter": 2}.get(name, 0)
            a, i = args(body, j, n) if n else ([], j)
            yield (name, a)
            continue
        para.append(body[i])
        i += 1
    if (p := flush()):
        yield p


def tabular(env: str) -> tuple[str, str, str, list[list[str]]]:
    caption, i = args(env, env.index("\\caption") + len("\\caption"), 1)
    label = re.search(r"\\label\{([^}]+)\}", env).group(1)
    start = env.index("\\begin{tabular}") + len("\\begin{tabular}")
    (spec,), k = args(env, start, 1)
    body = env[k:env.index("\\end{tabular}")]
    body = re.sub(r"\\(toprule|midrule|bottomrule)|\\cmidrule\([^)]*\)\{[^}]*\}", "", body)
    rows = [[c.strip() for c in re.split(r"(?<!\\)&", r)] for r in re.split(r"\\\\", body) if r.strip()]
    return caption[0], label, spec, rows


def col_align(spec: str) -> list[str]:
    spec = re.sub(r"@\{\}|>\{[^}]*\}", "", spec)
    return ["l" if t.startswith("p") else t for t in re.findall(r"p\{[^}]*\}|[lrc]", spec)]


def number_labels(items) -> None:
    tables = figures = appendix_figures = 0
    sections = appendix = 0
    in_appendix = False
    for kind, a in items:
        if kind == "appendices":
            in_appendix = True
        elif kind == "section":
            if in_appendix:
                appendix += 1
            else:
                sections += 1
        elif kind == "env:table":
            tables += 1
            REFS.labels[tabular(a)[1]] = str(tables)
        elif kind == "env:figure":
            figures += 1
            REFS.labels[re.search(r"\\label\{([^}]+)\}", a).group(1)] = str(figures)
        elif kind == "evidence":
            appendix_figures += 1
            REFS.labels[a[2]] = f"A{appendix_figures}"
        elif kind == "env:thebibliography":
            for n, key in enumerate(re.findall(r"\\bibitem\{([^}]+)\}", a), 1):
                REFS.cites[key] = n


# ------------------------------------------------------------------------------------------------ Word

def set_cell_border(cell, **edges) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.find(qn("w:tcBorders"))
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    for edge, size in edges.items():
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single" if size else "nil")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "000000")
        borders.append(el)


def table_layout(table, widths_cm: list[float]) -> None:
    """Fixed column widths and narrow cell padding, so Word keeps the widths instead of fitting the contents."""
    tbl_pr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl_pr.append(layout)
    margins = OxmlElement("w:tblCellMar")
    for edge in ("left", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:w"), "57")  # 0.1 cm
        el.set(qn("w:type"), "dxa")
        margins.append(el)
    tbl_pr.append(margins)
    for col, w in zip(table._tbl.tblGrid.findall(qn("w:gridCol")), widths_cm):
        col.set(qn("w:w"), str(round(w / 2.54 * 1440)))


def no_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "nil")
        borders.append(el)
    tbl_pr.append(borders)


def caption(doc, prefix: str, text: str, above: bool) -> None:
    p = doc.add_paragraph(style="Caption")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = above
    r = p.add_run(prefix + ". ")
    r.bold = True
    write_runs(p, inline(text))


def add_table(doc, env: str) -> None:
    cap, label, spec, rows = tabular(env)
    caption(doc, f"Table {REFS.labels[label]}", cap, above=True)
    align = col_align(spec)
    ncols = len(align)
    size = 8 if ncols >= 9 else 9
    header_rows = 2 if any("multicolumn" in c for c in rows[0]) else 1
    fracs = [float(x) for x in re.findall(r"p\{([\d.]+)\\columnwidth\}", spec)]
    if len(fracs) == ncols:
        widths = [TEXT_WIDTH_CM * f / sum(fracs) for f in fracs]
    else:
        def plain(t: str) -> str:
            return re.sub(r"\\\w+|[{}$]", "", t)
        data = [max((len(plain(r[k])) for r in rows[header_rows:] if k < len(r)), default=0) for k in range(ncols)]
        words = [max((len(w) for r in rows[:header_rows] if k < len(r) and "multicolumn" not in r[k] for w in plain(r[k]).split()), default=0)
                 for k in range(ncols)]
        weights = [max(5, d + 1, w + 1) for d, w in zip(data, words)]
        weights[0] = min(weights[0], 18)  # a long label may wrap; figures may not
        widths = [TEXT_WIDTH_CM * w / sum(weights) for w in weights]
    table = doc.add_table(rows=len(rows), cols=ncols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    no_table_borders(table)
    table_layout(table, widths)
    for ri, row in enumerate(rows):
        cells = table.rows[ri].cells
        ci = 0
        for raw in row:
            m = re.match(r"\\multicolumn\{(\d+)\}\{\w\}\{(.*)\}$", raw)
            span, raw = (int(m.group(1)), m.group(2)) if m else (1, raw)
            cell = cells[ci].merge(cells[ci + span - 1]) if span > 1 else cells[ci]
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if span > 1 else (WD_ALIGN_PARAGRAPH.RIGHT if align[ci] == "r" else WD_ALIGN_PARAGRAPH.LEFT)
            p.paragraph_format.space_after = Pt(1)
            p.paragraph_format.space_before = Pt(1)
            write_runs(p, inline(raw, Fmt(bold=ri < header_rows)), size=size)
            ci += span
        tr_pr = table.rows[ri]._tr.get_or_add_trPr()
        tr_pr.append(OxmlElement("w:cantSplit"))
        if ri < header_rows:
            tr_pr.append(OxmlElement("w:tblHeader"))
        for k, cell in enumerate(cells):
            cell.width = Cm(widths[k])
            if ri < len(rows) - 1:  # a short table stays on one page
                for para in cell.paragraphs:
                    para.paragraph_format.keep_with_next = True
            edges = {}
            if ri == 0:
                edges["top"] = 12
            if ri == header_rows - 1:
                edges["bottom"] = 6
            if ri == len(rows) - 1:
                edges["bottom"] = 12
            if edges:
                set_cell_border(cell, **edges)
    for k, col in enumerate(table.columns):
        col.width = Cm(widths[k])
    doc.add_paragraph()


def add_picture(doc, path: Path, width_cm: float) -> None:
    w, h = Image.open(path).size
    height_cm = width_cm * h / w
    if height_cm > MAX_FIGURE_HEIGHT_CM:
        width_cm, height_cm = width_cm * MAX_FIGURE_HEIGHT_CM / height_cm, MAX_FIGURE_HEIGHT_CM
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(str(path), width=Cm(width_cm))


def add_figure(doc, env: str) -> None:
    m = re.search(r"\\includegraphics\[width=([\d.]+)\\(textwidth|columnwidth)\]\{([^}]+)\}", env)
    share, unit, name = float(m.group(1)), m.group(2), m.group(3)
    width = TEXT_WIDTH_CM * share * (1 if unit == "textwidth" else 0.6)
    add_picture(doc, HERE / f"{name}.png", width)
    (cap,), _ = args(env, env.index("\\caption") + len("\\caption"), 1)
    label = re.search(r"\\label\{([^}]+)\}", env).group(1)
    caption(doc, f"Fig. {REFS.labels[label]}", cap, above=False)


def team_block(doc, text: str) -> None:
    p = doc.add_paragraph()
    r = p.add_run("[Team] ")
    r.bold, r.font.color.rgb = True, TEAM_RED
    write_runs(p, inline(text, Fmt(red=True)))


def question(doc, text: str) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_after = Pt(2)
    write_runs(p, inline(text, Fmt(italic=True)))
    p = doc.add_paragraph()
    r = p.add_run("[Team: answer in your own words]")
    r.bold, r.font.color.rgb = True, TEAM_RED


def styles(doc) -> None:
    normal = doc.styles["Normal"]
    normal.font.name, normal.font.size = FONT, Pt(11)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.1
    for name, size, italic, before in (("Title", 17, False, 0), ("Heading 1", 13, False, 14), ("Heading 2", 11.5, True, 10), ("Caption", 9.5, False, 4)):
        st = doc.styles[name]
        st.font.name, st.font.size, st.font.bold, st.font.italic = FONT, Pt(size), name != "Caption", italic
        st.font.color.rgb = RGBColor(0, 0, 0)
        rfonts = st.element.rPr.find(qn("w:rFonts"))
        for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
            if rfonts is not None and rfonts.get(qn(attr)) is not None:
                del rfonts.attrib[qn(attr)]
        pf = st.paragraph_format
        pf.space_before, pf.space_after = Pt(before), Pt(6 if name != "Caption" else 8)
        if name.startswith("Heading"):
            pf.keep_with_next = True
    title = doc.styles["Title"]
    title.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ppr = title.element.get_or_add_pPr()
    for el in ppr.findall(qn("w:pBdr")):
        ppr.remove(el)


def roman(n: int) -> str:
    return ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][n - 1]


def build() -> None:
    items = list(statements(load_source()))
    number_labels(items)
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.5)
    sec.top_margin = sec.bottom_margin = Cm(2.2)
    styles(doc)
    footer = sec.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for tag, text in (("begin", None), (None, "PAGE"), ("end", None)):
        r = footer.add_run()
        if tag:
            fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), tag); r._r.append(fc)
        else:
            it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = text; r._r.append(it)

    sections = subsections = appendix = 0
    in_appendix = page_break = False
    for kind, a in items:
        if page_break and kind not in ("appendices", "onecolumn", "renewcommand", "setcounter", "label"):
            doc.add_paragraph().paragraph_format.page_break_before = True
            page_break = False
        if kind == "title":
            p = doc.add_paragraph(style="Title")
            write_runs(p, inline(a[0].replace("\\\\", " ")))
        elif kind == "author":
            for cmd in ("IEEEauthorblockN", "IEEEauthorblockA"):
                (content,), _ = args(a[0], a[0].index(cmd) + len(cmd), 1)
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                write_runs(p, inline(content, Fmt(bold=cmd.endswith("N"))))
        elif kind == "env:abstract":
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            r = p.add_run("Abstract\u2014")
            r.bold = r.italic = True
            write_runs(p, inline(a, Fmt(bold=True)), size=10)
        elif kind == "section":
            subsections = 0
            if in_appendix:
                appendix += 1
                text = f"Appendix {chr(64 + appendix)}. {a[0]}"
            else:
                sections += 1
                text = f"{roman(sections)}. {a[0]}"
            write_runs(doc.add_paragraph(style="Heading 1"), inline(text))
        elif kind == "subsection":
            subsections += 1
            write_runs(doc.add_paragraph(style="Heading 2"), inline(f"{chr(64 + subsections)}. {a[0]}"))
        elif kind == "para":
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            write_runs(p, inline(a))
        elif kind == "team":
            team_block(doc, a[0])
        elif kind == "question":
            question(doc, a[0])
        elif kind == "env:table":
            add_table(doc, a)
        elif kind == "env:figure":
            add_figure(doc, a)
        elif kind == "evidence":
            add_picture(doc, HERE / "evidence" / f"{a[0]}.png", TEXT_WIDTH_CM)
            caption(doc, f"Fig. {REFS.labels[a[2]]}", a[1], above=False)
        elif kind == "env:thebibliography":
            write_runs(doc.add_paragraph(style="Heading 1"), inline("References"))
            body = a[a.index("}") + 1:]
            for n, chunk in enumerate(re.split(r"\\bibitem\{[^}]+\}", body)[1:], 1):
                p = doc.add_paragraph()
                p.paragraph_format.left_indent, p.paragraph_format.first_line_indent = Cm(0.8), Cm(-0.8)
                p.add_run(f"[{n}]\t").font.size = Pt(9.5)
                write_runs(p, inline(chunk.strip()), size=9.5)
        elif kind == "clearpage":
            page_break = True
            continue
        elif kind == "appendices":
            in_appendix = True
        elif kind in ("maketitle", "onecolumn", "renewcommand", "setcounter", "label"):
            pass
        else:
            raise ValueError(f"unhandled block {kind}")
    doc.core_properties.title = "Leakage-Free Data Preparation and MLP-Based Intrusion Detection on CIC-IDS2017"
    doc.core_properties.author = ""
    doc.save(OUT)
    print(f"{OUT.name}: {len(REFS.labels)} numbered tables and figures, {len(REFS.cites)} references")


if __name__ == "__main__":
    build()
