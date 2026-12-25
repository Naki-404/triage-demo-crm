"""Study groups, lessons and the timetable."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..db import get_db
from ..models import User, UserRole
from ..schemas import (
    EnrollmentGroupIn,
    EnrollmentOut,
    GroupCreate,
    GroupDetailOut,
    GroupMemberOut,
    GroupOut,
    GroupPatch,
    LessonOut,
    LessonPatch,
    LessonSeriesIn,
)
from ..services import schedule

router = APIRouter(prefix="/api", tags=["schedule"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
SEAT_ROLE = require_roles(UserRole.admin, UserRole.manager)
ADMIN = require_roles(UserRole.admin)


@router.get("/schedule", response_model=list[LessonOut])
def timetable(
    first: date = Query(alias="from"),
    last: date = Query(alias="to"),
    db: Session = Depends(get_db),
    _: User = Depends(ANY_ROLE),
):
    return schedule.lessons_between(db, first, last)


@router.get("/groups", response_model=list[GroupOut])
def list_groups(course_id: int | None = None, include_closed: bool = False, db: Session = Depends(get_db), _: User = Depends(ANY_ROLE)):
    return schedule.list_groups(db, course_id=course_id, active=None if include_closed else True)


@router.post("/groups", response_model=GroupOut, status_code=status.HTTP_201_CREATED)
def create_group(payload: GroupCreate, db: Session = Depends(get_db), user: User = Depends(ADMIN)):
    return schedule.create_group(db, user, payload)


@router.get("/groups/{group_id}", response_model=GroupDetailOut)
def get_group(group_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    return schedule.group_detail(db, user, group_id)


@router.patch("/groups/{group_id}", response_model=GroupOut)
def patch_group(group_id: int, payload: GroupPatch, db: Session = Depends(get_db), user: User = Depends(ADMIN)):
    return schedule.update_group(db, user, group_id, payload)


@router.get("/groups/{group_id}/candidates", response_model=list[GroupMemberOut])
def group_candidates(group_id: int, db: Session = Depends(get_db), user: User = Depends(SEAT_ROLE)):
    return schedule.candidates(db, user, group_id)


@router.post("/groups/{group_id}/lessons", response_model=list[LessonOut], status_code=status.HTTP_201_CREATED)
def add_lessons(group_id: int, payload: LessonSeriesIn, db: Session = Depends(get_db), user: User = Depends(ADMIN)):
    return schedule.add_lessons(db, user, group_id, payload)


@router.patch("/lessons/{lesson_id}", response_model=LessonOut)
def patch_lesson(lesson_id: int, payload: LessonPatch, db: Session = Depends(get_db), user: User = Depends(ADMIN)):
    return schedule.update_lesson(db, user, lesson_id, payload)


@router.delete("/lessons/{lesson_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lesson(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(ADMIN)):
    schedule.delete_lesson(db, user, lesson_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/enrollments/{enrollment_id}/group", response_model=EnrollmentOut)
def set_enrollment_group(enrollment_id: int, payload: EnrollmentGroupIn, db: Session = Depends(get_db), user: User = Depends(SEAT_ROLE)):
    """Seat, move or (with null) remove a student; the seat belongs to the enrollment."""
    enrollment, group = schedule.set_enrollment_group(db, user, enrollment_id, payload.group_id)
    out = EnrollmentOut.model_validate(enrollment)
    if group is not None:
        out.group_id, out.group_name = group.id, group.name
    return out
