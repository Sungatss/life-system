import datetime
from typing import Optional, List, Dict
from sqlalchemy.orm import Session
from sqlalchemy import desc, and_, or_, func
from zoneinfo import ZoneInfo
from . import models, schemas
from .progress import XP_PER_COMPLETION, completion_units


def local_day_utc_bounds(day: datetime.date, zone: ZoneInfo):
    """UTC instants covering one local calendar day (handles DST-length days)."""
    start = datetime.datetime.combine(day, datetime.time.min, tzinfo=zone)
    end = datetime.datetime.combine(day + datetime.timedelta(days=1), datetime.time.min, tzinfo=zone)
    return start.astimezone(datetime.timezone.utc), end.astimezone(datetime.timezone.utc)


def as_utc(stamp: datetime.datetime) -> datetime.datetime:
    # SQLite returns naive timestamps; stored timestamps are always UTC.
    return stamp if stamp.tzinfo else stamp.replace(tzinfo=datetime.timezone.utc)


def get_task(db: Session, task_id: int) -> Optional[models.Task]:
    return db.query(models.Task).filter(models.Task.id == task_id).first()


def create_subtask(db: Session, task_id: int, title: str) -> Optional[models.Task]:
    task = get_task(db, task_id)
    if not task:
        return None
    task.subtasks.append(models.Subtask(title=title.strip(), completed=False, created_at=models.utcnow()))
    db.commit()
    db.refresh(task)
    return task


def update_subtask(db: Session, task_id: int, subtask_id: int, update: schemas.SubtaskUpdate) -> Optional[models.Task]:
    task = get_task(db, task_id)
    if not task:
        return None
    subtask = next((item for item in task.subtasks if item.id == subtask_id), None)
    if not subtask:
        return None
    data = update.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        subtask.title = data["title"].strip()
    if "completed" in data and data["completed"] is not None:
        subtask.completed = data["completed"]
    db.commit()
    db.refresh(task)
    return task


def delete_subtask(db: Session, task_id: int, subtask_id: int) -> Optional[models.Task]:
    task = get_task(db, task_id)
    if not task:
        return None
    subtask = next((item for item in task.subtasks if item.id == subtask_id), None)
    if not subtask:
        return None
    db.delete(subtask)
    db.commit()
    db.refresh(task)
    return task


def get_habits(db: Session, active_only: bool = True) -> List[models.Habit]:
    query = db.query(models.Habit)
    if active_only:
        query = query.filter(models.Habit.active == True)
    return query.order_by(models.Habit.id.asc()).all()


def get_habit(db: Session, habit_id: int) -> Optional[models.Habit]:
    return db.query(models.Habit).filter(models.Habit.id == habit_id).first()


def create_habit(db: Session, habit_in: schemas.HabitCreate) -> models.Habit:
    habit = models.Habit(name=habit_in.name.strip(), active=True, created_at=models.utcnow())
    db.add(habit)
    db.commit()
    db.refresh(habit)
    return habit


def update_habit(db: Session, habit_id: int, habit_in: schemas.HabitUpdate) -> Optional[models.Habit]:
    habit = get_habit(db, habit_id)
    if not habit:
        return None
    data = habit_in.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        habit.name = data["name"].strip()
    if "active" in data and data["active"] is not None:
        habit.active = data["active"]
    db.commit()
    db.refresh(habit)
    return habit


def delete_habit(db: Session, habit_id: int) -> bool:
    habit = get_habit(db, habit_id)
    if not habit:
        return False
    db.delete(habit)
    db.commit()
    return True


def toggle_habit_log(
    db: Session,
    habit_id: int,
    date_str: str,
    completed: Optional[bool] = None
) -> bool:
    log = db.query(models.HabitLog).filter(
        models.HabitLog.habit_id == habit_id,
        models.HabitLog.date == date_str
    ).first()

    if log:
        if completed is None:
            new_state = not log.completed
        else:
            new_state = completed
        log.completed = new_state
        db.commit()
        return new_state
    else:
        new_state = True if completed is None else completed
        log = models.HabitLog(habit_id=habit_id, date=date_str, completed=new_state)
        db.add(log)
        db.commit()
        return new_state


