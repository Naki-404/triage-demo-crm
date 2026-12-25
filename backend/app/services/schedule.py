"""Study groups and their timetable.

Administrators keep the timetable; managers seat their own clients. Lessons are entered and shown in Almaty time
and stored in UTC. A teacher and a named room can only be in one place at a time.
"""
from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime, time, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from ..errors import DomainError
from ..localtime import to_local, to_utc
from ..models import Client, Contract, ContractStatus, Course, Enrollment, GroupMember, Lesson, StudyGroup, User, utcnow
from ..schemas import (
    GroupCreate,
    GroupDetailOut,
    GroupMemberOut,
    GroupOut,
    GroupPatch,
    LessonOut,
    LessonPatch,
    LessonSeriesIn,
)
from . import audit
from .access import can_access

Interval = tuple[datetime, datetime]


class ScheduleError(DomainError):
    pass


# --- reads ---------------------------------------------------------------------------------------------------------


def list_groups(db: Session, *, course_id: int | None = None, active: bool | None = True) -> list[GroupOut]:
    query = db.query(StudyGroup).options(joinedload(StudyGroup.course))
    if course_id is not None:
        query = query.filter(StudyGroup.course_id == course_id)
    if active is not None:
        query = query.filter(StudyGroup.is_active.is_(active))
    return _groups_out(db, query.order_by(StudyGroup.name).all())


def group_detail(db: Session, user: User, group_id: int) -> GroupDetailOut:
    group = get_group(db, group_id)
    lessons = db.query(Lesson).filter(Lesson.group_id == group.id).order_by(Lesson.starts_at).all()
    members: list[GroupMemberOut] = []
    hidden = 0
    rows = (
        db.query(Enrollment, Client, Contract)
        .join(GroupMember, GroupMember.enrollment_id == Enrollment.id)
        .join(Client, Client.id == Enrollment.client_id)
        .outerjoin(Contract, Contract.id == Enrollment.contract_id)
        .filter(GroupMember.group_id == group.id)
        .order_by(Client.name)
        .all()
    )
    for enrollment, client, contract in rows:
        if can_access(user, client):
            members.append(_member_out(enrollment, client, contract))
        else:
            hidden += 1
    base = _groups_out(db, [group])[0]
    return GroupDetailOut(**base.model_dump(), lessons=[_lesson_out(x, group) for x in lessons], members=members, hidden_members=hidden)


def candidates(db: Session, user: User, group_id: int) -> list[GroupMemberOut]:
    """Enrollments on the group's course that have no group yet, limited to clients the user may see."""
    group = get_group(db, group_id)
    rows = (
        db.query(Enrollment, Client, Contract)
        .join(Client, Client.id == Enrollment.client_id)
        .outerjoin(Contract, Contract.id == Enrollment.contract_id)
        .outerjoin(GroupMember, GroupMember.enrollment_id == Enrollment.id)
        .filter(Enrollment.course_id == group.course_id, GroupMember.id.is_(None))
        .filter((Contract.id.is_(None)) | (Contract.status != ContractStatus.cancelled))
        .order_by(Client.name)
        .all()
    )
    return [_member_out(e, client, contract) for e, client, contract in rows if can_access(user, client)]


def lessons_between(db: Session, first: date, last: date) -> list[LessonOut]:
    """Lessons of both days inclusive, in Almaty dates."""
    if _sane(last) < _sane(first) or (last - first).days > 62:
        raise ScheduleError("Ask for at most 62 days", 400)
    rows = (
        db.query(Lesson)
        .options(joinedload(Lesson.group).joinedload(StudyGroup.course))
        .filter(Lesson.starts_at >= to_utc(first, time.min), Lesson.starts_at < to_utc(last + timedelta(days=1), time.min))
        .order_by(Lesson.starts_at, Lesson.id)
        .all()
    )
    return [_lesson_out(x, x.group) for x in rows]


def groups_of_enrollments(db: Session, enrollment_ids: list[int]) -> dict[int, tuple[int, str]]:
    if not enrollment_ids:
        return {}
    rows = (
        db.query(GroupMember.enrollment_id, StudyGroup.id, StudyGroup.name)
        .join(StudyGroup, StudyGroup.id == GroupMember.group_id)
        .filter(GroupMember.enrollment_id.in_(enrollment_ids))
        .all()
    )
    return {eid: (gid, name) for eid, gid, name in rows}


