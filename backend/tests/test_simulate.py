"""Stand attack-log simulation (local lab only)."""
from __future__ import annotations

import pytest

from app.config import settings


def _login(client, username="admin", password="Admin-2026!"):
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text


def test_simulate_catalog_and_brute_force(client, monkeypatch):
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    _login(client)

    catalog = client.get("/api/stand/simulate")
    assert catalog.status_code == 200
    ids = {s["id"] for s in catalog.json()["scenarios"]}
    assert "brute_force" in ids and "privilege_escalation" in ids

    r = client.post("/api/stand/simulate", json={"scenario": "brute_force", "count": 3})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["scenario"] == "brute_force"
    assert body["events"] == 3
    assert body["shipped"] is True
    assert len(body["request_ids"]) == 3


def test_simulate_unknown_scenario(client, monkeypatch):
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    _login(client)
    r = client.post("/api/stand/simulate", json={"scenario": "not_a_real_attack"})
    assert r.status_code == 422


def test_simulate_disabled_in_production(client, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    _login(client)
    r = client.post("/api/stand/simulate", json={"scenario": "brute_force"})
    assert r.status_code == 403


def test_simulate_admin_only(client, monkeypatch):
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    _login(client, "manager", "Manager-2026!")
    r = client.post("/api/stand/simulate", json={"scenario": "brute_force"})
    assert r.status_code == 403


def test_simulate_custom_manual_log(client, monkeypatch):
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    _login(client)
    r = client.post(
        "/api/stand/simulate/custom",
        json={
            "message": "manual privilege check failed for manager",
            "level": "error",
            "method": "PATCH",
            "path": "/api/auth/me",
            "status_code": 403,
            "attack": "T1078",
            "count": 2,
            "body": '{"role":"admin"}',
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["scenario"] == "custom"
    assert body["events"] == 2
    assert body["shipped"] is True
    assert len(body["request_ids"]) == 2


def test_simulate_custom_requires_message(client, monkeypatch):
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    _login(client)
    r = client.post("/api/stand/simulate/custom", json={"message": ""})
    assert r.status_code == 422


@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
def test_custom_method_reaches_shipper(client, monkeypatch, method):
    from app import simulate

    events = []

    class Capture:
        def ship(self, event):
            events.append(event)

    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    monkeypatch.setattr(settings, "ENVIRONMENT", "test")
    monkeypatch.setattr(simulate, "shipper", Capture)
    _login(client)
    response = client.post("/api/stand/simulate/custom", json={
        "message": "method contract", "method": method, "path": "/api/check",
    })
    assert response.status_code == 200
    assert len(events) == 1
    assert events[0]["http.request.method"] == method
    assert events[0]["trace.id"] == response.json()["request_ids"][0]


@pytest.mark.parametrize("method", ["TRACE", "CONNECT", "BREW", "get", ""])
def test_invalid_custom_method_does_not_ship(client, monkeypatch, method):
    from app import simulate

    def forbidden():
        pytest.fail("Rejected request must not reach the shipper")

    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", True)
    monkeypatch.setattr(simulate, "shipper", forbidden)
    _login(client)
    assert client.post("/api/stand/simulate/custom", json={
        "message": "invalid method", "method": method,
    }).status_code == 422


@pytest.mark.parametrize("endpoint,payload", [
    ("/api/stand/simulate", {"scenario": "sql_injection"}),
    ("/api/stand/simulate/custom", {"message": "access check"}),
])
@pytest.mark.parametrize("identity", ["anonymous", "manager", "viewer", "disabled", "production"])
def test_denied_simulation_never_ships(client, monkeypatch, endpoint, payload, identity):
    from app import simulate

    def forbidden():
        pytest.fail("Denied request must not reach the shipper")

    monkeypatch.setattr(simulate, "shipper", forbidden)
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", identity != "disabled")
    monkeypatch.setattr(settings, "ENVIRONMENT", "production" if identity == "production" else "test")
    if identity in ("manager", "viewer"):
        _login(client, identity, f"{identity.title()}-2026!")
    elif identity != "anonymous":
        _login(client)
    response = client.post(endpoint, json=payload)
    assert response.status_code == (401 if identity == "anonymous" else 403)