def get_habits_with_history(
    db: Session,
    active_only: bool = True,
    days: int = 14,
    reference_date_str: Optional[str] = None
) -> List[schemas.HabitItemResponse]:
    habits = get_habits(db, active_only=active_only)

    if reference_date_str:
        today = datetime.date.fromisoformat(reference_date_str)
    else:
        today = datetime.date.today()

    today_str = today.isoformat()
    start_date = today - datetime.timedelta(days=days - 1)
    start_date_str = start_date.isoformat()

    habit_ids = [h.id for h in habits]
    logs = db.query(models.HabitLog).filter(
        models.HabitLog.habit_id.in_(habit_ids),
        models.HabitLog.date >= start_date_str,
        models.HabitLog.date <= today_str
    ).all() if habit_ids else []

    # Map logs by habit_id -> {date: completed}
    log_map: Dict[int, Dict[str, bool]] = {h.id: {} for h in habits}
    for log in logs:
        if log.completed:
            log_map[log.habit_id][log.date] = True

    result = []
    for h in habits:
        history = log_map.get(h.id, {})
        is_completed_today = history.get(today_str, False)
        result.append(
            schemas.HabitItemResponse(
                id=h.id,
                name=h.name,
                active=h.active,
                created_at=h.created_at,
                completed_today=is_completed_today,
                recent_history=history
            )
        )
    return result


def get_contributions_history(
    db: Session,
    days: int = 120,
    reference_date_str: Optional[str] = None,
    timezone: Optional[ZoneInfo] = None,
) -> schemas.ContributionsResponse:
    timezone = timezone or ZoneInfo("UTC")
    if reference_date_str:
        end_date = datetime.date.fromisoformat(reference_date_str)
    else:
        end_date = datetime.date.today()

    start_date = end_date - datetime.timedelta(days=days - 1)
    start_str = start_date.isoformat()
    end_str = end_date.isoformat()

    # Query habits in range
    active_habits_count = db.query(models.Habit).filter(models.Habit.active == True).count()
    habit_logs = db.query(models.HabitLog.date, models.Habit.name).join(models.Habit).filter(
        models.HabitLog.date >= start_str,
        models.HabitLog.date <= end_str,
        models.HabitLog.completed == True
    ).all()
    habits_map = {}
    habit_names = {}
    for log_date, habit_name in habit_logs:
        habits_map[log_date] = habits_map.get(log_date, 0) + 1
        habit_names.setdefault(log_date, []).append(habit_name)

    # Only completions that can land in the range, bucketed by the viewer's local
    # date so the heatmap agrees with XP and streaks.
    range_start, _ = local_day_utc_bounds(start_date, timezone)
    _, range_end = local_day_utc_bounds(end_date, timezone)
    completions = db.query(models.Task.completed_at, models.Task.due_date, models.Task.title, models.Task.kind).filter(
        models.Task.completed == True,
        models.Task.kind.in_(models.XP_KINDS),
        or_(
            and_(models.Task.completed_at >= range_start, models.Task.completed_at < range_end),
            # Legacy imports may have no completion time; their due date stands in.
            and_(models.Task.completed_at.is_(None), models.Task.due_date.between(start_str, end_str)),
        ),
    ).all()
    tasks_map = {}
    task_titles = {}
    task_units = {}
    for completed_at, due_date, title, kind in completions:
        t_date = as_utc(completed_at).astimezone(timezone).date().isoformat() if completed_at else due_date
        if t_date and start_str <= t_date <= end_str:
            tasks_map[t_date] = tasks_map.get(t_date, 0) + 1
            task_titles.setdefault(t_date, []).append(title)
            task_units[t_date] = task_units.get(t_date, 0) + completion_units(kind)

    # Assemble day-by-day sequence
    day_list = []
    curr = start_date
    total_habits = 0
    total_tasks = 0

    while curr <= end_date:
        d_str = curr.isoformat()
        h_completed = habits_map.get(d_str, 0)
        t_completed = tasks_map.get(d_str, 0)

        total_habits += h_completed
        total_tasks += t_completed

        day_list.append(
            schemas.ContributionDay(
                date=d_str,
                habits_completed=h_completed,
                total_habits=active_habits_count,
                tasks_completed=t_completed,
                xp=(task_units.get(d_str, 0) + h_completed) * XP_PER_COMPLETION,
                task_titles=task_titles.get(d_str, [])[:6],
                habit_names=sorted(habit_names.get(d_str, []))[:6],
            )
        )
        curr += datetime.timedelta(days=1)

    return schemas.ContributionsResponse(
        start_date=start_str,
        end_date=end_str,
        days=day_list,
        total_habits_completed=total_habits,
        total_tasks_completed=total_tasks
    )


