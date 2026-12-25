from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..db import get_db
from ..models import Package, User, UserRole, utcnow
from ..schemas import (
    ContractCreate,
    ContractOut,
    CourseCreate,
    CourseOut,
    CoursePatch,
    EnrollIn,
    EnrollmentOut,
    InstallmentOut,
    InstallmentPlanIn,
    PackageCreate,
    PackageOut,
    PackagePatch,
    PaymentOut,
    PaymentWebhookIn,
)
from ..services import audit, catalog, contracts, enrollments, installments, payments, schedule
from ..services.commerce_pricing import CommerceError

router = APIRouter(tags=["commerce"])


def _http(exc: CommerceError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=str(exc))


def _contract_for_user(db: Session, contract_id: int, user: User):
    """The contract, or 404 when it does not exist or belongs to a client the user may not see."""
    from ..models import Client, Contract
    from ..services.access import can_access

    contract = db.get(Contract, contract_id)
    if contract is None:
        raise HTTPException(status_code=404, detail="Not found")
    client = db.get(Client, contract.client_id)
    if client is None or not can_access(user, client):
        raise HTTPException(status_code=404, detail="Not found")
    return contract


@router.get("/api/courses", response_model=list[CourseOut])
def courses(
    include_withdrawn: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    return [CourseOut.model_validate(c) for c in catalog.list_courses(db, active_only=not include_withdrawn)]


@router.post("/api/courses", response_model=CourseOut, status_code=status.HTTP_201_CREATED)
def create_course_route(payload: CourseCreate, db: Session = Depends(get_db), user: User = Depends(require_roles(UserRole.admin))):
    return CourseOut.model_validate(catalog.create_course(db, user, payload))


@router.patch("/api/courses/{course_id}", response_model=CourseOut)
def patch_course_route(course_id: int, payload: CoursePatch, db: Session = Depends(get_db), user: User = Depends(require_roles(UserRole.admin))):
    return CourseOut.model_validate(catalog.update_course(db, user, course_id, payload))


def _package_out(package: Package) -> PackageOut:
    item = PackageOut.model_validate(package)
    item.course_ids = [i.course_id for i in package.items]
    return item


@router.get("/api/packages", response_model=list[PackageOut])
def packages(
    include_withdrawn: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    return [_package_out(p) for p in catalog.list_packages(db, active_only=not include_withdrawn)]


@router.post("/api/packages", response_model=PackageOut, status_code=status.HTTP_201_CREATED)
def create_package_route(payload: PackageCreate, db: Session = Depends(get_db), user: User = Depends(require_roles(UserRole.admin))):
    return _package_out(catalog.create_package(db, user, payload))


@router.patch("/api/packages/{package_id}", response_model=PackageOut)
def patch_package_route(package_id: int, payload: PackagePatch, db: Session = Depends(get_db), user: User = Depends(require_roles(UserRole.admin))):
    return _package_out(catalog.update_package(db, user, package_id, payload))


@router.post("/api/enrollments", response_model=list[EnrollmentOut], status_code=status.HTTP_201_CREATED)
def enroll_route(
    payload: EnrollIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager)),
):
    try:
        rows = enrollments.enroll(
            db,
            user,
            client_id=payload.client_id,
            course_id=payload.course_id,
            package_id=payload.package_id,
            discount_pct=payload.discount_pct,
            price_override=payload.price_kzt,
        )
    except CommerceError as exc:
        raise _http(exc) from exc
    return [EnrollmentOut.model_validate(r) for r in rows]


