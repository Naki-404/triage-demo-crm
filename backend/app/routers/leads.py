"""Sales funnel: leads from the site, phone and referrals, moved through stages until they become clients."""
from __future__ import annotations

import csv
import io
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..config import settings
from ..db import get_db
from ..iin import InvalidIINError
from ..models import Client, Course, Lead, LeadStage, User, UserRole, utcnow
from ..observe import emit
from ..schemas import LeadConvertIn, LeadCreate, LeadOut, LeadPage, LeadPatch
from ..services import audit, customers
from ..services.customers import csv_safe

router = APIRouter(prefix="/api/leads", tags=["leads"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
WRITE_ROLE = require_roles(UserRole.admin, UserRole.manager)

SORT_FIELD_RE = re.compile(r"[a-z_]+")
SORT_COLUMNS = {c: getattr(Lead, c) for c in ("name", "phone", "email", "source", "stage", "created_at", "updated_at")}


def _scope(query, user: User):
    if user.role == UserRole.manager:
        return query.filter(Lead.owner_id == user.id)
    return query


def _lead_for_user(db: Session, lead_id: int, user: User) -> Lead:
    lead = _scope(db.query(Lead), user).filter(Lead.id == lead_id).first()
    if lead is None:
        raise HTTPException(status_code=404, detail="Not found")
    return lead


def _order(query, sort: str | None):
    """`sort=<column>[:asc|:desc]`; the column has to look like a column name."""
    if not sort:
        return query.order_by(Lead.created_at.desc(), Lead.id.desc())
    field, _, direction = sort.partition(":")
    if settings.strict_rules:
        column = SORT_COLUMNS.get(field)
        if column is None:
            raise HTTPException(status_code=422, detail="Unknown sort column")
        return query.order_by(column.desc() if direction.lower() == "desc" else column.asc(), Lead.id.desc())
    if not SORT_FIELD_RE.match(field):
        raise HTTPException(status_code=422, detail="Unknown sort column")
    return query.order_by(text(f"leads.{field} {'DESC' if direction.lower() == 'desc' else 'ASC'}"))


@router.get("", response_model=LeadPage)
def list_leads(
    stage: LeadStage | None = None,
    q: str | None = Query(default=None, max_length=100),
    source: str | None = Query(default=None, max_length=64),
    sort: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(ANY_ROLE),
):
    query = _scope(db.query(Lead), user)
    if stage is not None:
        query = query.filter(Lead.stage == stage)
    if source:
        query = query.filter(Lead.source == source)
    if q:
        like = f"%{q}%"
        query = query.filter(Lead.name.ilike(like) | Lead.phone.ilike(like) | Lead.email.ilike(like))
    total = query.count()
    rows = _order(query, sort).offset((page - 1) * page_size).limit(page_size).all()
    return LeadPage(items=[LeadOut.model_validate(r) for r in rows], total=total, page=page, page_size=page_size)


@router.get("/funnel")
def funnel(db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    rows = _scope(db.query(Lead.stage, func.count(Lead.id)), user).group_by(Lead.stage).all()
    counts = {stage.value: 0 for stage in LeadStage}
    for stage, n in rows:
        counts[stage.value] = n
    since = utcnow() - timedelta(days=30)
    created_30d = _scope(db.query(func.count(Lead.id)), user).filter(Lead.created_at >= since).scalar() or 0
    won = counts["won"]
    closed = won + counts["lost"]
    return {"stages": counts, "created_30d": created_30d, "conversion_pct": round(100 * won / closed, 1) if closed else None}


@router.get("/sources")
def sources(db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    rows = _scope(db.query(Lead.source), user).distinct().order_by(Lead.source).all()
    return [r[0] for r in rows]


@router.get("/export")
def export_leads(db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    rows = _scope(db.query(Lead), user).order_by(Lead.id).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "name", "phone", "email", "source", "stage", "comment", "created_at"])
    for lead in rows:
        writer.writerow([lead.id, csv_safe(lead.name), csv_safe(lead.phone or ""), csv_safe(lead.email or ""), csv_safe(lead.source) if settings.strict_rules else lead.source,
                         lead.stage.value, csv_safe(lead.comment or "") if settings.strict_rules else lead.comment or "", lead.created_at.isoformat(timespec="seconds")])
    audit.record(db, user, "leads.exported", f"rows={len(rows)}")
    return Response(content=buf.getvalue().encode("utf-8"), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="leads.csv"'})


@router.post("", response_model=LeadOut, status_code=status.HTTP_201_CREATED)
def create_lead(payload: LeadCreate, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    if payload.course_id is not None and db.get(Course, payload.course_id) is None:
        raise HTTPException(status_code=404, detail="Course not found")
    lead = Lead(name=payload.name.strip(), phone=payload.phone, email=str(payload.email) if payload.email else None,
                source=payload.source.strip() or "site", comment=payload.comment, course_id=payload.course_id, owner_id=user.id)
    db.add(lead)
    db.commit()
    db.refresh(lead)
    audit.record(db, user, "lead.created", f"lead={lead.id} source={lead.source}")
    return LeadOut.model_validate(lead)


@router.get("/{lead_id}", response_model=LeadOut)
def get_lead(lead_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    return LeadOut.model_validate(_lead_for_user(db, lead_id, user))


@router.patch("/{lead_id}", response_model=LeadOut)
def patch_lead(lead_id: int, payload: LeadPatch, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    lead = _lead_for_user(db, lead_id, user)
    data = payload.model_dump(exclude_unset=True)
    if lead.client_id is not None and data.get("stage") in ("new", "contacted", "trial", "offer", "lost"):
        raise HTTPException(status_code=409, detail="A converted lead stays won")
    if data.get("course_id") is not None and db.get(Course, data["course_id"]) is None:
        raise HTTPException(status_code=404, detail="Course not found")
    for key, raw in data.items():
        value = str(raw) if key == "email" and raw is not None else LeadStage(raw) if key == "stage" else raw
        setattr(lead, key, value)
    db.commit()
    db.refresh(lead)
    if "stage" in data:
        audit.record(db, user, "lead.stage", f"lead={lead.id} stage={lead.stage.value}")
    return LeadOut.model_validate(lead)


@router.delete("/{lead_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lead(lead_id: int, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    lead = _lead_for_user(db, lead_id, user)
    if lead.client_id is not None:
        raise HTTPException(status_code=409, detail="A converted lead cannot be deleted")
    db.delete(lead)
    db.commit()
    audit.record(db, user, "lead.deleted", f"lead={lead_id}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{lead_id}/convert", response_model=LeadOut)
def convert_lead(lead_id: int, payload: LeadConvertIn, request: Request, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    lead = _lead_for_user(db, lead_id, user)
    if lead.client_id is not None:
        raise HTTPException(status_code=409, detail="The lead is already a client")
    try:
        client: Client = customers.create_client(db, user, name=lead.name, iin=payload.iin, phone=lead.phone, email=lead.email,
                                                 birth_date=payload.birth_date)
    except InvalidIINError as exc:
        emit("leads.convert_invalid_iin", "warning", str(exc), request)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    lead.client_id = client.id
    lead.stage = LeadStage.won
    db.commit()
    db.refresh(lead)
    audit.record(db, user, "lead.converted", f"lead={lead.id} client={client.id}")
    return LeadOut.model_validate(lead)
