"""Audit trail viewer (administrator)."""
from __future__ import annotations

import csv
import io

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..config import settings
from ..db import get_db
from ..models import AuditLog, User, UserRole
from ..schemas import AuditOut, AuditPage
from ..services.customers import csv_safe

router = APIRouter(prefix="/api/audit", tags=["audit"])
ADMIN = require_roles(UserRole.admin)


def _query(db: Session, action: str | None, user_id: int | None, q: str | None):
    query = db.query(AuditLog, User.username).outerjoin(User, AuditLog.user_id == User.id)
    if action:
        query = query.filter(AuditLog.action == action)
    if user_id is not None:
        query = query.filter(AuditLog.user_id == user_id)
    if q:
        query = query.filter(AuditLog.detail.ilike(f"%{q}%") | AuditLog.action.ilike(f"%{q}%"))
    return query


@router.get("", response_model=AuditPage)
def list_audit(
    action: str | None = Query(default=None, max_length=64),
    user_id: int | None = None,
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(ADMIN),
):
    query = _query(db, action, user_id, q)
    total = query.count()
    rows = query.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    actions = [a for (a,) in db.query(AuditLog.action).distinct().order_by(AuditLog.action).all()]
    items = [AuditOut(id=a.id, user_id=a.user_id, username=name, action=a.action, detail=a.detail, request_id=a.request_id,
                      created_at=a.created_at) for a, name in rows]
    return AuditPage(items=items, total=total, page=page, page_size=page_size, actions=actions)


@router.get("/export")
def export_audit(
    action: str | None = Query(default=None, max_length=64),
    user_id: int | None = None,
    q: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    _: User = Depends(ADMIN),
):
    rows = _query(db, action, user_id, q).order_by(AuditLog.id.desc()).limit(10_000).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "time", "user", "action", "detail", "request_id"])
    for a, name in rows:
        writer.writerow([a.id, a.created_at.isoformat(timespec="seconds"), csv_safe(name or ""), csv_safe(a.action), csv_safe(a.detail or "") if settings.strict_rules else a.detail or "",
                         a.request_id or ""])
    return Response(content=buf.getvalue().encode("utf-8"), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="audit.csv"'})
