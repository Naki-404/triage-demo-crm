"""Signing in: by e-mail, "keep me signed in", temporary passwords, one-time links, sessions, locks, and what the log sees."""
from __future__ import annotations

from datetime import timedelta

import pytest

from app import logging_ecs
from app.models import AccountLink, AuditLog, SessionToken, User, utcnow
from app.observe import mask_text

ADMIN = "Admin-2026!"
MANAGER = "Manager-2026!"
FRESH = "Fresh-pass-2027"


def login(client, username="admin", password=ADMIN, **extra):
    return client.post("/api/auth/login", json={"username": username, "password": password, **extra})


def browser(client):
    """Another browser on the same app: its own cookies."""
    return client.__class__(client.app)


def invite(client, username="aigerim"):
    r = client.post("/api/users", json={"username": username, "email": f"{username}@example.com", "full_name": "Айгерим"})
    assert r.status_code == 201, r.text
    return r.json()


def token_of(created):
    path, _, token = created["link_path"].partition("#")
    assert path == "/welcome" and len(token) >= 40
    return token


# ----------------------------------------------------------------------------------------------- sign-in
@pytest.mark.parametrize("identifier", ["manager", "MANAGER", " Manager ", "manager@example.com", "Manager@Example.com"])
def test_sign_in_by_name_or_email_in_any_case(client, identifier):
    r = login(client, identifier, MANAGER)
    assert r.status_code == 200 and r.json()["user"]["username"] == "manager"


def test_email_sign_in_locks_the_same_account(client):
    for _ in range(5):
        assert login(client, "viewer@example.com", "nope-nope-1").status_code == 401
    assert login(client, "viewer", "Viewer-2026!").status_code == 401


def test_remember_decides_how_long_the_session_lives(client, db):
    short = login(client, "manager", MANAGER).headers["set-cookie"]
    assert "Max-Age" not in short  # ends with the browser
    first = db.query(SessionToken).order_by(SessionToken.id.desc()).first()
    assert first.expires_at < utcnow() + timedelta(hours=25)
    long = login(client, "manager", MANAGER, remember=True).headers["set-cookie"]
    assert f"Max-Age={30 * 86400}" in long and "HttpOnly" in long
    last = db.query(SessionToken).order_by(SessionToken.id.desc()).first()
    assert last.expires_at > utcnow() + timedelta(days=29)


def test_logout_is_audited(client, db):
    login(client, "manager", MANAGER)
    client.post("/api/auth/logout")
    row = db.query(AuditLog).filter(AuditLog.action == "auth.logout").one()
    assert db.get(User, row.user_id).username == "manager"


# ------------------------------------------------------------------------------------ temporary password, links
def test_temporary_password_only_lets_you_choose_a_new_one(client):
    login(client)
    created = invite(client)
    b = browser(client)
    r = login(b, "aigerim", created["temporary_password"])
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is True
    assert b.get("/api/auth/me").status_code == 200
    blocked = b.get("/api/customers")
    assert blocked.status_code == 403 and blocked.json()["detail"] == "Password change required"
    same = b.post("/api/auth/password", json={"current_password": created["temporary_password"], "new_password": created["temporary_password"]})
    assert same.status_code == 422
    assert b.post("/api/auth/password", json={"new_password": FRESH}).status_code == 200
    assert b.get("/api/customers").status_code == 200
    # from now on the current password is asked again
    assert b.post("/api/auth/password", json={"new_password": "Third-pass-2028"}).status_code == 403
    # the invitation is spent once the person has a password of their own
    assert b.post("/api/auth/link/check", json={"token": token_of(created)}).status_code == 410


def test_invitation_link_sets_the_password_and_signs_in_once(client, db):
    login(client)
    created = invite(client)
    token = token_of(created)
    assert db.query(AccountLink).one().token_hash != token
    b = browser(client)
    info = b.post("/api/auth/link/check", json={"token": token}).json()
    assert info["username"] == "aigerim" and info["full_name"] == "Айгерим" and info["purpose"] == "invite"
    weak = b.post("/api/auth/link/use", json={"token": token, "new_password": "aigerim12345"})
    assert weak.status_code == 422  # and the link is still good
    used = b.post("/api/auth/link/use", json={"token": token, "new_password": FRESH})
    assert used.status_code == 200 and used.json()["user"]["must_change_password"] is False
    assert b.get("/api/customers").status_code == 200
    assert browser(client).post("/api/auth/link/use", json={"token": token, "new_password": "Another-1234"}).status_code == 410
    assert login(browser(client), "aigerim", created["temporary_password"]).status_code == 401
    assert login(browser(client), "aigerim", FRESH).status_code == 200


