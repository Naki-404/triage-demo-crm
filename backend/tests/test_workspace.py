"""Workspace modules: users, profile, leads, tasks, documents, audit, refunds, shared contract link, HTTP hardening."""
from __future__ import annotations

import random
from decimal import Decimal

from app.auth import hash_password
from app.config import settings
from app.iin import generate_iin
from app.models import Client, Contract, ContractStatus, Payment, PaymentStatus, User, UserRole, utcnow

PASSWORDS = {"admin": "Admin-2026!", "manager": "Manager-2026!", "viewer": "Viewer-2026!", "other": "Other-2026!x"}


def login(client, username="admin"):
    r = client.post("/api/auth/login", json={"username": username, "password": PASSWORDS[username]})
    assert r.status_code == 200, r.text
    return r


def second_manager(db):
    user = User(username="other", email="other@example.com", password_hash=hash_password(PASSWORDS["other"]),
                role=UserRole.manager, is_active=True, max_discount_pct=10)
    db.add(user)
    db.commit()
    return user


def contract_with_payment(db, amount="200000", total="300000"):
    owner = db.query(User).filter(User.username == "manager").one()
    cl = db.query(Client).filter(Client.owner_id == owner.id).first()
    contract = Contract(number=f"T-{random.randint(1000, 9999)}", client_id=cl.id, status=ContractStatus.active,
                        total_kzt=Decimal(total), signed_at=utcnow())
    db.add(contract)
    db.flush()
    payment = Payment(contract_id=contract.id, amount_kzt=Decimal(amount), status=PaymentStatus.paid, external_id=f"x-{contract.id}",
                      paid_at=utcnow())
    db.add(payment)
    db.commit()
    return contract, payment


# ------------------------------------------------------------------------------------------- HTTP hardening
def test_security_headers_on_api(client):
    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    login(client)
    assert "default-src 'none'" in client.get("/api/auth/me").headers["content-security-policy"]


def test_cross_origin_write_with_session_is_refused(client):
    login(client)
    r = client.post("/api/leads", json={"name": "X"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    ok = client.post("/api/leads", json={"name": "X"}, headers={"Origin": "http://localhost:5174"})
    assert ok.status_code == 201


def test_stand_get_requires_stand_control(client, monkeypatch):
    login(client)
    assert client.get("/api/stand").status_code == 200
    monkeypatch.setattr(settings, "STAND_CONTROL_ENABLED", False)
    assert client.get("/api/stand").status_code == 403


# ------------------------------------------------------------------------------------------- profile and sessions
def test_profile_duplicate_email_is_409_and_name_saved(client):
    login(client, "manager")
    assert client.patch("/api/auth/me", json={"email": "admin@example.com"}).status_code == 409
    r = client.patch("/api/auth/me", json={"full_name": "Алия Серикова", "phone": "+77001112233"})
    assert r.status_code == 200 and r.json()["full_name"] == "Алия Серикова" and r.json()["phone"] == "+77001112233"


def test_password_change_rules(client):
    login(client, "manager")
    assert client.post("/api/auth/password", json={"current_password": "wrong", "new_password": "Fresh-pass-2027"}).status_code == 403
    assert client.post("/api/auth/password", json={"current_password": PASSWORDS["manager"], "new_password": "short1"}).status_code == 422
    assert client.post("/api/auth/password", json={"current_password": PASSWORDS["manager"], "new_password": "onlyletterslong"}).status_code == 422
    ok = client.post("/api/auth/password", json={"current_password": PASSWORDS["manager"], "new_password": "Fresh-pass-2027"})
    assert ok.status_code == 200
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"username": "manager", "password": PASSWORDS["manager"]}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "manager", "password": "Fresh-pass-2027"}).status_code == 200


def test_sessions_list_and_revoke(client):
    login(client, "manager")
    rows = client.get("/api/auth/sessions").json()
    assert len(rows) == 1 and rows[0]["current"] is True
    assert client.delete("/api/auth/sessions/99999").status_code == 404
    assert client.delete(f"/api/auth/sessions/{rows[0]['id']}").status_code == 200
    assert client.get("/api/auth/me").status_code == 401


