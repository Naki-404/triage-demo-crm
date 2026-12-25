"""One-time links with which a person sets their own password: an invitation or a password reset.

The CRM has no mail server, so an administrator copies the link and sends it by any channel. Only the hash of the
token is stored. The SPA puts the token in the URL fragment, which browsers never send to a server, so it does not
reach the access log.
"""
from __future__ import annotations

import secrets
from datetime import timedelta

from sqlalchemy.orm import Session

from ..auth import hash_token
from ..config import settings
from ..errors import DomainError
from ..models import AccountLink, User, utcnow

INVITE = "invite"
RESET = "reset"


class LinkError(DomainError):
    """Unknown, used, expired and revoked links answer alike."""

    status_code = 410

    def __init__(self) -> None:
        super().__init__("The link is invalid or has expired")


def revoke_links(db: Session, user_id: int) -> None:
    db.query(AccountLink).filter(AccountLink.user_id == user_id, AccountLink.used_at.is_(None)).delete()


def issue_link(db: Session, user: User, purpose: str, created_by: int) -> tuple[str, AccountLink]:
    """A new link; earlier unused links of the same person stop working. The caller commits."""
    revoke_links(db, user.id)
    raw = secrets.token_urlsafe(32)
    link = AccountLink(user_id=user.id, token_hash=hash_token(raw), purpose=purpose, created_by=created_by,
                       expires_at=utcnow() + timedelta(hours=settings.ACCOUNT_LINK_HOURS))
    db.add(link)
    db.flush()
    return raw, link


def find_link(db: Session, raw: str) -> tuple[AccountLink, User]:
    link = db.query(AccountLink).filter(AccountLink.token_hash == hash_token(raw)).first()
    if link is None or link.used_at is not None or link.expires_at < utcnow():
        raise LinkError()
    user = db.get(User, link.user_id)
    if user is None or not user.is_active:
        raise LinkError()
    return link, user


def consume_link(db: Session, link: AccountLink) -> None:
    """Marks the link used in one UPDATE, so of two simultaneous requests only one gets through. The caller commits."""
    changed = (db.query(AccountLink).filter(AccountLink.id == link.id, AccountLink.used_at.is_(None))
               .update({AccountLink.used_at: utcnow()}, synchronize_session=False))
    if changed != 1:
        db.rollback()
        raise LinkError()