def get_group(db: Session, group_id: int, *, lock: bool = False) -> StudyGroup:
    query = db.query(StudyGroup).filter(StudyGroup.id == group_id)
    group = (query.with_for_update() if lock else query).first()
    if group is None:
        raise ScheduleError("Not found", 404)
    return group


# --- groups --------------------------------------------------------------------------------------------------------


def create_group(db: Session, user: User, data: GroupCreate) -> GroupOut:
    course = db.get(Course, data.course_id)
    if course is None or not course.is_active:
        raise ScheduleError("Course not found", 404)
    _name_is_free(db, data.name)
    group = StudyGroup(course_id=course.id, name=data.name, teacher=data.teacher, room=_clean(data.room), capacity=data.capacity)
    db.add(group)
    db.flush()
    audit.record(db, user, "group.created", f"group={group.id} course={course.code}", commit=False)
    db.commit()
    return _groups_out(db, [group])[0]


def update_group(db: Session, user: User, group_id: int, data: GroupPatch) -> GroupOut:
    group = get_group(db, group_id, lock=True)
    changes = data.model_dump(exclude_unset=True)
    if "room" in changes:
        changes["room"] = _clean(changes["room"])
    empty = sorted(k for k, v in changes.items() if v is None and k != "room")
    if empty:
        raise ScheduleError(f"Cannot be empty: {', '.join(empty)}", 400)
    changes = {k: v for k, v in changes.items() if getattr(group, k) != v}
    if not changes:
        return _groups_out(db, [group])[0]

    if "name" in changes:
        _name_is_free(db, changes["name"], except_id=group.id)
    if "capacity" in changes and changes["capacity"] < _members_count(db, group.id):
        raise ScheduleError("The group already has more students than that", 409)
    future = db.query(Lesson).filter(Lesson.group_id == group.id, Lesson.cancelled.is_(False), Lesson.starts_at > utcnow()).all()
    detail = f"group={group.id} fields={','.join(sorted(changes))}"
    if changes.get("is_active") is False:
        for lesson in future:  # a closed group must not keep holding its room and teacher
            lesson.cancelled = True
        detail += f" cancelled_lessons={len(future)}"
    elif "teacher" in changes or "room" in changes:
        _no_clash(db, group, [(x.starts_at, x.ends_at) for x in future],
                  teacher=changes.get("teacher", group.teacher), room=changes.get("room", group.room), own_lessons=False)
    for key, value in changes.items():
        setattr(group, key, value)
    audit.record(db, user, "group.updated", detail, commit=False)
    db.commit()
    return _groups_out(db, [group])[0]


# --- lessons -------------------------------------------------------------------------------------------------------


def add_lessons(db: Session, user: User, group_id: int, data: LessonSeriesIn) -> list[LessonOut]:
    group = get_group(db, group_id, lock=True)
    if not group.is_active:
        raise ScheduleError("The group is closed", 409)
    if not data.weekdays and data.count > 1:
        raise ScheduleError("Choose the weekdays for a series of lessons", 400)
    length = timedelta(minutes=data.duration_min)
    intervals = [(start, start + length) for start in (to_utc(d, _wall(data.start)) for d in series_dates(_sane(data.first_date), data.weekdays, data.count))]
    if any(b[0] < a[1] for a, b in zip(intervals, intervals[1:], strict=False)):
        raise ScheduleError("Lessons of the series overlap each other", 400)
    _no_clash(db, group, intervals, teacher=group.teacher, room=group.room)
    rows = [Lesson(group_id=group.id, starts_at=start, ends_at=end, topic=_clean(data.topic)) for start, end in intervals]
    db.add_all(rows)
    audit.record(db, user, "lessons.created", f"group={group.id} count={len(rows)}", commit=False)
    db.commit()
    return [_lesson_out(x, group) for x in rows]


