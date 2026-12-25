"""User administration (admin) and the staff directory (everyone signed in)."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import get_current_user, hash_password, is_locked, require_roles, revoke_sessions, set_password
from ..db import get_db
from ..models import Client, SessionToken, Task, TaskStatus, User, UserRole, utcnow
from ..observe import emit
from ..schemas import ColleagueOut, UserAdminOut, UserAdminPatch, UserCreate, UserCreatedOut
from ..services import account_links, audit
from ..services.users import USERNAME_RE, active_admin_count, temporary_password

router = APIRouter(prefix="/api/users", tags=["users"])
ADMIN = require_roles(UserRole.admin)


def _admin_out(db: Session, user: User) -> UserAdminOut:
    out = UserAdminOut.model_validate(user)
    out.clients_count = db.query(func.count(Client.id)).filter(Client.owner_id == user.id).scalar() or 0
    out.open_tasks = db.query(func.count(Task.id)).filter(Task.assignee_id == user.id, Task.status == TaskStatus.open).scalar() or 0
    out.open_sessions = db.query(func.count(SessionToken.id)).filter(SessionToken.user_id == user.id, SessionToken.expires_at >= utcnow()).scalar() or 0
    out.locked_until = user.locked_until if is_locked(user) else None
    out.created_at = user.created_at
    return out


def _handover(db: Session, user: User, admin: User, purpose: str, password: str) -> UserCreatedOut:
    """The one answer that carries the access: a one-time link and, as a fallback, the temporary password."""
    raw, link = account_links.issue_link(db, user, purpose, admin.id)
    db.commit()
    return UserCreatedOut(user=_admin_out(db, user), temporary_password=password, link_path=f"/welcome#{raw}", link_expires_at=link.expires_at)


def _user_or_404(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Not found")
    return user


@router.get("/directory", response_model=list[ColleagueOut])
def directory(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Active colleagues for pickers (task assignee, lead owner)."""
    return [ColleagueOut.model_validate(u) for u in db.query(User).filter(User.is_active.is_(True)).order_by(User.username).all()]


@router.get("", response_model=list[UserAdminOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(ADMIN)):
    return [_admin_out(db, u) for u in db.query(User).order_by(User.id).all()]


@router.post("", response_model=UserCreatedOut, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, db: Session = Depends(get_db), admin: User = Depends(ADMIN)):
    username = payload.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(status_code=422, detail="User name: 3-32 chars, latin letters, digits, . _ -")
    if db.query(User).filter(func.lower(User.username) == username).first():
        raise HTTPException(status_code=409, detail="User name is already taken")
    password = temporary_password()
    user = User(
        username=username,
        email=str(payload.email),
        password_hash=hash_password(password),
        must_change_password=True,
        role=payload.role,
        is_active=True,
        full_name=(payload.full_name or "").strip() or None,
        phone=(payload.phone or "").strip() or None,
        max_discount_pct=100 if payload.role == UserRole.admin else payload.max_discount_pct,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="E-mail is already used") from None
    db.refresh(user)
    audit.record(db, admin, "user.created", f"user={user.username} role={user.role.value}")
    return _handover(db, user, admin, account_links.INVITE, password)


@router.patch("/{user_id}", response_model=UserAdminOut)
def patch_user(user_id: int, payload: UserAdminPatch, request: Request, db: Session = Depends(get_db), admin: User = Depends(ADMIN)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Not found")
    data = payload.model_dump(exclude_unset=True)
    demoting = user.role == UserRole.admin and (data.get("role", user.role) != UserRole.admin or data.get("is_active") is False)
    if demoting and active_admin_count(db) <= 1:
        raise HTTPException(status_code=409, detail="The last active administrator cannot be demoted or disabled")
    changes = []
    for key, raw in data.items():
        value = raw
        if key == "email" and raw is not None:
            value = str(raw)
        if key in ("full_name", "phone"):
            value = (raw or "").strip() or None
        if getattr(user, key) != value:
            changes.append(f"{key}={getattr(value, 'value', value)}")
            setattr(user, key, value)
    if user.role == UserRole.admin:
        user.max_discount_pct = 100
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="E-mail is already used") from None
    if data.get("is_active") is False or "role" in data:
        revoke_sessions(db, user.id)
        if data.get("is_active") is False:
            account_links.revoke_links(db, user.id)
        db.commit()
    if changes:
        audit.record(db, admin, "user.updated", f"user={user.username} " + " ".join(changes))
        if "role=" in " ".join(changes):
            emit("user.role_changed", "warning", f"role of {user.username} changed", request)
    db.refresh(user)
    return _admin_out(db, user)


@router.post("/{user_id}/reset-password", response_model=UserCreatedOut)
def reset_password(user_id: int, db: Session = Depends(get_db), admin: User = Depends(ADMIN)):
    user = _user_or_404(db, user_id)
    password = temporary_password()
    set_password(user, password, temporary=True)
    revoke_sessions(db, user.id)
    db.commit()
    audit.record(db, admin, "user.password_reset", f"user={user.username}")
    return _handover(db, user, admin, account_links.RESET, password)


@router.post("/{user_id}/unlock", response_model=UserAdminOut)
def unlock_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(ADMIN)):
    """Lifts the pause after too many wrong passwords; the password stays."""
    user = _user_or_404(db, user_id)
    user.failed_logins = 0
    user.locked_until = None
    db.commit()
    audit.record(db, admin, "user.unlocked", f"user={user.username}")
    return _admin_out(db, user)


@router.delete("/{user_id}/sessions", response_model=UserAdminOut)
def end_user_sessions(user_id: int, request: Request, db: Session = Depends(get_db), admin: User = Depends(ADMIN)):
    """Signs a person out everywhere, for example after a lost laptop. An administrator's own current session stays."""
    user = _user_or_404(db, user_id)
    ended = revoke_sessions(db, user.id, keep_hash=request.state.session_hash)
    db.commit()
    audit.record(db, admin, "user.sessions_ended", f"user={user.username} count={ended}")
    return _admin_out(db, user)
