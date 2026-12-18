"""Tasks and reminders for the sales team."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..db import get_db
from ..models import Client, Task, TaskComment, TaskPriority, TaskStatus, User, UserRole, utcnow
from ..schemas import TaskCommentIn, TaskCommentOut, TaskCreate, TaskOut, TaskPatch
from ..services import audit
from ..services.access import can_access

router = APIRouter(prefix="/api/tasks", tags=["tasks"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
WRITE_ROLE = require_roles(UserRole.admin, UserRole.manager)


def _visible(query, user: User):
    """Admins see every task; everyone else sees what is assigned to them or was created by them."""
    if user.role == UserRole.admin:
        return query
    return query.filter((Task.assignee_id == user.id) | (Task.created_by == user.id))


def _task_for_user(db: Session, task_id: int, user: User) -> Task:
    task = _visible(db.query(Task), user).filter(Task.id == task_id).first()
    if task is None:
        raise HTTPException(status_code=404, detail="Not found")
    return task


def _out(db: Session, task: Task) -> TaskOut:
    client = db.get(Client, task.client_id) if task.client_id else None
    assignee = db.get(User, task.assignee_id)
    count = db.query(func.count(TaskComment.id)).filter(TaskComment.task_id == task.id).scalar() or 0
    return TaskOut(
        id=task.id, title=task.title, description=task.description, due_date=task.due_date, priority=task.priority.value,
        status=task.status.value, client_id=task.client_id, client_name=client.name if client else None,
        assignee_id=task.assignee_id, assignee_name=(assignee.full_name or assignee.username) if assignee else None,
        created_by=task.created_by, created_at=task.created_at, completed_at=task.completed_at,
        overdue=task.status == TaskStatus.open and task.due_date is not None and task.due_date < date.today(),
        comments_count=count,
    )


@router.get("", response_model=list[TaskOut])
def list_tasks(
    status_: TaskStatus | None = Query(default=None, alias="status"),
    scope: str = Query(default="mine", pattern="^(mine|all)$"),
    client_id: int | None = None,
    overdue: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(ANY_ROLE),
):
    query = _visible(db.query(Task), user)
    if scope == "mine":
        query = query.filter(Task.assignee_id == user.id)
    if status_ is not None:
        query = query.filter(Task.status == status_)
    if client_id is not None:
        query = query.filter(Task.client_id == client_id)
    if overdue:
        query = query.filter(Task.status == TaskStatus.open, Task.due_date < date.today())
    rows = query.order_by(Task.status.desc(), Task.due_date.is_(None), Task.due_date, Task.id.desc()).limit(500).all()
    return [_out(db, t) for t in rows]


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    assignee_id = payload.assignee_id or user.id
    assignee = db.get(User, assignee_id)
    if assignee is None or not assignee.is_active:
        raise HTTPException(status_code=404, detail="Assignee not found")
    if payload.client_id is not None:
        client = db.get(Client, payload.client_id)
        if client is None or not can_access(user, client):
            raise HTTPException(status_code=404, detail="Client not found")
    task = Task(title=payload.title.strip(), description=payload.description, due_date=payload.due_date,
                priority=TaskPriority(payload.priority), client_id=payload.client_id, assignee_id=assignee_id, created_by=user.id)
    db.add(task)
    db.commit()
    db.refresh(task)
    audit.record(db, user, "task.created", f"task={task.id} assignee={assignee_id}")
    return _out(db, task)


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    return _out(db, _task_for_user(db, task_id, user))


@router.patch("/{task_id}", response_model=TaskOut)
def patch_task(task_id: int, payload: TaskPatch, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    task = _task_for_user(db, task_id, user)
    data = payload.model_dump(exclude_unset=True)
    if "assignee_id" in data:
        assignee = db.get(User, data["assignee_id"]) if data["assignee_id"] else None
        if assignee is None or not assignee.is_active:
            raise HTTPException(status_code=404, detail="Assignee not found")
    for key, raw in data.items():
        value = raw
        if key == "priority":
            value = TaskPriority(raw)
        if key == "status":
            value = TaskStatus(raw)
            task.completed_at = utcnow() if value == TaskStatus.done else None
        setattr(task, key, value)
    db.commit()
    db.refresh(task)
    return _out(db, task)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    task = _task_for_user(db, task_id, user)
    if user.role != UserRole.admin and task.created_by != user.id:
        raise HTTPException(status_code=403, detail="Only the author or an administrator can delete a task")
    db.delete(task)
    db.commit()
    audit.record(db, user, "task.deleted", f"task={task_id}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _comment_out(db: Session, c: TaskComment) -> TaskCommentOut:
    author = db.get(User, c.author_id)
    return TaskCommentOut(id=c.id, task_id=c.task_id, author_id=c.author_id,
                          author_name=(author.full_name or author.username) if author else None, body=c.body, created_at=c.created_at)


@router.get("/{task_id}/comments", response_model=list[TaskCommentOut])
def list_comments(task_id: int, db: Session = Depends(get_db), _: User = Depends(ANY_ROLE)):
    if db.get(Task, task_id) is None:
        raise HTTPException(status_code=404, detail="Not found")
    rows = db.query(TaskComment).filter(TaskComment.task_id == task_id).order_by(TaskComment.id).all()
    return [_comment_out(db, c) for c in rows]


@router.post("/{task_id}/comments", response_model=TaskCommentOut, status_code=status.HTTP_201_CREATED)
def add_comment(task_id: int, payload: TaskCommentIn, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    task = _task_for_user(db, task_id, user)
    comment = TaskComment(task_id=task.id, author_id=user.id, body=payload.body)
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return _comment_out(db, comment)
