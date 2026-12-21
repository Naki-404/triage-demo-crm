"""Security / ML: contract, stub model, natural runtime failures, role checks and the request-feature middleware."""
from __future__ import annotations

import json
import math
import threading
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app import logging_ecs
from app.config import settings
from app.ml import stub_model
from app.ml.contract import RequestFeatures
from app.ml.errors import InputInvalid
from app.ml.features import FEATURE_NAMES, FEATURE_VERSION, to_vector
from app.ml.runtime import DEFAULT_MODEL_PATH, PACKAGE_DIR, BufferedRequest, RequestBuffer, resolve_model_path

PASSWORDS = {"admin": "Admin-2026!", "manager": "Manager-2026!", "viewer": "Viewer-2026!"}

BENIGN = {
    "method": "GET",
    "route": "/api/customers",
    "status": 200,
    "latency_ms": 25.0,
    "response_bytes": 2048,
    "role": "manager",
    "hour": 6,
}
SUSPICIOUS = {
    "method": "POST",
    "route": "/api/users/{user_id}/reset-password",
    "status": 403,
    "latency_ms": 40.0,
    "response_bytes": 30,
    "role": "anonymous",
    "hour": 22,
}


def _login(client, username="admin"):
    r = client.post("/api/auth/login", json={"username": username, "password": PASSWORDS[username]})
    assert r.status_code == 200, r.text


@pytest.fixture()
def shipped(monkeypatch):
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


@pytest.fixture()
def model_file(tmp_path, monkeypatch):
    """model_file(mutate) writes a copy of the bundled model (changed by `mutate`) and points ML_MODEL_PATH at it."""

    def _write(mutate=None, raw: str | None = None):
        path = tmp_path / "model.json"
        if raw is None:
            spec = json.loads(DEFAULT_MODEL_PATH.read_text(encoding="utf-8"))
            if mutate is not None:
                mutate(spec)
            raw = json.dumps(spec)
        path.write_text(raw, encoding="utf-8")
        monkeypatch.setattr(settings, "ML_MODEL_PATH", str(path))
        return path

    return _write


def _join_inference_threads():
    for thread in threading.enumerate():
        if thread.name == "ml-inference":
            thread.join(timeout=5)


# --- contract and features ----------------------------------------------------------------------------------------


def test_feature_vector_follows_the_fixed_list():
    vector = to_vector(RequestFeatures(**SUSPICIOUS))
    assert len(vector) == len(FEATURE_NAMES)
    named = dict(zip(FEATURE_NAMES, vector, strict=True))
    assert named["method_write"] == 1.0
    assert named["status_auth_denied"] == 1.0
    assert named["status_4xx"] == 0.0
    assert named["role_anonymous"] == 1.0
    assert named["off_hours"] == 1.0
    assert named["route_sensitive"] == 1.0
    assert named["log_latency_ms"] == pytest.approx(math.log1p(40.0))


def test_feature_vector_rejects_non_finite_values():
    broken = RequestFeatures.model_construct(**(BENIGN | {"latency_ms": float("inf")}))
    with pytest.raises(InputInvalid):
        to_vector(broken)


def test_bundled_model_matches_code_features_and_is_marked_untrained():
    model = stub_model.load_model(DEFAULT_MODEL_PATH)
    assert model.spec.trained is False
    assert model.spec.feature_version == FEATURE_VERSION
    assert tuple(f.name for f in model.spec.features) == FEATURE_NAMES


def test_stub_model_is_deterministic_and_ranks_suspicious_higher():
    model = stub_model.load_model(DEFAULT_MODEL_PATH)
    benign = model.score(to_vector(RequestFeatures(**BENIGN)))
    suspicious = model.score(to_vector(RequestFeatures(**SUSPICIOUS)))
    assert benign == model.score(to_vector(RequestFeatures(**BENIGN)))
    assert benign.band == "low"
    assert suspicious.band == "high"
    assert suspicious.score > benign.score
    assert sum(f.contribution for f in suspicious.top_features) <= 1.0 + 1e-6
    assert suspicious.top_features[0].name == "status_auth_denied"


def test_model_path_is_resolved_against_the_package():
    assert resolve_model_path("") == DEFAULT_MODEL_PATH
    assert resolve_model_path("models/other.json") == (PACKAGE_DIR / "models" / "other.json").resolve()


def test_request_buffer_drops_the_oldest_entries():
    buffer = RequestBuffer(3)
    for hour in range(5):
        buffer.append(BufferedRequest(None, datetime.now(UTC), RequestFeatures(**(BENIGN | {"hour": hour}))))
    assert len(buffer) == 3
    assert [entry.features.hour for entry in buffer.recent(10)] == [2, 3, 4]
    assert [entry.features.hour for entry in buffer.recent(2)] == [3, 4]


