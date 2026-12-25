import hashlib
from datetime import datetime

from fastapi import Depends, HTTPException, Request, Response, status
from passlib.context import CryptContext
from sqlalchemy import func
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import SessionToken, User, UserRole, new_session_token, session_expiry, utcnow

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")
COOKIE = "crm_session"


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return pwd_context.verify(password, password_hash)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def purge_expired_sessions(db: Session) -> None:
    db.query(SessionToken).filter(SessionToken.expires_at < utcnow()).delete()


def revoke_sessions(db: Session, user_id: int, *, keep_hash: str | None = None) -> int:
    query = db.query(SessionToken).filter(SessionToken.user_id == user_id)
    if keep_hash:
        query = query.filter(SessionToken.token_hash != keep_hash)
    return query.delete()


def create_session(db: Session, user: User, response: Response, request: Request | None = None, *, remember: bool = False) -> SessionToken:
    """Signs the user in. Without `remember` the cookie ends with the browser and the session after SESSION_EXPIRE_HOURS."""
    hours = settings.SESSION_REMEMBER_DAYS * 24 if remember else settings.SESSION_EXPIRE_HOURS
    raw = new_session_token()
    row = SessionToken(
        user_id=user.id,
        token_hash=hash_token(raw),
        expires_at=session_expiry(hours),
        ip=(request.client.host if request and request.client else None),
        user_agent=((request.headers.get("user-agent") or "")[:255] if request else None) or None,
        last_seen_at=utcnow(),
    )
    db.add(row)
    purge_expired_sessions(db)
    user.last_login_at = utcnow()
    db.commit()
    response.set_cookie(
        COOKIE,
        raw,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=hours * 3600 if remember else None,
    )
    return row


def clear_session(db: Session, request: Request, response: Response) -> int | None:
    """Ends the session of the request; returns whose it was."""
    raw = request.cookies.get(COOKIE)
    row = db.query(SessionToken).filter(SessionToken.token_hash == hash_token(raw)).first() if raw else None
    user_id = row.user_id if row else None
    if row:
        db.delete(row)
        db.commit()
    response.delete_cookie(COOKIE)
    return user_id


# With a temporary password only these work: see who I am, choose a password, leave.
_PASSWORD_CHANGE_PATHS = {"/api/auth/me", "/api/auth/password", "/api/auth/logout"}
PASSWORD_CHANGE_REQUIRED = "Password change required"


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    raw = request.cookies.get(COOKIE)
    if not raw:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    row = db.query(SessionToken).filter(SessionToken.token_hash == hash_token(raw)).first()
    if row is None or row.expires_at < utcnow():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    from .services.infra_faults import clock_skew_detail  # late: services import auth helpers

    skew = clock_skew_detail()
    if skew:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=skew)
    user = db.get(User, row.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    request.state.user_id = user.id
    request.state.user_role = user.role.value  # read by the ML request buffer (app/ml/middleware.py)
    request.state.session_hash = row.token_hash
    if row.last_seen_at is None or (utcnow() - row.last_seen_at).total_seconds() > 60:
        row.last_seen_at = utcnow()
        db.commit()
    if user.must_change_password and request.url.path not in _PASSWORD_CHANGE_PATHS:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=PASSWORD_CHANGE_REQUIRED)
    return user


def find_login_user(db: Session, identifier: str) -> User | None:
    """The account by user name or e-mail, whatever the case. A user name never contains "@", so the two cannot clash."""
    name = identifier.strip().lower()
    column = User.email if "@" in name else User.username
    return db.query(User).filter(func.lower(column) == name).order_by(User.id).first()


def set_password(user: User, password: str, *, temporary: bool = False) -> None:
    """A new password lifts a lock; the caller ends sessions and commits."""
    user.password_hash = hash_password(password)
    user.must_change_password = temporary
    user.password_changed_at = utcnow()
    user.failed_logins = 0
    user.locked_until = None


# A hash that is verified when the user name does not exist, so a missing account costs the same time as a wrong
# password and the login endpoint does not leak which user names are real.
_DUMMY_HASH = hash_password("dummy-password-for-timing")

# Failed logins per client address; one address trying many accounts is locked like one account trying many passwords.
_ip_failures: dict[str, tuple[int, datetime]] = {}


def verify_or_burn(password: str, password_hash: str | None) -> bool:
    if password_hash is None:
        verify_password(password, _DUMMY_HASH)
        return False
    return verify_password(password, password_hash)


def ip_locked(ip: str | None) -> bool:
    if not ip:
        return False
    count, until = _ip_failures.get(ip, (0, utcnow()))
    return count >= settings.LOGIN_IP_MAX_FAILURES and until > utcnow()


def register_ip_failure(ip: str | None) -> None:
    if not ip:
        return
    from datetime import timedelta

    count, until = _ip_failures.get(ip, (0, utcnow()))
    if until <= utcnow():
        count = 0
    _ip_failures[ip] = (count + 1, utcnow() + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES))
    if len(_ip_failures) > 10_000:
        # drop expired entries first, then the oldest ones; never wipe active locks wholesale
        now = utcnow()
        for key in [k for k, (_, t) in _ip_failures.items() if t <= now]:
            _ip_failures.pop(key, None)
        while len(_ip_failures) > 10_000:
            _ip_failures.pop(next(iter(_ip_failures)))


def clear_ip_failures(ip: str | None) -> None:
    if ip:
        _ip_failures.pop(ip, None)


def require_roles(*roles: UserRole):
    def _dep(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
        return user

    return _dep


def register_login_failure(db: Session, user: User | None) -> None:
    if user is None:
        return
    user.failed_logins = (user.failed_logins or 0) + 1
    if user.failed_logins >= settings.LOGIN_MAX_FAILURES:
        from datetime import timedelta

        user.locked_until = utcnow() + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
        user.failed_logins = 0
    db.commit()


def clear_login_failures(db: Session, user: User) -> None:
    user.failed_logins = 0
    user.locked_until = None
    db.commit()


def is_locked(user: User) -> bool:
    return bool(user.locked_until and user.locked_until > utcnow())
