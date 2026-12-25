from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import vulns
from ..auth import (
    clear_ip_failures,
    clear_login_failures,
    clear_session,
    create_session,
    find_login_user,
    get_current_user,
    ip_locked,
    is_locked,
    register_ip_failure,
    register_login_failure,
    require_roles,
    revoke_sessions,
    set_password,
    verify_or_burn,
    verify_password,
)
from ..db import get_db
from ..models import SessionToken, User, UserRole, utcnow
from ..observe import emit, mask_text
from ..schemas import (
    AuthOut,
    LinkCheckIn,
    LinkCheckOut,
    LinkUseIn,
    LoginIn,
    PasswordChangeIn,
    SessionOut,
    UserOut,
    UserPatch,
    WebhookTestOut,
)
from ..services import account_links, audit, webhooks
from ..services.account_links import LinkError
from ..services.users import UserError, validate_new_password

# one test ping per user per WEBHOOK_TEST_INTERVAL_S: the endpoint makes an outbound request
WEBHOOK_TEST_INTERVAL_S = 10
_last_webhook_test: dict[int, float] = {}

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=AuthOut)
def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    next: str | None = Query(default=None),
):
    ip = request.client.host if request.client else None
    user = find_login_user(db, payload.username)
    rate_limited = not vulns.no_rate_limit_login()
    if rate_limited and ((user and is_locked(user)) or ip_locked(ip)):
        emit("auth.login_locked", "warning", "login refused: account or address locked", request, username=mask_text(payload.username))
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not verify_or_burn(payload.password, user.password_hash if user else None) or user is None or not user.is_active:
        if rate_limited:
            register_login_failure(db, user)
            register_ip_failure(ip)
        emit("auth.login_failed", "warning", "invalid credentials", request, username=mask_text(payload.username))
        audit.record(db, user, "auth.login_failed", f"username={payload.username} ip={ip}")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    clear_login_failures(db, user)
    clear_ip_failures(ip)
    request.state.user_id = user.id
    create_session(db, user, response, request, remember=payload.remember)
    audit.record(db, user, "auth.login", f"ip={ip} remember={payload.remember}")
    out = AuthOut(user=UserOut.model_validate(user))
    if next:
        if vulns.open_redirect():  # noqa: SIM114 — keep vuln vs safe branches explicit for stand demos
            response.headers["X-Redirect-To"] = next
        elif next.startswith("/") and not next.startswith(("//", "/\\")):  # browsers read "/\\" as "//"
            response.headers["X-Redirect-To"] = next
    return out


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    user_id = clear_session(db, request, response)
    if user_id:
        audit.record(db, user_id, "auth.logout")
    return {"status": "ok"}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
def patch_me(
    payload: UserPatch,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    data = payload.model_dump(exclude_unset=True)
    if "role" in data:
        if vulns.mass_assignment():
            user.role = data.pop("role")
        else:
            data.pop("role")
    if "email" in data and data["email"] is not None:
        user.email = str(data["email"])
    if "full_name" in data:
        user.full_name = (data["full_name"] or "").strip() or None
    if "phone" in data:
        user.phone = (data["phone"] or "").strip() or None
    if "webhook_url" in data:
        url = data["webhook_url"]
        if url and not vulns.ssrf_webhook():
            url = webhooks.validate_webhook_url(url)
        user.webhook_url = url or None
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="E-mail is already used") from None
    db.refresh(user)
    audit.record(db, user, "profile.update", ", ".join(sorted(payload.model_dump(exclude_unset=True))))
    return UserOut.model_validate(user)


@router.post("/password")
def change_password(
    payload: PasswordChangeIn,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.must_change_password and not verify_password(payload.current_password or "", user.password_hash):
        emit("auth.password_change_refused", "warning", "wrong current password", request)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Current password is wrong")
    try:
        validate_new_password(payload.new_password, user.username)
    except UserError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(status_code=422, detail="The new password must differ from the current one")
    set_password(user, payload.new_password)
    # whoever else knew the old password is signed out; this browser stays signed in
    ended = revoke_sessions(db, user.id, keep_hash=request.state.session_hash)
    account_links.revoke_links(db, user.id)
    db.commit()
    audit.record(db, user, "auth.password_changed", f"sessions_ended={ended}")
    return {"status": "ok"}


@router.post("/link/check", response_model=LinkCheckOut)
def check_link(payload: LinkCheckIn, db: Session = Depends(get_db)):
    """Who a one-time link is for, so the page can greet the person and name the account."""
    try:
        link, user = account_links.find_link(db, payload.token)
    except LinkError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return LinkCheckOut(username=user.username, full_name=user.full_name, purpose=link.purpose, expires_at=link.expires_at)


@router.post("/link/use", response_model=AuthOut)
def use_link(payload: LinkUseIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Sets the password with a one-time link and signs the person in."""
    try:
        link, user = account_links.find_link(db, payload.token)
        validate_new_password(payload.new_password, user.username)
        account_links.consume_link(db, link)
    except LinkError as exc:
        emit("auth.link_refused", "warning", "one-time link refused", request)
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except UserError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    set_password(user, payload.new_password)
    revoke_sessions(db, user.id)
    db.commit()
    request.state.user_id = user.id
    create_session(db, user, response, request)
    audit.record(db, user, "auth.link_used", f"purpose={link.purpose}")
    return AuthOut(user=UserOut.model_validate(user))


@router.get("/sessions", response_model=list[SessionOut])
def my_sessions(request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    current = getattr(request.state, "session_hash", None)
    rows = db.query(SessionToken).filter(SessionToken.user_id == user.id, SessionToken.expires_at >= utcnow()).order_by(SessionToken.id.desc()).all()
    return [
        SessionOut(id=r.id, ip=r.ip, user_agent=r.user_agent, created_at=r.created_at, last_seen_at=r.last_seen_at,
                   expires_at=r.expires_at, current=r.token_hash == current)
        for r in rows
    ]


@router.delete("/sessions")
def revoke_other_sessions(request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Signs the user out everywhere except in this browser."""
    ended = revoke_sessions(db, user.id, keep_hash=request.state.session_hash)
    db.commit()
    audit.record(db, user, "auth.sessions_revoked", f"count={ended}")
    return {"status": "ok", "ended": ended}


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.query(SessionToken).filter(SessionToken.id == session_id, SessionToken.user_id == user.id).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    db.delete(row)
    db.commit()
    audit.record(db, user, "auth.session_revoked", f"session={session_id}")
    return {"status": "ok"}


@router.post("/me/webhook/test", response_model=WebhookTestOut)
def test_webhook(
    request: Request,
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager)),
):
    """Ping the profile webhook once."""
    if not user.webhook_url:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No webhook configured")
    import time

    now = time.monotonic()
    if now - _last_webhook_test.get(user.id, 0.0) < WEBHOOK_TEST_INTERVAL_S:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Try again in a few seconds")
    _last_webhook_test[user.id] = now
    result = webhooks.send_test(user.webhook_url)
    emit("profile.webhook_test", "info", f"webhook test -> {result['status_code']}", request)
    return WebhookTestOut(**result)