# ------------------------------------------------------------------------------------------------ users
def test_user_admin_flow(client, db):
    login(client, "manager")
    assert client.get("/api/users").status_code == 403
    assert client.post("/api/users", json={"username": "newbie", "email": "n@example.com"}).status_code == 403
    client.post("/api/auth/logout")

    login(client, "admin")
    created = client.post("/api/users", json={"username": "Newbie", "email": "n@example.com", "role": "manager", "full_name": "Новичок"})
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["user"]["username"] == "newbie" and len(body["temporary_password"]) >= 12
    assert client.post("/api/users", json={"username": "newbie", "email": "z@example.com"}).status_code == 409
    assert client.post("/api/users", json={"username": "x y", "email": "y@example.com"}).status_code == 422
    uid = body["user"]["id"]

    # the new user can sign in with the temporary password, then an admin disables the account and the session dies
    other = client.__class__(client.app)
    assert other.post("/api/auth/login", json={"username": "newbie", "password": body["temporary_password"]}).status_code == 200
    assert client.patch(f"/api/users/{uid}", json={"is_active": False}).status_code == 200
    assert other.get("/api/auth/me").status_code == 401


def test_last_admin_cannot_be_demoted(client, db):
    login(client, "admin")
    admin_id = db.query(User).filter(User.username == "admin").one().id
    assert client.patch(f"/api/users/{admin_id}", json={"role": "manager"}).status_code == 409
    assert client.patch(f"/api/users/{admin_id}", json={"is_active": False}).status_code == 409


def test_reset_password_revokes_sessions(client, db):
    login(client, "manager")
    mgr_id = db.query(User).filter(User.username == "manager").one().id
    other = client.__class__(client.app)
    other.post("/api/auth/login", json={"username": "admin", "password": PASSWORDS["admin"]})
    r = other.post(f"/api/users/{mgr_id}/reset-password")
    assert r.status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert other.post("/api/auth/login", json={"username": "manager", "password": r.json()["temporary_password"]}).status_code == 200


def test_directory_is_available_to_every_role(client):
    login(client, "viewer")
    names = {u["username"] for u in client.get("/api/users/directory").json()}
    assert {"admin", "manager", "viewer"} <= names


# ------------------------------------------------------------------------------------------------ leads
def test_leads_lifecycle_and_scope(client, db):
    login(client, "manager")
    created = client.post("/api/leads", json={"name": "Мадина", "phone": "+77010000000", "source": "instagram"})
    assert created.status_code == 201
    lead_id = created.json()["id"]
    assert client.patch(f"/api/leads/{lead_id}", json={"stage": "contacted"}).json()["stage"] == "contacted"
    funnel = client.get("/api/leads/funnel").json()
    assert funnel["stages"]["contacted"] == 1 and funnel["created_30d"] == 1
    assert client.get("/api/leads?sort=name:desc&q=Мад").json()["total"] == 1
    assert client.get("/api/leads?sort=1=1").status_code == 422
    assert client.get("/api/leads/sources").json() == ["instagram"]

    second_manager(db)
    client.post("/api/auth/logout")
    login(client, "other")
    assert client.get(f"/api/leads/{lead_id}").status_code == 404
    assert client.get("/api/leads").json()["total"] == 0
    client.post("/api/auth/logout")

    login(client, "viewer")
    assert client.get("/api/leads").json()["total"] == 1
    assert client.post("/api/leads", json={"name": "Nope"}).status_code == 403


def test_lead_conversion_creates_client(client):
    login(client, "manager")
    lead_id = client.post("/api/leads", json={"name": "Руслан Т", "phone": "+77011111111"}).json()["id"]
    assert client.post(f"/api/leads/{lead_id}/convert", json={"iin": "123456789012"}).status_code == 422
    iin = generate_iin(random.Random(7))
    r = client.post(f"/api/leads/{lead_id}/convert", json={"iin": iin})
    assert r.status_code == 200, r.text
    assert r.json()["stage"] == "won" and r.json()["client_id"]
    assert client.get(f"/api/customers/{r.json()['client_id']}").json()["iin"] == iin
    assert client.post(f"/api/leads/{lead_id}/convert", json={"iin": iin}).status_code == 409
    assert client.patch(f"/api/leads/{lead_id}", json={"stage": "lost"}).status_code == 409
    assert client.delete(f"/api/leads/{lead_id}").status_code == 409