# --- happy paths ----------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("username", ["admin", "manager", "viewer"])
def test_status_for_every_role(client, username):
    _login(client, username)
    r = client.get("/api/ml/status")
    assert r.status_code == 200
    body = r.json()
    assert body["loaded"] is True
    assert body["load_error"] is None
    assert body["model_id"] == "request_anomaly"
    assert body["version"] == "1.0.0-stub"
    assert body["features"] == list(FEATURE_NAMES)
    assert body["feature_version"] == FEATURE_VERSION
    assert body["buffer_capacity"] == settings.ML_BUFFER_SIZE


def test_score_one_request(client, shipped):
    _login(client)
    r = client.post("/api/ml/score", json=SUSPICIOUS)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["band"] == "high"
    assert 0 <= body["score"] <= 1
    assert body["model_id"] == "request_anomaly"
    assert body["model_version"] == "1.0.0-stub"
    assert body["latency_ms"] >= 0
    assert [f["name"] for f in body["top_features"]][0] == "status_auth_denied"
    line = _line(shipped, r)
    assert line["event.action"] == "ml.scored"
    assert line["log.level"] == "info"


def test_score_recent_orders_most_anomalous_first(client):
    _login(client)
    client.get("/api/customers")
    client.get("/api/customers/1")
    client.get("/definitely/not/a/route")
    r = client.post("/api/ml/score/recent", json={"limit": 10})
    assert r.status_code == 200, r.text
    body = r.json()
    scores = [item["score"] for item in body["items"]]
    assert scores == sorted(scores, reverse=True)
    top = body["items"][0]
    assert top["features"]["route"] == "<unmatched>"
    assert top["band"] == "high"
    assert top["request_id"]
    assert body["buffer_size"] >= len(body["items"])


def test_score_recent_without_body_uses_default_limit(client):
    _login(client)
    client.get("/api/customers")
    r = client.post("/api/ml/score/recent")
    assert r.status_code == 200, r.text
    assert len(r.json()["items"]) >= 2  # the login and the list


def test_score_recent_respects_limit(client):
    _login(client)
    for _ in range(5):
        client.get("/api/customers")
    r = client.post("/api/ml/score/recent", json={"limit": 2})
    assert r.status_code == 200
    assert len(r.json()["items"]) == 2


# --- roles ----------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("username", ["manager", "viewer"])
@pytest.mark.parametrize("path", ["/api/ml/score", "/api/ml/score/recent"])
def test_score_endpoints_are_admin_only(client, username, path):
    _login(client, username)
    r = client.post(path, json=BENIGN) if path.endswith("/score") else client.post(path)
    assert r.status_code == 403


@pytest.mark.parametrize(
    ("method", "path"),
    [("get", "/api/ml/status"), ("post", "/api/ml/score"), ("post", "/api/ml/score/recent")],
)
def test_anonymous_gets_401(client, method, path):
    kwargs = {"json": BENIGN} if path.endswith("/score") else {}
    assert getattr(client, method)(path, **kwargs).status_code == 401


# --- natural failures -----------------------------------------------------------------------------------------------


def _assert_failure(shipped, response, status, action, level):
    assert response.status_code == status, response.text
    line = _line(shipped, response)
    assert line["event.action"] == action
    assert line["log.level"] == level
    assert line["event.outcome"] == "failure"


def test_missing_model_file_is_503(client, shipped, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "ML_MODEL_PATH", str(tmp_path / "gone.json"))
    _login(client)
    r = client.post("/api/ml/score", json=BENIGN)
    _assert_failure(shipped, r, 503, "ml.model_unavailable", "error")
    assert r.json() == {"detail": "ML model unavailable"}  # no file path in the answer

    status = client.get("/api/ml/status")
    assert status.status_code == 200
    assert status.json()["loaded"] is False
    assert status.json()["load_error"].startswith("model_unavailable")
    line = _line(shipped, status)
    assert line["event.action"] == "ml.model_unavailable"
    assert line["log.level"] == "warning"


@pytest.mark.parametrize(
    ("raw", "mutate"),
    [
        pytest.param("{broken", None, id="invalid-json"),
        pytest.param("[]", None, id="not-an-object"),
        pytest.param(None, lambda s: s["features"][0].update(scale=0), id="zero-scale"),
        pytest.param(None, lambda s: s.pop("bands"), id="missing-key"),
        pytest.param(None, lambda s: s.update(kind="neural_net"), id="unknown-kind"),
    ],
)
def test_unusable_model_file_is_503(client, shipped, model_file, raw, mutate):
    model_file(mutate, raw)
    _login(client)
    r = client.post("/api/ml/score", json=BENIGN)
    _assert_failure(shipped, r, 503, "ml.model_unavailable", "error")