# ==============================================================================
# Weekly Review & Cockpit Operations
# ==============================================================================

def get_weekly_review(db: Session, week_start_str: str) -> Optional[models.WeeklyReview]:
    return db.query(models.WeeklyReview).filter(models.WeeklyReview.week_start == week_start_str).first()


def upsert_weekly_review(db: Session, week_start_str: str, review_in: schemas.WeeklyReviewUpdate) -> models.WeeklyReview:
    review = get_weekly_review(db, week_start_str)
    now = models.utcnow()
    if review:
        if review_in.wins is not None:
            review.wins = review_in.wins
        if review_in.blockers is not None:
            review.blockers = review_in.blockers
        if review_in.next_focus is not None:
            review.next_focus = review_in.next_focus
        review.updated_at = now
    else:
        review = models.WeeklyReview(
            week_start=week_start_str,
            wins=review_in.wins or "",
            blockers=review_in.blockers or "",
            next_focus=review_in.next_focus or "",
            created_at=now,
            updated_at=now
        )
        db.add(review)
    db.commit()
    db.refresh(review)
    return review


def get_weekly_cockpit(
    db: Session, reference_date_str: Optional[str] = None,
    today_str: Optional[str] = None, timezone: Optional[ZoneInfo] = None,
) -> schemas.WeeklyCockpitResponse:
    timezone = timezone or ZoneInfo("UTC")
    if reference_date_str:
        ref_date = datetime.date.fromisoformat(reference_date_str)
    else:
        ref_date = datetime.datetime.now(timezone).date()
    today = datetime.date.fromisoformat(today_str) if today_str else datetime.datetime.now(timezone).date()

    # Monday of the week (weekday 0)
    monday = ref_date - datetime.timedelta(days=ref_date.weekday())
    sunday = monday + datetime.timedelta(days=6)
    monday_str = monday.isoformat()
    sunday_str = sunday.isoformat()

    # 1. Saved review reflection
    review_model = get_weekly_review(db, monday_str)
    review_schema = schemas.WeeklyReviewResponse.model_validate(review_model) if review_model else None

    # Current active habits are the tracked set. Creation dates avoid counting
    # them before they existed, and future days do not lower an ongoing week.
    active_habits = get_habits(db, active_only=True)
    habit_ids = {h.id for h in active_habits}
    elapsed_end = min(sunday, today)
    habit_logs = db.query(models.HabitLog).filter(
        models.HabitLog.date >= monday_str,
        models.HabitLog.date <= elapsed_end.isoformat(),
        models.HabitLog.completed.is_(True),
    ).all() if elapsed_end >= monday else []

    habits_by_day, all_habits_by_day, active_log_ids_by_day = {}, {}, {}
    for log in habit_logs:
        all_habits_by_day[log.date] = all_habits_by_day.get(log.date, 0) + 1
        if log.habit_id in habit_ids:
            habits_by_day[log.date] = habits_by_day.get(log.date, 0) + 1
            active_log_ids_by_day.setdefault(log.date, set()).add(log.habit_id)

    # A planned task is one currently due in the chosen week. A completion
    # counts for that plan only if it happened by the end of the chosen week.
    utc_start = datetime.datetime.combine(monday - datetime.timedelta(days=1), datetime.time.min, tzinfo=datetime.timezone.utc)
    utc_end = datetime.datetime.combine(sunday + datetime.timedelta(days=2), datetime.time.min, tzinfo=datetime.timezone.utc)
    tasks = db.query(models.Task).filter(models.Task.kind.in_(models.XP_KINDS), or_(
        models.Task.due_date.between(monday_str, sunday_str),
        and_(models.Task.completed.is_(True), models.Task.completed_at >= utc_start, models.Task.completed_at < utc_end),
    )).all()

    tasks_by_day = {}
    task_units = 0
    tasks_planned = planned_tasks_completed = 0
    progressed_projects = set()
    for t in tasks:
        t_date = None
        if t.completed and t.completed_at:
            stamp = t.completed_at if t.completed_at.tzinfo else t.completed_at.replace(tzinfo=datetime.timezone.utc)
            t_date = stamp.astimezone(timezone).date().isoformat()
        elif t.completed and t.due_date:
            # Legacy imported completions may have no completion timestamp.
            t_date = t.due_date
        if t.due_date and monday_str <= t.due_date <= sunday_str:
            tasks_planned += 1
            if t.completed and t_date and t_date <= elapsed_end.isoformat():
                planned_tasks_completed += 1
        if t_date and monday_str <= t_date <= elapsed_end.isoformat():
            tasks_by_day[t_date] = tasks_by_day.get(t_date, 0) + 1
            task_units += completion_units(t.kind)
            if t.parent_id:
                progressed_projects.add(t.parent_id)

    # Build 7-day breakdown (Mon-Sun)
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    days_breakdown = []
    total_tasks_completed = 0
    total_habits_completed = 0
    days_active_count = 0
    total_habits_possible = 0

    for i in range(7):
        curr_d = monday + datetime.timedelta(days=i)
        curr_str = curr_d.isoformat()
        t_count = tasks_by_day.get(curr_str, 0)
        h_count = habits_by_day.get(curr_str, 0)
        possible = sum(
            1 for habit in active_habits
            if curr_d <= elapsed_end and (
                habit.id in active_log_ids_by_day.get(curr_str, set()) or
                not habit.created_at or
                (habit.created_at if habit.created_at.tzinfo else habit.created_at.replace(tzinfo=datetime.timezone.utc)).astimezone(timezone).date() <= curr_d
            )
        )
        total_tasks_completed += t_count
        total_habits_completed += h_count
        total_habits_possible += possible
        has_activity = t_count > 0 or all_habits_by_day.get(curr_str, 0) > 0
        if has_activity:
            days_active_count += 1

        days_breakdown.append(
            schemas.WeeklyDayStat(
                date=curr_str,
                day_name=day_names[i],
                tasks_completed=t_count,
                habits_completed=h_count,
                total_habits=possible,
                has_activity=has_activity,
            )
        )

    consistency_rate = round((total_habits_completed / total_habits_possible) * 100) if total_habits_possible else 0

    return schemas.WeeklyCockpitResponse(
        week_start=monday_str,
        week_end=sunday_str,
        week_number=monday.isocalendar().week,
        week_year=monday.isocalendar().year,
        tasks_planned=tasks_planned,
        planned_tasks_completed=planned_tasks_completed,
        task_completion_rate=round(planned_tasks_completed / tasks_planned * 100) if tasks_planned else 0,
        total_tasks_completed=total_tasks_completed,
        total_habits_completed=total_habits_completed,
        total_habits_possible=total_habits_possible,
        habit_consistency_rate=consistency_rate,
        days_active=days_active_count,
        projects_moved_forward=len(progressed_projects),
        xp_earned=(task_units + sum(all_habits_by_day.values())) * XP_PER_COMPLETION,
        day_breakdown=days_breakdown,
        review=review_schema
    )