@router.get("/api/clients/{client_id}/enrollments", response_model=list[EnrollmentOut])
def client_enrollments(
    client_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    from ..services import customers

    if customers.client_for_user(db, client_id, user) is None:
        raise HTTPException(status_code=404, detail="Not found")
    rows = enrollments.list_for_client(db, client_id)
    seats = schedule.groups_of_enrollments(db, [r.id for r in rows])
    out = [EnrollmentOut.model_validate(r) for r in rows]
    for item in out:
        item.group_id, item.group_name = seats.get(item.id, (None, None))
    return out


@router.post("/api/contracts", response_model=ContractOut, status_code=status.HTTP_201_CREATED)
def create_contract_route(
    payload: ContractCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager)),
):
    try:
        contract = contracts.create_contract(
            db,
            client_id=payload.client_id,
            number=payload.number,
            enrollment_ids=payload.enrollment_ids,
            discount_pct=payload.discount_pct,
            user=user,
        )
    except CommerceError as exc:
        raise _http(exc) from exc
    return ContractOut.model_validate(contract)


@router.get("/api/clients/{client_id}/contracts", response_model=list[ContractOut])
def client_contracts(
    client_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    from ..services import customers

    if customers.client_for_user(db, client_id, user) is None:
        raise HTTPException(status_code=404, detail="Not found")
    rows = contracts.list_for_client(db, client_id)
    return [ContractOut.model_validate(r) for r in rows]


@router.post("/api/contracts/{contract_id}/installments", response_model=list[InstallmentOut])
def plan_installments(
    contract_id: int,
    payload: InstallmentPlanIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager)),
):
    contract = _contract_for_user(db, contract_id, user)
    if installments.list_for_contract(db, contract_id):
        raise HTTPException(status_code=409, detail="Installment schedule already exists")
    try:
        rows = installments.build_installment_schedule(db, contract, months=payload.months, first_due=payload.first_due)
    except CommerceError as exc:
        raise _http(exc) from exc
    return [InstallmentOut.model_validate(r) for r in rows]


@router.get("/api/contracts/{contract_id}/installments", response_model=list[InstallmentOut])
def list_installments_route(
    contract_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    _contract_for_user(db, contract_id, user)
    rows = installments.list_for_contract(db, contract_id)
    return [InstallmentOut.model_validate(r) for r in rows]


@router.get("/api/contracts/{contract_id}/payments", response_model=list[PaymentOut])
def list_payments_route(
    contract_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)),
):
    _contract_for_user(db, contract_id, user)
    rows = payments.list_for_contract(db, contract_id)
    return [PaymentOut.model_validate(r) for r in rows]


@router.post("/api/payments/webhook", response_model=PaymentOut)
async def payment_webhook(
    request: Request,
    db: Session = Depends(get_db),
    x_signature: str = Header(default="", alias="X-Signature"),
    x_timestamp: str = Header(default="", alias="X-Timestamp"),
):
    body = await request.body()
    try:
        payments.verify_payment_hmac(body, x_signature, x_timestamp)
        payload = PaymentWebhookIn.model_validate_json(body)
        payment = payments.record_payment(
            db,
            contract_id=payload.contract_id,
            amount_kzt=payload.amount_kzt,
            external_id=payload.external_id,
            card_token=payload.card_token,
            card_last4=payload.card_last4,
            settle=True,
        )
    except CommerceError as exc:
        raise _http(exc) from exc
    except ValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="invalid payment payload") from exc
    return PaymentOut.model_validate(payment)


@router.get("/api/contracts/{contract_id}/export/1c")
def export_1c(
    contract_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(UserRole.admin, UserRole.manager)),
):
    contract = _contract_for_user(db, contract_id, user)
    try:
        data = contracts.export_1c_xml(db, contract_id)
    except CommerceError as exc:
        raise _http(exc) from exc
    contract.exported_1c_at = utcnow()
    db.commit()
    audit.record(db, user, "contract.exported_1c", f"contract={contract.number}")
    return Response(content=data, media_type="application/xml", headers={"Content-Disposition": f'attachment; filename="contract-{contract_id}.xml"'})


@router.post("/api/integrations/1c/import")
async def import_1c(
    request: Request,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.admin)),
):
    raw = await request.body()
    try:
        return contracts.import_1c_xml(db, raw)
    except CommerceError as exc:
        raise _http(exc) from exc
