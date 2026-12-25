"""Score new URLs or log sequences with the saved models and their validation thresholds.

    python predict.py input.csv -o output.csv

The input CSV has a column `url` or a column `events` (for example "E5 E22 E5 E11").
URLs are only read as text; nothing is opened or resolved.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

import pandas as pd
import torch

from a2.common import MODELS, encode
from a2.seqrnn import SeqRNN
from a2.train import predict_proba
from a2.urlcnn import CharCNN


def load(kind: str):
    """kind: 'url' or 'events'. Returns (model, vocab, max_len, threshold)."""
    stem, key, thr_file = (("url_cnn", "cnn", "url_thresholds") if kind == "url"
                           else ("log_rnn", "rnn", "log_thresholds"))
    ck = torch.load(MODELS / f"{stem}.pt", weights_only=True, map_location="cpu")
    model = (CharCNN if kind == "url" else SeqRNN)(len(ck["vocab"]) + 2)
    model.load_state_dict(ck["state_dict"])
    threshold = json.loads((MODELS / f"{thr_file}.json").read_text())[key]
    return model.eval(), ck["vocab"], ck["max_len"], threshold


def score(df: pd.DataFrame) -> pd.DataFrame:
    kind = "url" if "url" in df.columns else "events" if "events" in df.columns else None
    if kind is None:
        raise SystemExit("the CSV needs a column 'url' or 'events'")
    model, vocab, max_len, threshold = load(kind)
    if kind == "url":
        sequences = [str(u).strip() for u in df[kind].fillna("")]
    else:  # accepts "E5 E22", "E5,E22" and "[E5,E22]"
        sequences = [re.findall(r"E\d+", str(s)) for s in df[kind].fillna("")]
    X, lengths = encode(sequences, vocab, max_len)
    out = df.copy()
    out["score"] = predict_proba(model, (X,) if kind == "url" else (X, lengths))
    out["alert"] = (out["score"] >= threshold).astype(int)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("-o", "--output", help="default: <input>_scored.csv")
    args = ap.parse_args()
    out = score(pd.read_csv(args.input))
    path = Path(args.output) if args.output else Path(args.input).with_name(Path(args.input).stem + "_scored.csv")
    out.to_csv(path, index=False)
    print(out.to_string(max_rows=25, max_colwidth=90, index=False))
    print(f"\n{int(out.alert.sum())} alerts in {len(out)} rows -> {path}")


if __name__ == "__main__":
    main()