def update_lesson(db: Session, user: User, lesson_id: int, data: LessonPatch) -> LessonOut:
    lesson = _get_lesson(db, lesson_id)
    group = get_group(db, lesson.group_id, lock=True)
    changes = data.model_dump(exclude_unset=True)
    empty = sorted(k for k, v in changes.items() if v is None and k != "topic")
    if empty:
        raise ScheduleError(f"Cannot be empty: {', '.join(empty)}", 400)
    local = to_local(lesson.starts_at)
    length = timedelta(minutes=changes["duration_min"]) if "duration_min" in changes else lesson.ends_at - lesson.starts_at
    start = to_utc(_sane(changes.get("date_", local.date())), _wall(changes.get("start", local.time())))
    end = start + length
    cancelled = changes.get("cancelled", lesson.cancelled)
    moved = (start, end) != (lesson.starts_at, lesson.ends_at)
    if not cancelled and (moved or lesson.cancelled):
        if not group.is_active:
            raise ScheduleError("The group is closed", 409)
        _no_clash(db, group, [(start, end)], teacher=group.teacher, room=group.room, except_lesson=lesson.id)
    lesson.starts_at, lesson.ends_at, lesson.cancelled = start, end, cancelled
    if "topic" in changes:
        lesson.topic = _clean(changes["topic"])
    audit.record(db, user, "lesson.updated", f"lesson={lesson.id} group={group.id} moved={moved} cancelled={cancelled}", commit=False)
    db.commit()
    return _lesson_out(lesson, group)


def delete_lesson(db: Session, user: User, lesson_id: int) -> None:
    """For lessons entered by mistake; one that has begun is part of the record and can only be cancelled."""
    lesson = _get_lesson(db, lesson_id)
    if lesson.starts_at <= utcnow():
        raise ScheduleError("A lesson that has already begun cannot be deleted", 409)
    db.delete(lesson)
    audit.record(db, user, "lesson.deleted", f"lesson={lesson_id} group={lesson.group_id}", commit=False)
    db.commit()


def series_dates(first: date, weekdays: Iterable[int], count: int) -> list[date]:
    days = set(weekdays)
    if not days:
        return [first]
    out: list[date] = []
    day = first
    while len(out) < count:
        if day.weekday() in days:
            out.append(day)
        day += timedelta(days=1)
    return out


# --- seats ---------------------------------------------------------------------------------------------------------


def set_enrollment_group(db: Session, user: User, enrollment_id: int, group_id: int | None) -> tuple[Enrollment, StudyGroup | None]:
    """Seat an enrollment in a group, move it to another one, or free the seat (group_id None)."""
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None or not can_access(user, enrollment.client):
        raise ScheduleError("Not found", 404)
    seat = db.query(GroupMember).filter(GroupMember.enrollment_id == enrollment.id).first()
    previous = seat.group_id if seat else None
    if previous == group_id:
        return enrollment, seat.group if seat else None
    group = None
    if group_id is not None:
        group = get_group(db, group_id, lock=True)
        if not group.is_active:
            raise ScheduleError("The group is closed", 409)
        if group.course_id != enrollment.course_id:
            raise ScheduleError("The group studies another course", 409)
        if enrollment.contract is not None and enrollment.contract.status == ContractStatus.cancelled:
            raise ScheduleError("The contract of this enrollment is cancelled", 409)
        if _members_count(db, group.id) >= group.capacity:
            raise ScheduleError("The group is full", 409)
        if seat:
            seat.group_id = group.id
        else:
            db.add(GroupMember(group_id=group.id, enrollment_id=enrollment.id))
    elif seat:
        db.delete(seat)
    audit.record(db, user, "group.seat_changed", f"enrollment={enrollment.id} group={previous}->{group_id}", commit=False)
    db.commit()
    return enrollment, group


# --- helpers -------------------------------------------------------------------------------------------------------