def test_leads_export_csv(client):
    login(client, "manager")
    client.post("/api/leads", json={"name": "=HYPERLINK(1)", "source": "site"})
    r = client.get("/api/leads/export")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "'=HYPERLINK(1)" in r.text


# ------------------------------------------------------------------------------------------------ tasks
def test_tasks_flow(client, db):
    login(client, "manager")
    cid = db.query(Client).first().id
    t = client.post("/api/tasks", json={"title": "Позвонить", "due_date": "2020-01-01", "client_id": cid, "priority": "high"})
    assert t.status_code == 201, t.text
    task = t.json()
    assert task["overdue"] is True and task["client_name"]
    assert client.get("/api/tasks?overdue=true").json()[0]["id"] == task["id"]
    done = client.patch(f"/api/tasks/{task['id']}", json={"status": "done"}).json()
    assert done["status"] == "done" and done["completed_at"] and done["overdue"] is False
    c = client.post(f"/api/tasks/{task['id']}/comments", json={"body": "Перезвонил"})
    assert c.status_code == 201
    assert client.get(f"/api/tasks/{task['id']}/comments").json()[0]["body"] == "Перезвонил"
    assert client.get(f"/api/tasks/{task['id']}").json()["comments_count"] == 1
    assert client.post("/api/tasks", json={"title": "x", "assignee_id": 9999}).status_code == 404
    assert client.post("/api/tasks", json={"title": "x", "client_id": 9999}).status_code == 404


def test_task_visibility_and_delete_rules(client, db):
    other = second_manager(db)
    login(client, "manager")
    tid = client.post("/api/tasks", json={"title": "Моя", "assignee_id": other.id}).json()["id"]
    client.post("/api/auth/logout")
    login(client, "other")
    assert client.get(f"/api/tasks/{tid}").status_code == 200  # assigned to them
    assert client.delete(f"/api/tasks/{tid}").status_code == 403  # not the author
    mine = client.post("/api/tasks", json={"title": "Чужая никому"}).json()["id"]
    client.post("/api/auth/logout")
    login(client, "manager")
    assert client.get(f"/api/tasks/{mine}").status_code == 404
    assert client.patch(f"/api/tasks/{mine}", json={"title": "x"}).status_code == 404
    assert client.post(f"/api/tasks/{mine}/comments", json={"body": "x"}).status_code == 404
    assert client.get(f"/api/tasks/{mine}/comments").status_code == 404  # comments follow task visibility
    assert client.delete(f"/api/tasks/{tid}").status_code == 204


# --------------------------------------------------------------------------------------------- documents
def test_documents_upload_download_and_rules(client, db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    login(client, "manager")
    cid = db.query(Client).first().id
    up = client.post(f"/api/customers/{cid}/documents", files={"file": ("../../scan.pdf", b"%PDF-1.4 test", "application/pdf")},
                     data={"kind": "passport"})
    assert up.status_code == 201, up.text
    doc = up.json()
    assert doc["filename"] == "scan.pdf" and doc["kind"] == "passport" and doc["size"] == 13
    assert [p.name for p in tmp_path.iterdir()] != ["scan.pdf"]  # stored under a random name
    got = client.get(f"/api/documents/{doc['id']}/file")
    assert got.status_code == 200 and got.content == b"%PDF-1.4 test"
    assert client.post(f"/api/customers/{cid}/documents", files={"file": ("run.exe", b"MZ", "application/octet-stream")}).status_code == 415
    assert client.post(f"/api/customers/{cid}/documents", files={"file": ("a.pdf", b"", "application/pdf")}).status_code == 422
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 4)
    assert client.post(f"/api/customers/{cid}/documents", files={"file": ("b.pdf", b"12345", "application/pdf")}).status_code == 413
    assert len(client.get(f"/api/customers/{cid}/documents").json()) == 1

    second_manager(db)
    client.post("/api/auth/logout")
    login(client, "other")
    assert client.get(f"/api/documents/{doc['id']}/file").status_code == 404
    assert client.get(f"/api/customers/{cid}/documents").status_code == 404
    client.post("/api/auth/logout")
    login(client, "manager")
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert list(tmp_path.iterdir()) == []


