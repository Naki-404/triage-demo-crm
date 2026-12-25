"""Audit trail: who did what, joined to the access log by request id."""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..logging_ecs import request_id_var
from ..models import AuditLog, User


def record(db: Session, user: User | int | None, action: str, detail: str | None = None, *, commit: bool = True) -> AuditLog:
    user_id = user.id if isinstance(user, User) else user
    row = AuditLog(user_id=user_id, action=action, detail=detail, request_id=request_id_var.get())
    db.add(row)
    if commit:
        db.commit()
    return row
