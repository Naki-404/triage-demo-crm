"""Export the two trained networks for the check form on the CRM assignments page.

    python tools/export_web_models.py

Writes artifacts/web_models.json: vocabulary, input length, validation threshold and float32 weights (base64,
little-endian) of url_cnn.pt and log_rnn.pt. The page runs the forward pass in the browser, so the server needs no
PyTorch. `checks` holds a few inputs with their PyTorch scores; the frontend tests compare against them.
"""
import base64
import json
import sys
from pathlib import Path

import pandas as pd
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from predict import load, score  # noqa: E402  (needs the path set above)
from a2.common import ARTIFACTS, DATA  # noqa: E402

URL_CHECKS = [
    "https://www.example-library.org",
    "https://www.EXAMPLE-LIBRARY.org",
    "http://example-library.org/catalogue/search?q=maps&page=2",
    "https://www.a-very-long-example-host-name-for-a-library.org/with/a/path/that/goes/on/past/the/limit/login",
    "a",
    "https://www.кітапхана.example/\U0001f4da",
]


def pack(kind: str) -> dict:
    model, vocab, max_len, threshold = load(kind)
    weights = {name: {"shape": list(t.shape),
                      "data": base64.b64encode(t.numpy().astype("<f4").tobytes()).decode("ascii")}
               for name, t in model.state_dict().items()}
    return {"vocab": vocab, "max_len": max_len, "threshold": threshold, "weights": weights}


def log_checks() -> list[str]:
    """A normal and an anomalous block of the test split that the model gets right, and three odd inputs."""
    blocks = pd.read_csv(DATA / "log_test_split.csv")
    scored = score(blocks[["events", "y"]])
    normal = scored[(scored.y == 0) & (scored.alert == 0)].events.iloc[0]
    found = scored[(scored.y == 1) & (scored.alert == 1) & scored.events.str.split().str.len().between(8, 30)]
    return [normal, found.events.iloc[0], "E5", "E5 E999 E22", " ".join(["E5", "E22", "E11"] * 120)]


def checks(kind: str, inputs: list[str]) -> list[dict]:
    out = score(pd.DataFrame({kind: inputs}))
    return [{"input": i, "score": float(s)} for i, s in zip(inputs, out.score)]


if __name__ == "__main__":
    torch.set_num_threads(4)
    path = ARTIFACTS / "web_models.json"
    path.write_text(json.dumps({
        "url": {**pack("url"), "checks": checks("url", URL_CHECKS)},
        "events": {**pack("events"), "checks": checks("events", log_checks())},
    }), encoding="utf-8")
    print(path.name, path.stat().st_size, "bytes")
