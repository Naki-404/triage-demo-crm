from datetime import date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints, create_model

from . import faults
from .models import ContractStatus, InstallmentStatus, PaymentStatus, UserRole
from .vulns import all_keys as vuln_keys


class LoginIn(BaseModel):
    # the user name or the e-mail address
    username: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False


class UserOut(BaseModel):
    id: int
    username: str
    email: EmailStr
    role: UserRole
    is_active: bool
    max_discount_pct: int = 10
    webhook_url: str | None = None
    full_name: str | None = None
    phone: str | None = None
    last_login_at: datetime | None = None
    must_change_password: bool = False

    model_config = {"from_attributes": True}


class UserPatch(BaseModel):
    """Profile patch."""

    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    full_name: str | None = Field(default=None, max_length=128)
    role: UserRole | None = None
    webhook_url: str | None = Field(default=None, max_length=512)


class PasswordChangeIn(BaseModel):
    # not asked while a temporary password is in force: the person has just signed in with it
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


class LinkCheckIn(BaseModel):
    token: str = Field(min_length=1, max_length=128)


class LinkCheckOut(BaseModel):
    username: str
    full_name: str | None
    purpose: Literal["invite", "reset"]
    expires_at: datetime


class LinkUseIn(LinkCheckIn):
    new_password: str = Field(min_length=1, max_length=128)


class SessionOut(BaseModel):
    id: int
    ip: str | None
    user_agent: str | None
    created_at: datetime
    last_seen_at: datetime | None
    expires_at: datetime
    current: bool


class WebhookTestOut(BaseModel):
    status_code: int
    preview: str | None = None


class AuthOut(BaseModel):
    user: UserOut


class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    iin: str = Field(min_length=12, max_length=12)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    birth_date: date | None = None


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    birth_date: date | None = None


class ClientOut(BaseModel):
    id: int
    name: str
    iin: str
    phone: str | None
    email: str | None
    birth_date: date | None = None
    owner_id: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ClientListOut(BaseModel):
    items: list[ClientOut]
    total: int
    page: int
    page_size: int


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class NoteOut(BaseModel):
    id: int
    client_id: int
    author_id: int
    body: str
    created_at: datetime

    model_config = {"from_attributes": True}


class CourseOut(BaseModel):
    id: int
    code: str
    title: str
    description: str | None
    price_kzt: Decimal
    is_active: bool

    model_config = {"from_attributes": True}


class PackageOut(BaseModel):
    id: int
    code: str
    title: str
    price_kzt: Decimal
    is_active: bool
    course_ids: list[int] = []

    model_config = {"from_attributes": True}


PriceKzt = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
CatalogueCode = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9-]{1,31}$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


class CourseCreate(BaseModel):
    code: CatalogueCode
    title: Title
    description: str | None = Field(default=None, max_length=2000)
    price_kzt: PriceKzt


class CoursePatch(BaseModel):
    """The code is not editable: contracts, 1C and reports refer to it."""

    title: Title | None = None
    description: str | None = Field(default=None, max_length=2000)
    price_kzt: PriceKzt | None = None
    is_active: bool | None = None


class PackageCreate(BaseModel):
    code: CatalogueCode
    title: Title
    price_kzt: PriceKzt
    course_ids: list[int] = Field(min_length=2, max_length=20)


class PackagePatch(BaseModel):
    title: Title | None = None
    price_kzt: PriceKzt | None = None
    course_ids: list[int] | None = Field(default=None, min_length=2, max_length=20)
    is_active: bool | None = None


class GroupCreate(BaseModel):
    course_id: int
    name: ShortName
    teacher: Title
    room: str | None = Field(default=None, max_length=64)
    capacity: int = Field(default=12, ge=1, le=500)


class GroupPatch(BaseModel):
    name: ShortName | None = None
    teacher: Title | None = None
    room: str | None = Field(default=None, max_length=64)
    capacity: int | None = Field(default=None, ge=1, le=500)
    is_active: bool | None = None


class LessonSeriesIn(BaseModel):
    """`count` lessons from `first_date` on the given weekdays (0 = Monday); no weekdays means one lesson on that date."""

    first_date: date
    start: time
    duration_min: int = Field(ge=15, le=600)
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(default_factory=list, max_length=7)
    count: int = Field(default=1, ge=1, le=100)
    topic: str | None = Field(default=None, max_length=255)


