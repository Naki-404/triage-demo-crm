"""Refunds and shareable contract links."""
from __future__ import annotations

import hashlib
import hmac
import time
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..config import settings
from ..db import get_db
from ..models import Client, Contract, Course, Enrollment, Installment, Payment, PaymentStatus, Refund, User, UserRole
from ..observe import emit
from ..schemas import RefundIn, RefundOut
from ..services import audit, payments as payment_service
from ..services.access import can_access

router = APIRouter(tags=["billing"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
WRITE_ROLE = require_roles(UserRole.admin, UserRole.manager)

# A manager may return up to this amount in one operation; larger refunds need an administrator.
MANAGER_REFUND_LIMIT = Decimal("100000")

# Public link throttling: failed signature checks per client address
PUBLIC_WINDOW_S = 600
PUBLIC_MAX_FAILURES = 20
_public_failures: dict[str, list[float]] = defaultdict(list)


def _visible_payment(db: Session, payment_id: int, user: User) -> Payment:
    payment = db.get(Payment, payment_id)
    contract = db.get(Contract, payment.contract_id) if payment else None
    client = db.get(Client, contract.client_id) if contract else None
    if payment is None or client is None or not can_access(user, client):
        raise HTTPException(status_code=404, detail="Not found")
    return payment


@router.get("/api/payments/{payment_id}/refunds", response_model=list[RefundOut])
def list_refunds(payment_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    _visible_payment(db, payment_id, user)
    rows = db.query(Refund).filter(Refund.payment_id == payment_id).order_by(Refund.id).all()
    return [RefundOut.model_validate(r) for r in rows]


@router.post("/api/payments/{payment_id}/refunds", response_model=RefundOut, status_code=status.HTTP_201_CREATED)
def refund_payment(payment_id: int, payload: RefundIn, request: Request, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    payment = _visible_payment(db, payment_id, user)
    already = Decimal("0")
    if settings.strict_rules:
        db.refresh(payment, with_for_update=True)  # two refunds at once must see each other
        already = Decimal(db.query(func.coalesce(func.sum(Refund.amount_kzt), 0)).filter(Refund.payment_id == payment_id).scalar())
    total = already + payload.amount_kzt
    if payment.status not in (PaymentStatus.paid,):
        raise HTTPException(status_code=409, detail="Only a paid payment can be refunded")
    if total > payment.amount_kzt:
        raise HTTPException(status_code=400, detail="The refund is larger than the payment")
    if user.role == UserRole.manager and total > MANAGER_REFUND_LIMIT:
        emit("payments.refund_over_limit", "warning", f"refund {total} above the manager limit", request, payment_id=payment_id)
        raise HTTPException(status_code=403, detail=f"Refunds above {MANAGER_REFUND_LIMIT} KZT need an administrator")
    refund = Refund(payment_id=payment.id, amount_kzt=payload.amount_kzt, reason=payload.reason, created_by=user.id)
    db.add(refund)
    if total == payment.amount_kzt:
        payment.status = PaymentStatus.refunded
    db.commit()
    db.refresh(refund)
    audit.record(db, user, "payment.refunded", f"payment={payment.id} amount={payload.amount_kzt}")
    return RefundOut.model_validate(refund)


# ------------------------------------------------------------------------------------------- shareable contract
def share_signature(contract: Contract) -> str:
    """Signature of the link the manager sends to the client."""
    return hashlib.sha1(f"{contract.number}:{contract.id}".encode()).hexdigest()[:20]


def strict_share_signature(contract: Contract, expires: int) -> str:
    message = f"contract-share:{contract.id}:{contract.number}:{expires}"
    return hmac.new(settings.SECRET_KEY.encode(), message.encode(), hashlib.sha256).hexdigest()


def _share_link_valid(contract: Contract, sig: str, expires: int | None) -> bool:
    if not settings.strict_rules:
        return hmac.compare_digest(share_signature(contract).encode(), sig.encode())
    if expires is None or expires < time.time():
        return False
    return hmac.compare_digest(strict_share_signature(contract, expires).encode(), sig.encode())


def _client_ip(request: Request) -> str:
    if settings.strict_rules:
        # uvicorn has already taken the address from the trusted proxy (--proxy-headers)
        return request.client.host if request.client else "-"
    # the service runs behind a reverse proxy that appends the real address
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "-"


@router.post("/api/contracts/{contract_id}/share")
def create_share_link(contract_id: int, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    contract = db.get(Contract, contract_id)
    client = db.get(Client, contract.client_id) if contract else None
    if contract is None or client is None or not can_access(user, client):
        raise HTTPException(status_code=404, detail="Not found")
    query = f"sig={share_signature(contract)}"
    if settings.strict_rules:
        expires = int(time.time()) + settings.SHARE_LINK_DAYS * 86400
        query = f"exp={expires}&sig={strict_share_signature(contract, expires)}"
    # the page reads the signature from the fragment, so it stays out of access logs of the page and of Referer
    url = f"{settings.BASE_URL.rstrip('/')}/share/{contract.id}#{query}"
    audit.record(db, user, "contract.shared", f"contract={contract.number}")
    return {"url": url}


@router.get("/api/public/contracts/{contract_id}")
def public_contract(
    contract_id: int,
    request: Request,
    sig: str = Query(..., min_length=1, max_length=64),
    exp: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    """Data of the client's page (/share/{id}): the contract and its payment schedule."""
    ip = _client_ip(request)
    now = time.monotonic()
    recent = [t for t in _public_failures[ip] if now - t < PUBLIC_WINDOW_S]
    _public_failures[ip] = recent
    if len(recent) >= PUBLIC_MAX_FAILURES:
        emit("public.contract_throttled", "warning", "too many invalid contract links", request, contract_id=contract_id)
        raise HTTPException(status_code=429, detail="Too many attempts, try again later")
    contract = db.get(Contract, contract_id)
    if contract is None or not _share_link_valid(contract, sig, exp):
        _public_failures[ip].append(now)
        emit("public.contract_bad_link", "warning", "invalid contract link", request, contract_id=contract_id)
        raise HTTPException(status_code=404, detail="The link is invalid or expired")
    client = db.get(Client, contract.client_id)
    courses = (db.query(Course.title, Enrollment.price_kzt).join(Enrollment, Enrollment.course_id == Course.id)
               .filter(Enrollment.contract_id == contract.id).all())
    schedule = db.query(Installment).filter(Installment.contract_id == contract.id).order_by(Installment.seq).all()
    contact = {} if settings.strict_rules or client is None else {"phone": client.phone, "email": client.email}
    return {
        "number": contract.number,
        "status": contract.status.value,
        "signed_at": contract.signed_at.isoformat() if contract.signed_at else None,
        "expires_at": datetime.fromtimestamp(exp, timezone.utc).isoformat() if settings.strict_rules and exp else None,
        "total_kzt": str(contract.total_kzt),
        "discount_pct": contract.discount_pct,
        "paid_kzt": str(payment_service.net_paid(db, contract.id)),
        "client": {"name": client.name, **contact} if client else None,
        "courses": [{"title": t, "price_kzt": str(p)} for t, p in courses],
        "schedule": [{"seq": i.seq, "due_date": i.due_date.isoformat(), "amount_kzt": str(i.amount_kzt), "status": i.status.value}
                     for i in schedule],
        "school": settings.COMPANY_NAME,
    }
