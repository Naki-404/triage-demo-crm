"""Course and package catalogue: reads, and the changes an administrator makes to it."""
from __future__ import annotations

from sqlalchemy.orm import Session

from ..models import Course, Package, PackageItem, User
from ..schemas import CourseCreate, CoursePatch, PackageCreate, PackagePatch
from . import audit
from .commerce_pricing import CommerceError
from .infra_faults import check_cache


def list_courses(db: Session, *, active_only: bool = True) -> list[Course]:
    check_cache()
    q = db.query(Course)
    if active_only:
        q = q.filter(Course.is_active.is_(True))
    return q.order_by(Course.code).all()


def list_packages(db: Session, *, active_only: bool = True) -> list[Package]:
    q = db.query(Package)
    if active_only:
        q = q.filter(Package.is_active.is_(True))
    return q.order_by(Package.code).all()


def create_course(db: Session, user: User, data: CourseCreate) -> Course:
    _code_is_free(db, Course, data.code)
    course = Course(code=data.code, title=data.title, description=_blank_to_none(data.description), price_kzt=data.price_kzt)
    db.add(course)
    db.flush()
    audit.record(db, user, "course.created", f"course={course.code} price={course.price_kzt}", commit=False)
    db.commit()
    return course


def update_course(db: Session, user: User, course_id: int, data: CoursePatch) -> Course:
    """A new price applies to new enrollments only: each enrollment keeps the price it was sold at."""
    course = db.get(Course, course_id)
    if course is None:
        raise CommerceError("Course not found", 404)
    changes = data.model_dump(exclude_unset=True)
    if "description" in changes:
        changes["description"] = _blank_to_none(changes["description"])
    _no_nulls(changes, allowed={"description"})
    if changes.get("is_active") is False and course.is_active:
        packages = [i.package.code for i in course.package_items if i.package.is_active]
        if packages:
            raise CommerceError(f"The course is part of packages on sale: {', '.join(sorted(packages))}", 409)
    _apply(db, user, "course.updated", f"course={course.code}", course, changes)
    return course


def create_package(db: Session, user: User, data: PackageCreate) -> Package:
    _code_is_free(db, Package, data.code)
    courses = _courses_on_sale(db, data.course_ids)
    package = Package(code=data.code, title=data.title, price_kzt=data.price_kzt, items=[PackageItem(course_id=c.id) for c in courses])
    db.add(package)
    db.flush()
    audit.record(db, user, "package.created", f"package={package.code} price={package.price_kzt}", commit=False)
    db.commit()
    return package


def update_package(db: Session, user: User, package_id: int, data: PackagePatch) -> Package:
    package = db.get(Package, package_id)
    if package is None:
        raise CommerceError("Package not found", 404)
    changes = data.model_dump(exclude_unset=True)
    _no_nulls(changes)
    course_ids = changes.pop("course_ids", None)
    on_sale = changes.get("is_active", package.is_active)
    current = {i.course_id for i in package.items}
    if course_ids is not None and set(course_ids) != current:
        wanted = {c.id for c in _courses_on_sale(db, course_ids)}
        for item in [i for i in package.items if i.course_id not in wanted]:
            package.items.remove(item)
        package.items.extend(PackageItem(course_id=cid) for cid in sorted(wanted - current))
        extra = " courses=" + ",".join(str(c) for c in sorted(wanted))
    else:
        extra = ""
        if on_sale and not package.is_active:
            _courses_on_sale(db, sorted(current))
    _apply(db, user, "package.updated", f"package={package.code}{extra}", package, changes, force=bool(extra))
    return package


def _apply(db: Session, user: User, action: str, detail: str, row: Course | Package, changes: dict, *, force: bool = False) -> None:
    changed = {k: v for k, v in changes.items() if getattr(row, k) != v}
    if not changed and not force:
        return
    if "price_kzt" in changed:
        detail += f" price={row.price_kzt}->{changed['price_kzt']}"
    if "is_active" in changed:
        detail += f" on_sale={changed['is_active']}"
    for key, value in changed.items():
        setattr(row, key, value)
    audit.record(db, user, action, detail, commit=False)
    db.commit()


def _courses_on_sale(db: Session, course_ids: list[int]) -> list[Course]:
    if len(set(course_ids)) != len(course_ids):
        raise CommerceError("A package lists each course once", 400)
    found = db.query(Course).filter(Course.id.in_(course_ids), Course.is_active.is_(True)).order_by(Course.id).all()
    if len(found) != len(course_ids):
        raise CommerceError("A package can only contain courses that are on sale", 409)
    return found


def _code_is_free(db: Session, model: type[Course] | type[Package], code: str) -> None:
    if db.query(model.id).filter(model.code == code).first():
        raise CommerceError(f"The code {code} is already taken", 409)


def _blank_to_none(text: str | None) -> str | None:
    return (text or "").strip() or None


def _no_nulls(changes: dict, allowed: frozenset[str] | set[str] = frozenset()) -> None:
    empty = sorted(k for k, v in changes.items() if v is None and k not in allowed)
    if empty:
        raise CommerceError(f"Cannot be empty: {', '.join(empty)}", 400)