class LessonPatch(BaseModel):
    date_: date | None = Field(default=None, alias="date")
    start: time | None = None
    duration_min: int | None = Field(default=None, ge=15, le=600)
    topic: str | None = Field(default=None, max_length=255)
    cancelled: bool | None = None


class GroupOut(BaseModel):
    id: int
    name: str
    course_id: int
    course_code: str
    course_title: str
    teacher: str
    room: str | None
    capacity: int
    is_active: bool
    members_count: int
    lessons_total: int
    lessons_left: int
    next_lesson_at: datetime | None


class LessonOut(BaseModel):
    """`date`, `start` and `end` are Almaty time, ready to show; `starts_at` is UTC like every other timestamp."""

    id: int
    group_id: int
    group_name: str
    course_id: int
    course_title: str
    teacher: str
    room: str | None
    date: str
    start: str
    end: str
    starts_at: datetime
    duration_min: int
    topic: str | None
    cancelled: bool


class GroupMemberOut(BaseModel):
    enrollment_id: int
    client_id: int
    client_name: str
    contract_id: int | None
    contract_number: str | None
    contract_status: ContractStatus | None


class GroupDetailOut(GroupOut):
    lessons: list[LessonOut]
    members: list[GroupMemberOut]
    # seats taken by clients of other managers: counted, never named
    hidden_members: int


class EnrollmentGroupIn(BaseModel):
    group_id: int | None


class EnrollIn(BaseModel):
    client_id: int
    course_id: int | None = None
    package_id: int | None = None
    discount_pct: int = Field(default=0, ge=0, le=100)
    price_kzt: Decimal | None = None


class EnrollmentOut(BaseModel):
    id: int
    client_id: int
    course_id: int
    contract_id: int | None
    package_id: int | None
    price_kzt: Decimal
    discount_pct: int
    created_at: datetime
    group_id: int | None = None
    group_name: str | None = None

    model_config = {"from_attributes": True}


class ContractCreate(BaseModel):
    client_id: int
    number: str = Field(min_length=3, max_length=64)
    enrollment_ids: list[int]
    discount_pct: int = Field(default=0, ge=0, le=100)


class ContractOut(BaseModel):
    id: int
    number: str
    client_id: int
    status: ContractStatus
    total_kzt: Decimal
    discount_pct: int
    created_at: datetime
    signed_at: datetime | None

    model_config = {"from_attributes": True}


class InstallmentPlanIn(BaseModel):
    months: Literal[3, 6, 12]
    first_due: date | None = None


class InstallmentOut(BaseModel):
    id: int
    contract_id: int
    seq: int
    due_date: date
    amount_kzt: Decimal
    status: InstallmentStatus

    model_config = {"from_attributes": True}


class PaymentOut(BaseModel):
    id: int
    contract_id: int
    amount_kzt: Decimal
    status: PaymentStatus
    card_last4: str | None
    external_id: str | None
    paid_at: datetime | None

    model_config = {"from_attributes": True}


class PaymentWebhookIn(BaseModel):
    contract_id: int
    amount_kzt: Decimal
    external_id: str
    card_token: str | None = None
    card_last4: str | None = Field(default=None, max_length=4)


_stand_fields: dict = {"crm_mode": (Literal["clean", "experiment", "vuln"] | None, None)}
for _key in faults.FAULT_KEYS:
    _stand_fields[_key] = (bool | None, None)
for _key in vuln_keys():
    _stand_fields[_key] = (bool | None, None)

StandPatch = create_model("StandPatch", **_stand_fields)


class HealthOut(BaseModel):
    status: str
    version: str
    crm_mode: str
    company: str = "Bilim Academy"


class SimulateIn(BaseModel):
    scenario: str = Field(min_length=1, max_length=64)
    count: int | None = Field(default=None, ge=1, le=20)


