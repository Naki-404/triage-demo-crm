"""The request log: files and lines of a limited size, and a log that cannot be written never breaks a request."""
from __future__ import annotations

import errno
import io
import json
import threading
import time
from pathlib import Path

import pytest

from app import logging_ecs
from app.config import settings
from app.logging_ecs import FileShipper
from app.observe import mask_text


def _lines(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def _numbers(folder: Path) -> dict[str, list[int]]:
    """File name -> numbers of the lines in it."""
    return {path.name: [line["n"] for line in _lines(path)] for path in folder.iterdir()}


@pytest.fixture()
def log(tmp_path, monkeypatch) -> Path:
    """The file the CRM writes its request log to in this test: at most 3 files of 1,000 bytes."""
    path = tmp_path / "logs" / "crm-ecs.jsonl"
    monkeypatch.setattr(logging_ecs, "_shipper", FileShipper(str(path), max_bytes=1_000, max_files=3))
    return path


@pytest.fixture()
def shipped(monkeypatch) -> list[dict]:
    """What the middleware hands over for each request, whichever shipper is set."""
    events: list[dict] = []

    class Capture(logging_ecs.LogShipper):
        def ship(self, event):
            events.append(event)

    monkeypatch.setattr(logging_ecs, "_shipper", Capture())
    return events


# ------------------------------------------------------------------------------------------------ size of the files
@pytest.mark.parametrize(("lines", "short_by"), [(2, 0), (3, 1)], ids=["exact fit", "one byte short"])
def test_the_file_rotates_at_the_limit_and_the_oldest_one_is_removed(tmp_path, lines, short_by):
    event = {"n": 0, "message": "Қазақ тілі"}  # the limit is in bytes: these letters take two each
    size = len(json.dumps(event, ensure_ascii=False).encode()) + 1
    shipper = FileShipper(str(tmp_path / "crm-ecs.jsonl"), max_bytes=lines * size - short_by, max_files=3)
    for n in range(8):
        shipper.ship({**event, "n": n})
    assert _numbers(tmp_path) == {"crm-ecs.jsonl": [6, 7], "crm-ecs.jsonl.1": [4, 5], "crm-ecs.jsonl.2": [2, 3]}


def test_the_limits_are_settings(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "LOG_SHIPPER", "file")
    monkeypatch.setattr(settings, "LOG_FILE_PATH", str(tmp_path / "crm-ecs.jsonl"))
    monkeypatch.setattr(settings, "LOG_FILE_MAX_BYTES", 10)
    monkeypatch.setattr(settings, "LOG_FILE_COUNT", 2)
    shipper = logging_ecs.get_shipper()
    for n in range(5):
        shipper.ship({"n": n})
    assert _numbers(tmp_path) == {"crm-ecs.jsonl": [4], "crm-ecs.jsonl.1": [3]}


def test_threads_neither_lose_nor_mix_lines_while_the_file_rotates(tmp_path):
    def work(worker: int) -> None:
        # a shipper each: two threads can both create one right after the start
        shipper = FileShipper(str(tmp_path / "crm-ecs.jsonl"), max_bytes=500, max_files=100)
        for n in range(50):
            shipper.ship({"worker": worker, "n": n})

    threads = [threading.Thread(target=work, args=(worker,)) for worker in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    files = list(tmp_path.iterdir())
    assert len(files) > 10
    shipped = sorted((line["worker"], line["n"]) for path in files for line in _lines(path))
    assert shipped == [(worker, n) for worker in range(8) for n in range(50)]


# ------------------------------------------------------------------------------------------- a log that cannot be written
def test_a_failed_rotation_does_not_break_the_request(client, log, monkeypatch, caplog):
    def refuse(self, target):
        raise PermissionError(errno.EACCES, "Permission denied")

    log.write_bytes(b"x" * 1_000)
    with monkeypatch.context() as broken:
        broken.setattr(Path, "replace", refuse)
        assert client.get("/health").status_code == 200
    assert log.stat().st_size == 1_000  # the limit holds: the line is dropped
    assert "request log line dropped" in caplog.text
    # and the log goes on as soon as renaming works again
    assert client.get("/health").status_code == 200
    assert [line["url.path"] for line in _lines(log)] == ["/health"]


def test_repeated_rotation_errors_do_not_push_out_the_old_files(tmp_path, monkeypatch):
    """A program that has the current file open blocks its rename on Windows, again and again until it is closed."""
    log = tmp_path / "crm-ecs.jsonl"
    shipper = FileShipper(str(log), max_bytes=10, max_files=4)
    for n in range(4):
        shipper.ship({"n": n})
    rename = Path.replace

    def refuse_the_current_file(self, target):
        if self == log:
            raise PermissionError(errno.EACCES, "Permission denied")
        return rename(self, target)

    monkeypatch.setattr(Path, "replace", refuse_the_current_file)
    for n in range(10, 15):
        shipper.ship({"n": n})
    # only line 0 is gone: it was the oldest one, so its turn had come
    assert _numbers(tmp_path) == {"crm-ecs.jsonl": [3], "crm-ecs.jsonl.2": [2], "crm-ecs.jsonl.3": [1]}


def test_a_full_disk_breaks_neither_a_request_nor_the_stand(client, log, monkeypatch, caplog):
    class FullDisk(io.RawIOBase):
        def writable(self):
            return True

        def write(self, data):
            raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    assert client.post("/api/auth/login", json={"username": "admin", "password": "Admin-2026!"}).status_code == 200
    with monkeypatch.context() as broken:
        broken.setattr(Path, "open", lambda *args, **kwargs: io.BufferedWriter(FullDisk()))
        assert client.get("/health").status_code == 200
        # the simulator ships its lines itself, past the request middleware
        assert client.post("/api/stand/simulate", json={"scenario": "brute_force"}).status_code == 200
    assert "No space left on device" in caplog.text


# ----------------------------------------------------------------------------------------------- length of one line
def test_an_ordinary_line_is_unchanged(client, log):
    response = client.get("/api/none?page=2", headers={"User-Agent": "Mozilla/5.0"})
    text = log.read_text(encoding="utf-8")
    line = json.loads(text)
    assert text == json.dumps(line, ensure_ascii=False) + "\n"
    assert isinstance(line["event.duration"], int)
    assert list(line.items()) == [
        ("@timestamp", line["@timestamp"]),
        ("trace.id", response.headers["X-Request-ID"]),
        ("http.request.method", "GET"),
        ("url.path", "/api/none"),
        ("url.query", "page=2"),
        ("http.response.status_code", 404),
        ("event.duration", line["event.duration"]),
        ("client.ip", "testclient"),
        ("user_agent.original", "Mozilla/5.0"),
        ("log.level", "warning"),
        ("service.name", "qazaq-crm"),
        ("service.environment", settings.SENTRY_ENVIRONMENT),
        ("message", "GET /api/none 404"),
    ]


def test_long_client_text_is_cut_for_every_shipper(client, shipped):
    # an IIN that crosses the 2,000th character is masked as a whole, never cut in half and left readable
    query = "q" * 1_990 + "=900101300017" + "q" * 5_000
    client.get("/" + "p" * 5_000 + "?" + query, headers={"User-Agent": "u" * 5_000})
    line = shipped[-1]
    assert line["url.path"] == "/" + "p" * 1_999
    assert line["url.query"] == "q" * 1_990 + "=[iin]" + "q" * 4
    assert line["user_agent.original"] == "u" * 2_000
    assert line["message"] == "GET /" + "p" * 1_995


def test_names_of_suspicious_headers_are_cut(client, shipped):
    client.get("/health", headers={"x" * 5_000: "../", **{f"x-{n}": "../" for n in range(100)}})
    names = shipped[-1]["http.request.headers.suspicious"]
    assert names == ["x" * 100, *(f"x-{n}" for n in range(19))]


def test_a_long_query_is_cut_before_masking(client, shipped, monkeypatch):
    """Every other request waits while a text is masked, so the client must not decide how long that text is."""
    masked: list[int] = []
    monkeypatch.setattr(logging_ecs, "mask_text", lambda text: masked.append(len(text)) or text)
    client.get("/health?" + "q" * 50_000)
    assert masked == [logging_ecs.MAX_LOGGED_BODY]


@pytest.mark.parametrize("text", ["q" * 60_000, "a@" + "b" * 60_000, "a." * 30_000], ids=["word", "word after @", "dots"])
def test_masking_time_does_not_grow_with_the_square_of_the_length(text):
    started = time.process_time()
    mask_text(text)
    assert time.process_time() - started < 1  # many seconds when an address may have any length before the @


@pytest.mark.parametrize(
    ("text", "masked"),
    [
        ("a.b+c@mail.kz", "[email]"),
        ("to=ivan@mail.kz+dana@bar.example", "to=[email][email]"),  # a + is a space in a query
        ("<ivan@sub.example.co.uk>", "<[email]>"),
        ("x" * 64 + "@mail.kz", "[email]"),  # the longest name an address may have
    ],
)
def test_addresses_are_masked_as_a_whole(text, masked):
    assert mask_text(text) == masked
