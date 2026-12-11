"""Rules for the five kinds of item on the Tasks page.

Each kind keeps only its own fields; anything else is cleared when an item is saved,
so an item never carries leftovers from a kind it used to be.
"""
import datetime
from typing import List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import and_, desc, or_
from sqlalchemy.orm import Session

from . import models, schemas
from .crud import local_day_utc_bounds

DEFAULT_STATUS = {"project": "active", "goal": "active"}
VALID_STATUS = {"project": {"active", "paused", "done"}, "goal": {"active", "someday", "done"}}


class ItemError(ValueError):
    """A request that breaks an item rule; the API turns it into a 400."""


def list_items(db: Session, kind: Optional[str] = None, project_id: Optional[int] = None) -> List[models.Task]:
    query = db.query(models.Task)
    if kind:
        query = query.filter(models.Task.kind == kind)
    if project_id is not None:
        query = query.filter(models.Task.parent_id == project_id)
    return query.order_by(models.Task.completed.asc(), desc(models.Task.created_at)).all()


def today_items(db: Session, day: str, zone: Optional[ZoneInfo] = None) -> List[models.Task]:
    """Tasks planned for today, due today or overdue, plus anything completed during that day."""
    day_start, day_end = local_day_utc_bounds(datetime.date.fromisoformat(day), zone or ZoneInfo("UTC"))
    open_today = and_(
        models.Task.completed.is_(False),
        models.Task.kind == "task",
        or_(models.Task.when_bucket == "today", and_(models.Task.due_date.isnot(None), models.Task.due_date <= day)),
    )
    done_today = and_(
        models.Task.completed.is_(True),
        models.Task.kind.in_(models.XP_KINDS),
        models.Task.completed_at >= day_start,
        models.Task.completed_at < day_end,
    )
    return db.query(models.Task).filter(or_(open_today, done_today)).order_by(
        models.Task.completed.asc(), desc(models.Task.created_at)
    ).all()


def _check_link(db: Session, item_id: Optional[int], kind: str, label: str) -> Optional[int]:
    if item_id is None:
        return None
    target = db.get(models.Task, item_id)
    if not target or target.kind != kind:
        raise ItemError(f"{label} not found")
    return item_id


def _apply_kind_rules(db: Session, task: models.Task) -> None:
    """Clear fields that do not belong to the item's kind and fill in defaults."""
    kind = task.kind
    if kind in ("task", "project") and not task.area:
        raise ItemError("Choose an area")
    if kind not in ("task", "project"):
        task.area = None
    task.when_bucket = (task.when_bucket or "later") if kind == "task" else None
    if kind != "task":
        task.due_date = None
        task.parent_id = None
    if kind != "project":
        task.goal_id = None
    if kind in VALID_STATUS:
        if task.status not in VALID_STATUS[kind]:
            task.status = DEFAULT_STATUS[kind]
    else:
        task.status = None
    if kind != "buy":
        task.price = None
        task.bought = False
    if kind not in models.XP_KINDS and task.completed:
        raise ItemError("Only tasks and projects can be completed")
    task.parent_id = _check_link(db, task.parent_id, "project", "Project") if task.parent_id else None
    task.goal_id = _check_link(db, task.goal_id, "goal", "Goal") if task.goal_id else None


def _set_completed(task: models.Task, completed: bool) -> None:
    if completed and not task.completed:
        task.completed_at = models.utcnow()
    elif not completed:
        task.completed_at = None
    task.completed = completed


def _sync_project_status(task: models.Task, changed: str) -> None:
    """A project is complete exactly when its status is done."""
    if task.kind != "project":
        return
    if changed == "status":
        _set_completed(task, task.status == "done")
    elif changed == "completed":
        if task.completed:
            task.status = "done"
        elif task.status == "done":
            task.status = "active"


def create_item(db: Session, data: schemas.TaskCreate) -> models.Task:
    title = data.title.strip()
    if not title:
        raise ItemError("Title cannot be empty")
    now = models.utcnow()
    task = models.Task(
        title=title, kind=data.kind, description=data.notes.strip(), area=data.area, when_bucket=data.when,
        due_date=data.due_date or None, parent_id=data.project_id, goal_id=data.goal_id, status=data.status,
        price=data.price, bought=False, completed=False, created_at=now,
    )
    _apply_kind_rules(db, task)
    if data.completed:
        _set_completed(task, True)
        _sync_project_status(task, "completed")
    elif task.kind == "project":
        _sync_project_status(task, "status")
    _apply_kind_rules(db, task)
    for step in data.checklist:
        if step.title.strip():
            task.subtasks.append(models.Subtask(title=step.title.strip(), completed=False, created_at=now))
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


def update_item(db: Session, task: models.Task, data: schemas.TaskUpdate) -> models.Task:
    changes = data.model_dump(exclude_unset=True)
    if "kind" in changes and changes["kind"] and changes["kind"] != task.kind:
        if task.completed:
            raise ItemError("Reopen this item before changing its kind")
        _unlink_dependents(db, task)
        task.kind = changes["kind"]
    if changes.get("title") is not None:
        task.title = changes["title"].strip()
    if "notes" in changes:
        task.description = (changes["notes"] or "").strip()
    for field, column in (("area", "area"), ("when", "when_bucket"), ("project_id", "parent_id"),
                          ("goal_id", "goal_id"), ("price", "price")):
        if field in changes:
            setattr(task, column, changes[field])
    if "due_date" in changes:
        task.due_date = changes["due_date"] or None
    if changes.get("status"):
        task.status = changes["status"]
    if task.parent_id is not None and task.parent_id == task.id:
        raise ItemError("A project cannot contain itself")
    if changes.get("bought") is not None:
        if task.kind != "buy":
            raise ItemError("Only shopping items can be bought")
        task.bought = changes["bought"]
    if changes.get("completed") is not None:
        if task.kind not in models.XP_KINDS:
            raise ItemError("Only tasks and projects can be completed")
        _set_completed(task, changes["completed"])
        _sync_project_status(task, "completed")
    elif changes.get("status"):
        _sync_project_status(task, "status")
    _apply_kind_rules(db, task)
    db.commit()
    db.refresh(task)
    return task


def _unlink_dependents(db: Session, task: models.Task) -> None:
    """Tasks lose their project and projects lose their goal when that project or goal goes away."""
    db.query(models.Task).filter(models.Task.parent_id == task.id).update({models.Task.parent_id: None}, synchronize_session=False)
    db.query(models.Task).filter(models.Task.goal_id == task.id).update({models.Task.goal_id: None}, synchronize_session=False)


def delete_item(db: Session, task: models.Task) -> None:
    # SQLite does not enforce ON DELETE SET NULL unless asked, so unlink by hand.
    _unlink_dependents(db, task)
    db.delete(task)
    db.commit()