class CustomLogIn(BaseModel):
    """Free-form log line for the stand UI (not a preset attack scenario)."""

    message: str = Field(min_length=1, max_length=2000)
    level: Literal["info", "warning", "error"] = "warning"
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] = "POST"
    path: str = "/api/custom"
    status_code: int = Field(default=500, ge=100, le=599)
    action: str = "stand.custom_log"
    attack: str | None = None
    client_ip: str | None = None
    user_id: str | None = None
    query: str | None = None
    body: str | None = None
    user_agent: str | None = None
    count: int = Field(default=1, ge=1, le=20)
    extra: dict[str, str | int | float | bool | None] | None = None



# ------------------------------------------------------------------------------------------ user administration
class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    email: EmailStr
    role: UserRole = UserRole.manager
    full_name: str | None = Field(default=None, max_length=128)
    phone: str | None = Field(default=None, max_length=32)
    max_discount_pct: int = Field(default=10, ge=0, le=100)


class UserAdminPatch(BaseModel):
    email: EmailStr | None = None
    role: UserRole | None = None
    is_active: bool | None = None
    full_name: str | None = Field(default=None, max_length=128)
    phone: str | None = Field(default=None, max_length=32)
    max_discount_pct: int | None = Field(default=None, ge=0, le=100)


class UserAdminOut(UserOut):
    clients_count: int = 0
    open_tasks: int = 0
    open_sessions: int = 0
    locked_until: datetime | None = None
    created_at: datetime | None = None


class UserCreatedOut(BaseModel):
    user: UserAdminOut
    temporary_password: str
    # path and fragment of the one-time link; the SPA adds its own origin
    link_path: str
    link_expires_at: datetime


class ColleagueOut(BaseModel):
    """What everyone signed in sees about a colleague."""

    id: int
    username: str
    full_name: str | None
    role: UserRole
    is_active: bool

    model_config = {"from_attributes": True}


# ------------------------------------------------------------------------------------------------- leads
LeadStageLit = Literal["new", "contacted", "trial", "offer", "won", "lost"]


class LeadCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    source: str = Field(default="site", max_length=64)
    comment: str | None = Field(default=None, max_length=2000)
    course_id: int | None = None


class LeadPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    source: str | None = Field(default=None, max_length=64)
    comment: str | None = Field(default=None, max_length=2000)
    course_id: int | None = None
    stage: LeadStageLit | None = None


class LeadConvertIn(BaseModel):
    iin: str = Field(min_length=12, max_length=12)
    birth_date: date | None = None


class LeadOut(BaseModel):
    id: int
    name: str
    phone: str | None
    email: str | None
    source: str
    stage: str
    comment: str | None
    course_id: int | None
    owner_id: int
    client_id: int | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class LeadPage(BaseModel):
    items: list[LeadOut]
    total: int
    page: int
    page_size: int


# ------------------------------------------------------------------------------------------------- tasks
class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    due_date: date | None = None
    priority: Literal["low", "normal", "high"] = "normal"
    client_id: int | None = None
    assignee_id: int | None = None


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    due_date: date | None = None
    priority: Literal["low", "normal", "high"] | None = None
    status: Literal["open", "done"] | None = None
    assignee_id: int | None = None


class TaskOut(BaseModel):
    id: int
    title: str
    description: str | None
    due_date: date | None
    priority: str
    status: str
    client_id: int | None
    client_name: str | None = None
    assignee_id: int
    assignee_name: str | None = None
    created_by: int
    created_at: datetime
    completed_at: datetime | None
    overdue: bool = False
    comments_count: int = 0


class TaskCommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class TaskCommentOut(BaseModel):
    id: int
    task_id: int
    author_id: int
    author_name: str | None = None
    body: str
    created_at: datetime


# --------------------------------------------------------------------------------------------- documents, audit
class DocumentOut(BaseModel):
    id: int
    client_id: int
    filename: str
    content_type: str
    size: int
    kind: str
    uploaded_by: int
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditOut(BaseModel):
    id: int
    user_id: int | None
    username: str | None = None
    action: str
    detail: str | None
    request_id: str | None
    created_at: datetime


class AuditPage(BaseModel):
    items: list[AuditOut]
    total: int
    page: int
    page_size: int
    actions: list[str]


class RefundIn(BaseModel):
    amount_kzt: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    reason: str | None = Field(default=None, max_length=255)


class RefundOut(BaseModel):
    id: int
    payment_id: int
    amount_kzt: Decimal
    reason: str | None
    created_by: int
    created_at: datetime

    model_config = {"from_attributes": True}
