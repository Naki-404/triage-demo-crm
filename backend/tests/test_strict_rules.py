"""Rules that are strict on a production server (settings.strict_rules) and looser on the lab stand."""
from __future__ import annotations

import time
from datetime import datetime

import pytest
from test_workspace import contract_with_payment, login

from app.config import settings
from app.models import Client, Refund
from app.routers.billing import share_signature, strict_share_signature

PDF = b"%PDF-1.4 test"


@pytest.fixture()
def strict(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", "k" * 40)


def test_contract_link_needs_the_server_key_and_expires(client, db, strict):
    contract, _ = contract_with_payment(db)
    login(client, "manager")
    url = client.post(f"/api/contracts/{contract.id}/share").json()["url"]
    client.post("/api/auth/logout")
    base = f"/api/public/contracts/{contract.id}"
    path = f"{base}?{url.split('#')[1]}"
    shown = client.get(path)
    assert shown.status_code == 200
    assert set(shown.json()["client"]) == {"name"}  # whoever holds the link does not get the phone or e-mail
    assert datetime.fromisoformat(shown.json()["expires_at"]).timestamp() > time.time() + 29 * 86400
    assert client.get(f"{base}?sig={share_signature(contract)}").status_code == 404  # computable from the number alone
    past = int(time.time()) - 1
    assert client.get(f"{base}?exp={past}&sig={strict_share_signature(contract, past)}").status_code == 404
    later = path.replace("exp=", "exp=9")
    assert client.get(later).status_code == 404


def test_link_throttle_ignores_a_forged_forwarded_header(client, db, strict):
    contract, _ = contract_with_payment(db)
    codes = [client.get(f"/api/public/contracts/{contract.id}?sig=x", headers={"X-Forwarded-For": f"10.0.0.{i}"}).status_code for i in range(22)]
    assert codes[0] == 404 and codes[-1] == 429


def test_lead_sort_takes_only_known_columns(client, strict):
    login(client, "manager")
    client.post("/api/leads", json={"name": "Б"})
    client.post("/api/leads", json={"name": "А"})
    assert [x["name"] for x in client.get("/api/leads?sort=name:asc").json()["items"]] == ["А", "Б"]
    for bad in ("id,(select 1)", "name,id", "owner_id", "password_hash"):
        assert client.get("/api/leads", params={"sort": bad}).status_code == 422


def test_refunds_count_together(client, db, strict):
    _, payment = contract_with_payment(db, amount="200000")
    url = f"/api/payments/{payment.id}/refunds"
    login(client, "manager")
    assert client.post(url, json={"amount_kzt": "60000"}).status_code == 201
    assert client.post(url, json={"amount_kzt": "60000"}).status_code == 403  # 120 000 together, over the manager limit
    client.post("/api/auth/logout")
    login(client, "admin")
    assert client.post(url, json={"amount_kzt": "150000"}).status_code == 400  # more than was paid
    assert client.post(url, json={"amount_kzt": "140000"}).status_code == 201
    db.refresh(payment)
    assert payment.status.value == "refunded" and db.query(Refund).count() == 2


def test_document_type_comes_from_the_content(client, db, strict, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    login(client, "manager")
    url = f"/api/customers/{db.query(Client).first().id}/documents"
    html = client.post(url, files={"file": ("scan.pdf", b"<script>1</script>", "text/html")})
    assert html.status_code == 415
    ok = client.post(url, files={"file": ("scan.pdf", PDF, "text/html")})
    assert ok.status_code == 201
    assert client.get(f"/api/documents/{ok.json()['id']}/file").headers["content-type"] == "application/pdf"


def test_exports_quote_formulas_in_every_text_column(client, strict):
    login(client, "manager")
    client.post("/api/leads", json={"name": "Дана", "source": "=1+1", "comment": "=HYPERLINK(1)"})
    text = client.get("/api/leads/export").text
    assert "'=1+1" in text and "'=HYPERLINK(1)" in text


def test_1c_export_time_is_kept_on_the_contract(client, db):
    contract, _ = contract_with_payment(db)
    login(client, "manager")
    assert client.get(f"/api/contracts/{contract.id}").json()["exported_1c_at"] is None
    assert client.get(f"/api/contracts/{contract.id}/export/1c").status_code == 200
    assert client.get(f"/api/contracts/{contract.id}").json()["exported_1c_at"]