@pytest.mark.parametrize(
    "mutate",
    [
        pytest.param(lambda s: s["features"].pop(), id="feature-missing"),
        pytest.param(lambda s: s["features"].reverse(), id="feature-order"),
        pytest.param(lambda s: s.update(feature_version="req-v0"), id="feature-version"),
    ],
)
def test_feature_schema_mismatch_is_500(client, shipped, model_file, mutate):
    model_file(mutate)
    _login(client)
    r = client.post("/api/ml/score", json=BENIGN)
    _assert_failure(shipped, r, 500, "ml.schema_mismatch", "error")
    assert client.get("/api/ml/status").json()["load_error"].startswith("schema_mismatch")


def test_model_file_change_is_picked_up_without_restart(client, model_file):
    path = model_file()
    _login(client)
    assert client.post("/api/ml/score", json=BENIGN).status_code == 200
    path.write_text("{broken, and longer than before", encoding="utf-8")
    assert client.post("/api/ml/score", json=BENIGN).status_code == 503
    model_file()
    assert client.post("/api/ml/score", json=BENIGN).status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        pytest.param('{"method": "GET", "route": "/api/x", "status": 200, "latency_ms": NaN, '
                     '"response_bytes": 1, "role": "admin", "hour": 3}', id="nan"),
        pytest.param('{"method": "GET", "route": "/api/x", "status": 200, "latency_ms": Infinity, '
                     '"response_bytes": 1, "role": "admin", "hour": 3}', id="infinity"),
        pytest.param(json.dumps(BENIGN | {"hour": 24}), id="hour-out-of-range"),
        pytest.param(json.dumps(BENIGN | {"status": 999}), id="status-out-of-range"),
        pytest.param(json.dumps(BENIGN | {"latency_ms": -1}), id="negative-latency"),
        pytest.param(json.dumps(BENIGN | {"route": "/api/customers?q=secret"}), id="query-in-route"),
        pytest.param(json.dumps(BENIGN | {"method": "TRACE"}), id="unknown-method"),
        pytest.param(json.dumps(BENIGN | {"user_id": 7}), id="extra-field"),
        pytest.param(json.dumps([BENIGN]), id="not-an-object"),
        pytest.param('{"method": "GET", ', id="malformed-json"),
        pytest.param(b"\xff\xfe{", id="broken-encoding"),
        pytest.param("[" * 100_000, id="nested-too-deep"),
        pytest.param("", id="empty"),
    ],
)
def test_invalid_input_is_422(client, shipped, body):
    _login(client)
    r = client.post("/api/ml/score", content=body, headers={"content-type": "application/json"})
    _assert_failure(shipped, r, 422, "ml.input_invalid", "warning")
    assert r.json()["detail"]["errors"]


@pytest.mark.parametrize("limit", [0, 501, -3, "many", 2.5])
def test_recent_limit_out_of_range_is_422(client, shipped, limit):
    _login(client)
    r = client.post("/api/ml/score/recent", json={"limit": limit})
    _assert_failure(shipped, r, 422, "ml.input_invalid", "warning")


def test_slow_model_times_out_then_overloads(client, shipped, monkeypatch):
    """A hung inference answers 504 and keeps its slot until it really ends, so the next call is 503."""
    release = threading.Event()
    real_score = stub_model.StubModel.score

    def slow_score(self, vector):
        release.wait(timeout=5)
        return real_score(self, vector)

    monkeypatch.setattr(stub_model.StubModel, "score", slow_score)
    monkeypatch.setattr(settings, "ML_TIMEOUT_MS", 50)
    monkeypatch.setattr(settings, "ML_MAX_CONCURRENCY", 1)
    _login(client)
    try:
        timed_out = client.post("/api/ml/score", json=BENIGN)
        _assert_failure(shipped, timed_out, 504, "ml.timeout", "error")

        busy = client.post("/api/ml/score", json=BENIGN)
        _assert_failure(shipped, busy, 503, "ml.overloaded", "error")
    finally:
        release.set()
        _join_inference_threads()
    assert client.post("/api/ml/score", json=BENIGN).status_code == 200


def test_failures_never_import_stand_switches():
    import ast

    for name in ("contract", "errors", "features", "middleware", "runtime", "stub_model"):
        source = (PACKAGE_DIR / f"{name}.py").read_text(encoding="utf-8")
        imported = {
            alias.name.rsplit(".", 1)[-1]
            for node in ast.walk(ast.parse(source))
            if isinstance(node, ast.ImportFrom | ast.Import)
            for alias in node.names
        } | {
            (node.module or "").rsplit(".", 1)[-1] for node in ast.walk(ast.parse(source)) if isinstance(node, ast.ImportFrom)
        }
        assert not imported & {"stand_flags", "faults", "vulns"}, name


