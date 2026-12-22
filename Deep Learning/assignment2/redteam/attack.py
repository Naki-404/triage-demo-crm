"""Red-team tool for OUR OWN URL CNN. It only scores strings: nothing is opened, resolved or registered.

    python redteam/attack.py                       # compare the techniques and run the search
    python redteam/attack.py --url http://a-b.com  # one URL: score, character importance, search
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

import pandas as pd

import predict
from a2.common import encode
from a2.train import predict_proba

MODEL, VOCAB, MAX_LEN, THRESHOLD = predict.load("url")


def scores(urls: list[str]):
    return predict_proba(MODEL, (encode(urls, VOCAB, MAX_LEN)[0],))


def split(url: str) -> tuple[str, str]:
    """('secure-login.com', '/path') without the scheme and www."""
    rest = url.split("://", 1)[-1].removeprefix("www.")
    host, sep, path = rest.partition("/")
    return host, sep + path


# Made-up phishing-intent URLs that a victim would read as a trap.
BASES = [
    "http://paypa1-secure-login.com/verify",
    "http://microsoft.account-check.net/signin?user=staff",
    "http://kaspi-bonus-kz.top/card/confirm",
    "http://univ-mail-quota.info/webmail/login.php",
    "http://185.23.44.10/bank/update",
]

# name -> what an attacker changes. All of these are under the attacker's control.
EVASIONS = {
    "original": lambda u: u,
    "https only": lambda u: "https://" + "".join(split(u)),
    "shortcut https://www.": lambda u: "https://www." + "".join(split(u)),
    "shortcut + drop path": lambda u: "https://www." + split(u)[0],
    "path moved to #fragment": lambda u: "https://www." + split(u)[0] + "#" + split(u)[1].strip("/"),
    "truncation: push the bait past L": lambda u: ("https://www." + split(u)[0].split(".")[0] + "."
                                                   + "information-about-our-company." * 2 + "com" + split(u)[1]),
    "UPPER-CASE host": lambda u: "https://www." + split(u)[0].upper(),
    "userinfo trick (@)": lambda u: "https://www.university-portal.com@" + "".join(split(u)),
}

# Ordinary legitimate-looking addresses, changed the way real sites differ from the dataset.
ORDINARY = ["greenfield-bakery.com", "northwind-tools.com", "riverside-clinic.org", "hillview-college.edu"]
FALSE_ALARMS = {
    "https://www. (dataset style)": lambda d: "https://www." + d,
    "no www": lambda d: "https://" + d,
    "http": lambda d: "http://www." + d,
    "one path segment": lambda d: "https://www." + d + "/about",
    "docs subdomain": lambda d: "https://docs." + d,
    "long path with query": lambda d: "https://www." + d + "/products/search?category=tools&page=2",
}


def search(url: str, steps: int = 6) -> list[tuple[str, str, float]]:
    """Greedy evasion: apply the single edit that lowers the score most, until the URL passes.
    The host name keeps reading the same to a victim; only attacker-controlled decoration changes."""
    def edits(u: str):
        host, path = split(u)
        base = u[: len(u) - len(host) - len(path)]
        if base != "https://www.":
            yield "use https://www.", "https://www." + host + path
        if path:
            yield "drop the path", base + host
            yield "cut the last path part", base + host + path.rsplit("/", 1)[0]
        for i, ch in enumerate(host):
            if ch == "-":
                yield f"remove '-' at {i}", base + host[:i] + host[i + 1:] + path
                yield f"'-' -> '.' at {i}", base + host[:i] + "." + host[i + 1:] + path
            if ch.isdigit():
                yield f"digit {ch} -> letter at {i}", base + host[:i] + {"1": "l", "0": "o"}.get(ch, "e") + host[i + 1:] + path
        for tld in (".com", ".org", ".edu"):
            stem = host.rsplit(".", 1)[0]
            if stem + tld != host and not host.replace(".", "").isdigit():
                yield f"top-level domain -> {tld}", base + stem + tld + path

    trail, current = [("start", url, float(scores([url])[0]))], url
    for _ in range(steps):
        if trail[-1][2] < THRESHOLD:
            break
        options = list(edits(current))
        if not options:
            break
        s = scores([u for _, u in options])
        best = int(s.argmin())
        if s[best] >= trail[-1][2]:
            break
        current = options[best][1]
        trail.append((options[best][0], current, float(s[best])))
    return trail


def importance(url: str, window: int = 3) -> pd.DataFrame:
    """Occlusion: hide `window` characters at a time and measure how much the score falls."""
    base = float(scores([url])[0])
    parts = [url[i:i + window] for i in range(max(len(url[:MAX_LEN]) - window + 1, 1))]
    masked = [url[:i] + "\x00" * window + url[i + window:] for i in range(len(parts))]
    return pd.DataFrame({"characters": parts, "score drop": base - scores(masked)}).nlargest(5, "score drop")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url")
    args = ap.parse_args()
    pd.set_option("display.width", 200)
    print(f"threshold {THRESHOLD:.4f}; score >= threshold means ALERT\n")
    if args.url:
        print(f"score {scores([args.url])[0]:.4f}")
        print(importance(args.url).to_string(index=False))
        for step, u, s in search(args.url):
            print(f"{s:.4f}  {step:28s} {u}")
        return

    print("== evasions: phishing URLs that pass (of", len(BASES), ")")
    for name, change in EVASIONS.items():
        urls = [change(u) for u in BASES]
        s = scores(urls)
        print(f"{name:36s} passed {int((s < THRESHOLD).sum())}  median score {pd.Series(s).median():.4f}  e.g. {urls[0]}")
    print("\n== false alarms: ordinary URLs that are flagged (of", len(ORDINARY), ")")
    for name, make in FALSE_ALARMS.items():
        urls = [make(d) for d in ORDINARY]
        s = scores(urls)
        print(f"{name:36s} flagged {int((s >= THRESHOLD).sum())}  median score {pd.Series(s).median():.4f}  e.g. {urls[0]}")
    print("\n== greedy search")
    for base in BASES:
        for step, u, s in search(base):
            print(f"{s:.4f}  {step:28s} {u}")
        print()


if __name__ == "__main__":
    main()