def _no_clash(
    db: Session, group: StudyGroup, intervals: list[Interval], *, teacher: str, room: str | None,
    except_lesson: int | None = None, own_lessons: bool = True,
) -> None:
    """Refuse times when the group, its teacher or its room is already busy (`own_lessons=False` skips the group itself)."""
    if not intervals:
        return
    query = (
        db.query(Lesson)
        .options(joinedload(Lesson.group))
        .filter(Lesson.cancelled.is_(False), Lesson.starts_at < max(e for _, e in intervals), Lesson.ends_at > min(s for s, _ in intervals))
    )
    if except_lesson is not None:
        query = query.filter(Lesson.id != except_lesson)
    if not own_lessons:
        query = query.filter(Lesson.group_id != group.id)
    for other in query.order_by(Lesson.starts_at).all():
        if not any(start < other.ends_at and other.starts_at < end for start, end in intervals):
            continue
        when = to_local(other.starts_at).strftime("%d.%m.%Y %H:%M")
        if other.group_id == group.id:
            raise ScheduleError(f"The group already has a lesson on {when}", 409)
        if _same(other.group.teacher, teacher):
            raise ScheduleError(f"The teacher is busy on {when}: group {other.group.name}", 409)
        if room and _same(other.group.room, room):
            raise ScheduleError(f"The room is taken on {when}: group {other.group.name}", 409)


def _same(a: str | None, b: str | None) -> bool:
    return " ".join((a or "").split()).casefold() == " ".join((b or "").split()).casefold()


def _clean(text: str | None) -> str | None:
    return (text or "").strip() or None


def _wall(at: time) -> time:
    return at.replace(second=0, microsecond=0, tzinfo=None)


def _sane(day: date) -> date:
    """A mistyped year must not reach the calendar (or overflow the arithmetic below)."""
    if not 2000 <= day.year <= 2100:
        raise ScheduleError("The date is out of range", 400)
    return day


def _get_lesson(db: Session, lesson_id: int) -> Lesson:
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise ScheduleError("Not found", 404)
    return lesson


def _name_is_free(db: Session, name: str, except_id: int | None = None) -> None:
    query = db.query(StudyGroup.id).filter(StudyGroup.name == name)
    if except_id is not None:
        query = query.filter(StudyGroup.id != except_id)
    if query.first():
        raise ScheduleError("A group with this name already exists", 409)


def _members_count(db: Session, group_id: int) -> int:
    return db.query(func.count(GroupMember.id)).filter(GroupMember.group_id == group_id).scalar() or 0


def _groups_out(db: Session, groups: list[StudyGroup]) -> list[GroupOut]:
    ids = [g.id for g in groups]
    if not ids:
        return []
    members = dict(db.query(GroupMember.group_id, func.count(GroupMember.id)).filter(GroupMember.group_id.in_(ids)).group_by(GroupMember.group_id).all())
    held = db.query(Lesson.group_id, func.count(Lesson.id)).filter(Lesson.group_id.in_(ids), Lesson.cancelled.is_(False))
    total = dict(held.group_by(Lesson.group_id).all())
    ahead = held.add_columns(func.min(Lesson.starts_at)).filter(Lesson.starts_at > utcnow()).group_by(Lesson.group_id).all()
    left = {gid: (count, first) for gid, count, first in ahead}
    return [
        GroupOut(
            id=g.id, name=g.name, course_id=g.course_id, course_code=g.course.code, course_title=g.course.title, teacher=g.teacher,
            room=g.room, capacity=g.capacity, is_active=g.is_active, members_count=members.get(g.id, 0), lessons_total=total.get(g.id, 0),
            lessons_left=left.get(g.id, (0, None))[0], next_lesson_at=left.get(g.id, (0, None))[1],
        )
        for g in groups
    ]


def _lesson_out(lesson: Lesson, group: StudyGroup) -> LessonOut:
    start, end = to_local(lesson.starts_at), to_local(lesson.ends_at)
    return LessonOut(
        id=lesson.id, group_id=group.id, group_name=group.name, course_id=group.course_id, course_title=group.course.title,
        teacher=group.teacher, room=group.room, date=start.date().isoformat(), start=start.strftime("%H:%M"), end=end.strftime("%H:%M"),
        starts_at=lesson.starts_at, duration_min=int((lesson.ends_at - lesson.starts_at).total_seconds() // 60),
        topic=lesson.topic, cancelled=lesson.cancelled,
    )


def _member_out(enrollment: Enrollment, client: Client, contract: Contract | None) -> GroupMemberOut:
    return GroupMemberOut(
        enrollment_id=enrollment.id, client_id=client.id, client_name=client.name, contract_id=contract.id if contract else None,
        contract_number=contract.number if contract else None, contract_status=contract.status if contract else None,
    )
