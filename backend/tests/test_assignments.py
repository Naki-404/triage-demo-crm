"""Assignments (Deep Learning results): unreadable artifacts are logged, missing ones stay silent, the body never changes."""
from __future__ import annotations

import json

import pytest

from app import logging_ecs
from app.routers import deep_learning

PASSWORDS = {"admin": "Admin-2026!", "manager": "Manager-2026!", "viewer": "Viewer-2026!"}


def _login(client, username="admin"):
    r = client.post("/api/auth/login", json={"username": username, "password": PASSWORDS[username]})
    assert r.status_code == 200, r.text


@pytest.fixture()
def artifacts(tmp_path, monkeypatch):
    monkeypatch.setattr(deep_learning, "ARTIFACT_DIR", tmp_path)
    return tmp_path


@pytest.fixture()
def shipped(monkeypatch):
    """ECS lines the request middleware ships, in order."""
    lines: list[dict] = []

    class Capture:
        def ship(self, event):
            lines.append(event)

    monkeypatch.setattr(logging_ecs, "shipper", Capture)
    return lines


def _line(shipped, response) -> dict:
    request_id = response.headers["X-Request-ID"]
    matches = [line for line in shipped if line.get("trace.id") == request_id]
    assert len(matches) == 1, matches
    return matches[0]


def test_missing_artifacts_are_null_and_not_logged(client, artifacts, shipped):
    _login(client)
    r = client.get("/api/deep-learning/results")
    assert r.status_code == 200
    assert r.json() == {name: None for name in deep_learning.ARTIFACT_NAMES}
    line = _line(shipped, r)
    assert "event.action" not in line
    assert line["log.level"] == "info"


def test_missing_artifact_dir_is_silent(client, tmp_path, monkeypatch, shipped):
    monkeypatch.setattr(deep_learning, "ARTIFACT_DIR", tmp_path / "not-created")
    _login(client)
    r = client.get("/api/deep-learning/results")
    assert r.status_code == 200
    assert set(r.json().values()) == {None}
    assert "event.action" not in _line(shipped, r)


def test_valid_artifact_is_returned_as_is(client, artifacts, shipped):
    payload = {"generated_at": "2026-12-18T09:46:01+00:00", "data": {"rows": 3}}
    (artifacts / "audit.json").write_text(json.dumps(payload), encoding="utf-8")
    _login(client)
    r = client.get("/api/deep-learning/results")
    assert r.status_code == 200
    assert r.json()["audit"] == payload
    assert "event.action" not in _line(shipped, r)


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"{not json", id="invalid-json"),
        pytest.param(b"[1, 2, 3]", id="top-level-list"),
        pytest.param(b'"just text"', id="top-level-string"),
        pytest.param(b"null", id="top-level-null"),
        pytest.param(b"\xff\xfe\x00garbage", id="not-utf8"),
    ],
)
def test_unreadable_artifact_is_null_and_logged_as_warning(client, artifacts, shipped, content):
    (artifacts / "mlp.json").write_bytes(content)
    _login(client)
    r = client.get("/api/deep-learning/results")
    assert r.status_code == 200
    assert set(r.json()) == set(deep_learning.ARTIFACT_NAMES)
    assert r.json()["mlp"] is None
    line = _line(shipped, r)
    assert line["event.action"] == "assignments.artifact_unreadable"
    assert line["log.level"] == "warning"
    assert line["event.outcome"] == "failure"
    assert line["artifact"] == "mlp"
    assert line["http.response.status_code"] == 200


def test_os_error_is_logged_as_error(client, artifacts, shipped):
    (artifacts / "splits.json").mkdir()  # exists, but reading it fails with an OSError (not "missing")
    _login(client)
    r = client.get("/api/deep-learning/results")
    assert r.status_code == 200
    assert r.json()["splits"] is None
    line = _line(shipped, r)
    assert line["event.action"] == "assignments.artifact_unreadable"
    assert line["log.level"] == "error"
    assert line["artifact"] == "splits"


def test_several_unreadable_artifacts_share_one_event(client, artifacts, shipped):
    (artifacts / "audit.json").write_text("{", encoding="utf-8")
    (artifacts / "baselines.json").write_text("[]", encoding="utf-8")
    (artifacts / "splits.json").write_text('{"data": {}}', encoding="utf-8")
    _login(client)
    r = client.get("/api/deep-learning/results")
    body = r.json()
    assert body["audit"] is None and body["baselines"] is None
    assert body["splits"] == {"data": {}}
    line = _line(shipped, r)
    assert line["artifact"] == "audit,baselines"
    assert line["log.level"] == "warning"


@pytest.mark.parametrize("username", ["admin", "manager", "viewer"])
def test_every_role_can_read_results(client, artifacts, username):
    _login(client, username)
    assert client.get("/api/deep-learning/results").status_code == 200


def test_anonymous_gets_401(client, artifacts):
    assert client.get("/api/deep-learning/results").status_code == 401


def test_assignment_2_returns_its_two_artifacts(client, tmp_path, monkeypatch):
    monkeypatch.setattr(deep_learning, "A2_ARTIFACT_DIR", tmp_path)
    (tmp_path / "part1.json").write_text('{"rows": 3}', encoding="utf-8")
    assert client.get("/api/deep-learning/assignment-2").status_code == 401
    _login(client, "viewer")
    r = client.get("/api/deep-learning/assignment-2")
    assert r.status_code == 200
    assert r.json() == {"part1": {"rows": 3}, "part2": None}


def test_assignment_2_models_need_a_login(client, tmp_path, monkeypatch):
    monkeypatch.setattr(deep_learning, "A2_ARTIFACT_DIR", tmp_path)
    assert client.get("/api/deep-learning/assignment-2/models").status_code == 401
    _login(client, "viewer")
    assert client.get("/api/deep-learning/assignment-2/models").json() == {"web_models": None}
    (tmp_path / "web_models.json").write_text('{"url": {}}', encoding="utf-8")
    assert client.get("/api/deep-learning/assignment-2/models").json() == {"web_models": {"url": {}}}


def test_midterm_returns_results_and_models_separately(client, tmp_path, monkeypatch):
    monkeypatch.setattr(deep_learning, "MIDTERM_DIR", tmp_path)
    for path in ("/api/deep-learning/midterm", "/api/deep-learning/midterm/models"):
        assert client.get(path).status_code == 401
    _login(client, "viewer")
    (tmp_path / "results.json").write_text('{"baselines": []}', encoding="utf-8")
    assert client.get("/api/deep-learning/midterm").json() == {"results": {"baselines": []}}
    assert client.get("/api/deep-learning/midterm/models").json() == {"models": None}


def test_midterm_folder_is_inside_the_mounted_one():
    assert deep_learning.MIDTERM_DIR.parent == deep_learning.ARTIFACT_DIR