# ------------------------------------------------------------------------------------------------- audit
def test_audit_is_admin_only_and_records_events(client):
    client.post("/api/auth/login", json={"username": "manager", "password": "bad-password"})
    login(client, "manager")
    client.post("/api/leads", json={"name": "Z"})
    assert client.get("/api/audit").status_code == 403
    client.post("/api/auth/logout")
    login(client, "admin")
    page = client.get("/api/audit").json()
    actions = {i["action"] for i in page["items"]}
    assert {"auth.login_failed", "auth.login", "lead.created"} <= actions
    assert "auth.login_failed" in page["actions"]
    only = client.get("/api/audit?action=lead.created").json()
    assert only["total"] == 1 and only["items"][0]["username"] == "manager"
    assert client.get("/api/audit?q=bad").status_code == 200
    csv = client.get("/api/audit/export")
    assert csv.status_code == 200 and csv.text.startswith("id,time,user,action,detail,request_id")


# ---------------------------------------------------------------------------------------- refunds & sharing
def test_refund_rules(client, db):
    _, payment = contract_with_payment(db, amount="200000")
    login(client, "manager")
    assert client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "250000"}).status_code == 400
    assert client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "150000"}).status_code == 403  # over the manager limit
    part = client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "50000", "reason": "перенос"})
    assert part.status_code == 201
    assert client.get(f"/api/payments/{payment.id}/refunds").json()[0]["reason"] == "перенос"
    rows = client.get("/api/payments").json()["items"]
    assert Decimal(rows[0]["refunded_kzt"]) == Decimal("50000")
    client.post("/api/auth/logout")

    login(client, "admin")
    full = client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "200000"})
    assert full.status_code == 201
    db.refresh(payment)
    assert payment.status == PaymentStatus.refunded
    assert client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "1"}).status_code == 409


def test_refund_hidden_from_other_manager(client, db):
    _, payment = contract_with_payment(db)
    second_manager(db)
    login(client, "other")
    assert client.post(f"/api/payments/{payment.id}/refunds", json={"amount_kzt": "10"}).status_code == 404


def test_shared_contract_link(client, db):
    contract, _ = contract_with_payment(db)
    login(client, "manager")
    url = client.post(f"/api/contracts/{contract.id}/share").json()["url"]
    page, query = url.split("#")
    assert page == f"{settings.BASE_URL.rstrip('/')}/share/{contract.id}"
    client.post("/api/auth/logout")
    public = client.get(f"/api/public/contracts/{contract.id}?{query}")
    assert public.status_code == 200 and public.json()["number"] == contract.number
    assert public.json()["discount_pct"] == 0 and public.json()["expires_at"] is None
    assert client.get(f"/api/public/contracts/{contract.id}?sig=deadbeef").status_code == 404
    assert client.get("/api/public/contracts/999999?sig=deadbeef").status_code == 404


def test_share_requires_access(client, db):
    contract, _ = contract_with_payment(db)
    second_manager(db)
    login(client, "other")
    assert client.post(f"/api/contracts/{contract.id}/share").status_code == 404
    client.post("/api/auth/logout")
    login(client, "viewer")
    assert client.post(f"/api/contracts/{contract.id}/share").status_code == 403


# ------------------------------------------------------------------------------------------ payment hardening
def test_desk_payment_settles_and_webhook_rules(client, db):
    contract, payment = contract_with_payment(db, amount="100000", total="300000")
    other, _ = contract_with_payment(db, amount="1000", total="300000")
    from app.services import payments as svc

    # a gateway id cannot be replayed against another contract (it would return the first contract's payment)
    import pytest
    with pytest.raises(svc.CommerceError) as exc:
        svc.record_payment(db, contract_id=other.id, amount_kzt=Decimal("10"), external_id=payment.external_id)
    assert exc.value.status_code == 409
    # the same contract still gets the original payment back (idempotent delivery)
    assert svc.record_payment(db, contract_id=contract.id, amount_kzt=Decimal("100000"), external_id=payment.external_id).id == payment.id
    # drafts do not take payments
    contract.status = ContractStatus.draft
    db.commit()
    with pytest.raises(svc.CommerceError) as exc:
        svc.record_payment(db, contract_id=contract.id, amount_kzt=Decimal("10"), external_id="new-one")
    assert exc.value.status_code == 409