def test_reset_link_replaces_older_links_and_expires(client, db):
    login(client)
    first = invite(client)
    uid = first["user"]["id"]
    second = client.post(f"/api/users/{uid}/reset-password").json()
    b = browser(client)
    assert b.post("/api/auth/link/check", json={"token": token_of(first)}).status_code == 410
    assert b.post("/api/auth/link/check", json={"token": token_of(second)}).json()["purpose"] == "reset"
    db.query(AccountLink).update({AccountLink.expires_at: utcnow() - timedelta(minutes=1)})
    db.commit()
    assert b.post("/api/auth/link/use", json={"token": token_of(second), "new_password": FRESH}).status_code == 410


def test_link_of_a_disabled_account_does_not_work(client):
    login(client)
    created = invite(client)
    assert client.patch(f"/api/users/{created['user']['id']}", json={"is_active": False}).status_code == 200
    assert browser(client).post("/api/auth/link/check", json={"token": token_of(created)}).status_code == 410


# ------------------------------------------------------------------------------------------- sessions, locks
def test_password_change_signs_out_other_browsers(client):
    login(client, "manager", MANAGER)
    laptop = browser(client)
    login(laptop, "manager", MANAGER)
    assert client.post("/api/auth/password", json={"current_password": MANAGER, "new_password": FRESH}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200
    assert laptop.get("/api/auth/me").status_code == 401


def test_sign_out_everywhere_else(client):
    login(client, "manager", MANAGER)
    others = [browser(client), browser(client)]
    for b in others:
        login(b, "manager", MANAGER)
    assert client.delete("/api/auth/sessions").json()["ended"] == 2
    assert [b.get("/api/auth/me").status_code for b in others] == [401, 401]
    assert len(client.get("/api/auth/sessions").json()) == 1


def test_admin_sees_and_lifts_a_lock_and_ends_sessions(client, db):
    viewer = browser(client)
    assert login(viewer, "viewer", "Viewer-2026!").status_code == 200
    for _ in range(5):
        login(browser(client), "viewer", "nope-nope-1")
    login(client)
    row = next(u for u in client.get("/api/users").json() if u["username"] == "viewer")
    assert row["locked_until"] and row["open_sessions"] == 1
    assert client.post(f"/api/users/{row['id']}/unlock").json()["locked_until"] is None
    assert login(browser(client), "viewer", "Viewer-2026!").status_code == 200
    assert client.delete(f"/api/users/{row['id']}/sessions").json()["open_sessions"] == 0
    assert viewer.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize(("method", "path"), [("post", "/unlock"), ("delete", "/sessions"), ("post", "/reset-password")])
def test_account_actions_are_for_administrators(client, db, method, path):
    admin_id = db.query(User).filter(User.username == "admin").one().id
    login(client, "manager", MANAGER)
    assert getattr(client, method)(f"/api/users/{admin_id}{path}").status_code == 403


def test_directory_shows_only_what_pickers_need(client):
    login(client, "viewer", "Viewer-2026!")
    assert set(client.get("/api/users/directory").json()[0]) == {"id", "username", "full_name", "role", "is_active"}


# ------------------------------------------------------------------------------------------------ the log
def test_secret_fields_are_masked_by_the_end_of_their_name():
    text = mask_text('{"current_password": "Old-1", "new_password":"N\\"ew-2", "token":"tok-3", "card_token":"c-4", "name":"Дана"}')
    assert "Дана" in text
    for secret in ("Old-1", "ew-2", "tok-3", "c-4"):
        assert secret not in text


def test_failed_password_change_does_not_log_passwords(client, monkeypatch):
    lines = []

    class Memory(logging_ecs.LogShipper):
        def ship(self, event):
            lines.append(str(event))

    monkeypatch.setattr(logging_ecs, "_shipper", Memory())
    login(client, "manager@example.com", "Wrong-guess-77")
    login(client, "manager", MANAGER)
    client.post("/api/auth/password", json={"current_password": "Wrong-guess-88", "new_password": "Secret-new-99"})
    client.post("/api/auth/link/use", json={"token": "leaked-token-value", "new_password": "Secret-new-99"})
    log = "\n".join(lines)
    assert "/api/auth/password" in log and "/api/auth/link/use" in log
    for secret in ("Wrong-guess-77", "Wrong-guess-88", "Secret-new-99", "leaked-token-value", "manager@example.com"):
        assert secret not in log
