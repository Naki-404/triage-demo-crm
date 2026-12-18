"""User administration helpers: password policy, temporary passwords, last-admin protection."""
from __future__ import annotations

import re
import secrets

from sqlalchemy.orm import Session

from ..errors import DomainError
from ..models import User, UserRole

USERNAME_RE = re.compile(r"^[a-z][a-z0-9_.-]{2,31}$")


class UserError(DomainError):
    status_code = 400


def validate_new_password(password: str, username: str) -> None:
    if len(password) < 10:
        raise UserError("Password must be at least 10 characters", 422)
    if not re.search(r"[A-Za-zЀ-ӿ]", password) or not re.search(r"\d", password):
        raise UserError("Password must contain a letter and a digit", 422)
    if username.lower() in password.lower():
        raise UserError("Password must not contain the user name", 422)


def temporary_password() -> str:
    return secrets.token_urlsafe(12) + "7a"


def active_admin_count(db: Session) -> int:
    return db.query(User).filter(User.role == UserRole.admin, User.is_active.is_(True)).count()