# --- request-feature middleware -------------------------------------------------------------------------------------


def _buffered(client) -> list[RequestFeatures]:
    return [entry.features for entry in client.app.state.ml_runtime.buffer.recent(1000)]


def test_middleware_records_route_templates_not_raw_paths(client):
    _login(client)
    client.get("/api/customers", params={"q": "Айгуль"})
    client.get("/api/customers/1")
    client.get("/no/such/page")
    routes = [f.route for f in _buffered(client)]
    assert "/api/customers" in routes
    assert "/api/customers/{client_id}" in routes
    assert "<unmatched>" in routes
    assert not any("?" in route or "/1" in route or "Айгуль" in route for route in routes)


def test_middleware_records_status_size_and_role(client):
    client.get("/api/customers")  # anonymous, refused
    _login(client)
    client.get("/api/customers")
    anonymous, *_, signed_in = [f for f in _buffered(client) if f.route == "/api/customers"]
    assert anonymous.status == 401
    assert anonymous.role == "anonymous"
    assert signed_in.status == 200
    assert signed_in.role == "admin"  # auth.get_current_user puts the real role on request.state
    assert signed_in.response_bytes > 0
    assert signed_in.latency_ms >= 0


def test_middleware_skips_ml_endpoints(client):
    _login(client)
    client.get("/api/ml/status")
    client.post("/api/ml/score", json=BENIGN)
    client.post("/api/ml/score/recent")
    assert not any(f.route.startswith("/api/ml") for f in _buffered(client))


def test_middleware_records_unhandled_errors_as_500(client):
    def boom():
        raise RuntimeError("boom")

    client.app.add_api_route("/api/test-boom", boom)
    with TestClient(client.app, raise_server_exceptions=False) as raw:
        assert raw.get("/api/test-boom").status_code == 500
    recorded = [f for f in _buffered(client) if f.route == "/api/test-boom"]
    assert [f.status for f in recorded] == [500]


def test_middleware_failure_never_breaks_requests_and_logs_once(client, shipped, monkeypatch):
    buffer = client.app.state.ml_runtime.buffer

    def broken_append(item):
        raise RuntimeError("buffer is broken")

    monkeypatch.setattr(buffer, "append", broken_append)
    first = client.get("/api/stand/public")
    second = client.get("/api/stand/public")
    assert first.status_code == 200 and second.status_code == 200
    line = _line(shipped, first)
    assert line["event.action"] == "ml.buffer_capture_failed"
    assert line["log.level"] == "warning"
    assert line["error.type"] == "RuntimeError"
    assert "event.action" not in _line(shipped, second)


def test_spa_catch_all_scans_are_unmatched_but_deep_links_are_not():
    from starlette.routing import Route

    from app.ml.contract import UNMATCHED_ROUTE
    from app.ml.middleware import SPA_CATCH_ALL, _route_template

    spa = Route(SPA_CATCH_ALL, lambda r: None)
    assert _route_template({"route": spa, "path": "/api/nope"}) == UNMATCHED_ROUTE
    assert _route_template({"route": spa, "path": "/.env"}) == UNMATCHED_ROUTE
    assert _route_template({"route": spa, "path": "/clients/5"}) == SPA_CATCH_ALL
    assert _route_template({"route": spa, "path": "/fonts/golos.woff2"}) == SPA_CATCH_ALL
    assert _route_template({}) == UNMATCHED_ROUTE


def test_capture_failure_never_overwrites_the_request_event():
    from app.ml.middleware import RequestFeatureMiddleware
    from app.observe import request_fields

    mw = RequestFeatureMiddleware(app=None, runtime=None)  # type: ignore[arg-type]
    token = request_fields.set({"event.action": "auth.login_failed"})
    try:
        mw._failed(RuntimeError("boom"), 401)
        assert request_fields.get()["event.action"] == "auth.login_failed"
    finally:
        request_fields.reset(token)
    mw.failures = 0
    token = request_fields.set({})
    try:
        mw._failed(RuntimeError("boom"), 500)
        fields = request_fields.get()
        assert fields["event.action"] == "ml.buffer_capture_failed"
        assert "log.level" not in fields  # a 500 keeps its status-derived "error" level
    finally:
        request_fields.reset(token)


def test_unexpected_model_exception_is_an_ml_error():
    import asyncio

    from app.ml.errors import MlError
    from app.ml.runtime import MlRuntime

    runtime = MlRuntime(buffer_size=10)

    def broken(model):
        raise ValueError("bad contribution")

    with pytest.raises(MlError) as caught:
        asyncio.run(runtime.run(broken))
    assert caught.value.kind == "error"
    assert isinstance(caught.value.__cause__, ValueError)
