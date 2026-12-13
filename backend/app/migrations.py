from collections import Counter
from contextlib import contextmanager
import datetime as dt
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import func, inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Session

from . import models


PROJECTS_TO_GOALS_MIGRATION = "copy_projects_to_goals_2026_10_22"
FINANCE_DASHBOARD_MIGRATION = "finance_dashboard_2026_10_29"


@contextmanager
def _transaction(bind):
    if isinstance(bind, Connection):
        yield bind
    else:
        with bind.begin() as connection:
            yield connection


def drop_daily_notes_if_present(engine):
    """Remove the retired daily-note feature and its stored records."""
    if inspect(engine).has_table("daily_notes"):
        with _transaction(engine) as connection:
            connection.execute(text("DROP TABLE daily_notes"))


def drop_assistant_proposals_if_present(engine):
    """Remove the retired AI assistant's temporary suggestions."""
    if inspect(engine).has_table("assistant_proposals"):
        with _transaction(engine) as connection:
            connection.execute(text("DROP TABLE assistant_proposals"))


def add_task_description_if_missing(engine):
    """Keep existing task rows usable after adding optional descriptions."""
    columns = {column["name"] for column in inspect(engine).get_columns("tasks")}
    if "description" not in columns:
        with _transaction(engine) as connection:
            connection.execute(text("ALTER TABLE tasks ADD COLUMN description TEXT NOT NULL DEFAULT ''"))


def add_task_kind_if_missing(engine):
    """Existing tasks become one-action tasks; long-term work is marked from now on."""
    columns = {column["name"] for column in inspect(engine).get_columns("tasks")}
    if "kind" not in columns:
        with _transaction(engine) as connection:
            connection.execute(text("ALTER TABLE tasks ADD COLUMN kind VARCHAR(16) NOT NULL DEFAULT 'action'"))


def add_task_project_if_missing(engine):
    """Link existing tasks to projects without changing their current data."""
    columns = {column["name"] for column in inspect(engine).get_columns("tasks")}
    if "project_id" not in columns:
        with _transaction(engine) as connection:
            connection.execute(text("ALTER TABLE tasks ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL"))
            connection.execute(text("CREATE INDEX IF NOT EXISTS ix_tasks_project_id ON tasks (project_id)"))


EXAM_SCHEDULE_COLUMNS = {
    "exam_date": "VARCHAR(10)",
    "start_time": "VARCHAR(5)",
    "end_time": "VARCHAR(5)",
    "exam_format": "VARCHAR(60) NOT NULL DEFAULT ''",
    "examiner": "VARCHAR(200) NOT NULL DEFAULT ''",
    "room": "VARCHAR(200) NOT NULL DEFAULT ''",
    "exam_notes": "TEXT NOT NULL DEFAULT ''",
}


def add_exam_schedule_if_missing(engine):
    """Add the optional exam schedule fields; existing disciplines keep their progress."""
    if not inspect(engine).has_table("exam_disciplines"):
        return
    columns = {column["name"] for column in inspect(engine).get_columns("exam_disciplines")}
    missing = {name: ddl for name, ddl in EXAM_SCHEDULE_COLUMNS.items() if name not in columns}
    if missing:
        with _transaction(engine) as connection:
            for name, ddl in missing.items():
                connection.execute(text(f"ALTER TABLE exam_disciplines ADD COLUMN {name} {ddl}"))


def add_user_bio_if_missing(engine):
    """Preserve existing profile rows when adding the optional bio."""
    columns = {column["name"] for column in inspect(engine).get_columns("users")}
    if "bio" not in columns:
        with _transaction(engine) as connection:
            connection.execute(text("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''"))


def add_finance_buffer_target_if_missing(engine):
    """Preserve existing finance settings when adding the first-buffer goal."""
    if not inspect(engine).has_table("finance_settings"):
        return
    columns = {column["name"] for column in inspect(engine).get_columns("finance_settings")}
    if "emergency_buffer_target_minor" not in columns:
        with _transaction(engine) as connection:
            connection.execute(text(
                "ALTER TABLE finance_settings ADD COLUMN emergency_buffer_target_minor BIGINT NOT NULL DEFAULT 0"
            ))


def upgrade_finance_dashboard(bind):
    """Only add columns; keep every ledger row and original amount intact."""
    additions = {
        "finance_transactions": {
            "description": "TEXT NOT NULL DEFAULT ''",
            "schedule_item_id": "INTEGER REFERENCES finance_schedule_items(id) ON DELETE RESTRICT",
            "income_source_id": "INTEGER REFERENCES finance_income_sources(id) ON DELETE RESTRICT",
            "income_period": "VARCHAR(7)", "bill_month": "VARCHAR(7)",
        },
        "finance_budget_items": {
            "month": "VARCHAR(7)", "category": "VARCHAR(100) NOT NULL DEFAULT ''",
            "allocation": "VARCHAR(16) NOT NULL DEFAULT 'living'",
        },
        "finance_obligations": {
            "historical_paid_minor": "BIGINT NOT NULL DEFAULT 0",
            "recurrence": "VARCHAR(16)", "terms": "TEXT NOT NULL DEFAULT ''",
        },
    }
    with _transaction(bind) as connection:
        for table, fields in additions.items():
            columns = {column["name"] for column in inspect(connection).get_columns(table)}
            for field, definition in fields.items():
                if field not in columns:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {field} {definition}"))
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            if db.get(models.DataMigration, FINANCE_DASHBOARD_MIGRATION):
                return
            month = dt.datetime.now(ZoneInfo("Asia/Almaty")).strftime("%Y-%m")
            # Old budgets were timeless. Preserve their values in the upgrade month.
            db.query(models.FinanceBudgetItem).filter_by(month=None).update({"month": month})
            db.add(models.DataMigration(name=FINANCE_DASHBOARD_MIGRATION))
            db.commit()


def seed_finance_data_once(bind, payload=None):
    """Personal seed values are private data, never part of the public source tree.

    Local installs read the ignored data/finance-initial.json; hosted installs can
    provide FINANCE_INITIAL_JSON as a private environment variable. An absent
    payload leaves the ledger empty and does not consume the one-time marker.
    """
    from .finance import IncomeSourceInput, ObligationInput

    marker = "finance_private_initial_data_v1"
    if payload is None:
        raw = os.getenv("FINANCE_INITIAL_JSON", "")
        path = Path(__file__).resolve().parents[2] / "data" / "finance-initial.json"
        if not raw and path.is_file():
            raw = path.read_text()
        if not raw:
            return
        try:
            payload = json.loads(raw)
        except (ValueError, TypeError):
            raise ValueError("Initial finance data must be valid JSON") from None
    try:
        currency = payload.get("currency", "KZT")
        if currency != "KZT":
            raise ValueError("Initial finance data must use KZT")
        obligations = [ObligationInput.model_validate(row) for row in payload.get("obligations", [])]
        sources = [IncomeSourceInput.model_validate(row) for row in payload.get("income_sources", [])]
    except Exception:
        # Startup logs must not echo private payloads from validation exceptions.
        raise ValueError("Initial finance data is invalid; check obligation totals and income fields") from None
    with _transaction(bind) as connection:
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            if db.get(models.DataMigration, marker):
                return
            settings = db.get(models.FinanceSettings, 1)
            if settings is None or settings.currency == currency:
                for item in obligations:
                    if db.query(models.FinanceObligation.id).filter(
                        func.lower(models.FinanceObligation.title) == item.title.lower()).first():
                        continue
                    row = models.FinanceObligation(**item.model_dump(mode="json", exclude={"schedule"}),
                        remaining_minor=item.initial_minor - item.historical_paid_minor)
                    db.add(row)
                    db.flush()
                    for part in item.schedule:
                        db.add(models.FinanceScheduleItem(obligation_id=row.id,
                            **part.model_dump(mode="json", exclude={"id"})))
                for item in sources:
                    if not db.query(models.FinanceIncomeSource.id).filter(
                        func.lower(models.FinanceIncomeSource.title) == item.title.lower()).first():
                        db.add(models.FinanceIncomeSource(**item.model_dump(mode="json")))
            db.add(models.DataMigration(name=marker))
            db.commit()


def copy_projects_to_goals_once(bind):
    """Copy saved project names and plans into Goals without changing projects or tasks.

    The marker and copies commit together. Reusing an exact matching goal avoids
    duplicates; a same-name goal with a different plan is kept and gets a
    separate copy so neither plan is overwritten.
    """
    with _transaction(bind) as connection:
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            if db.get(models.DataMigration, PROJECTS_TO_GOALS_MIGRATION):
                return None

            new_areas = 0
            new_goals = 0
            projects = db.query(models.Project).order_by(models.Project.id).all()
            for project in projects:
                area = db.query(models.GoalArea).filter(
                    func.lower(models.GoalArea.name) == project.name.lower()
                ).order_by(models.GoalArea.id).first()
                if area is None:
                    area = models.GoalArea(name=project.name, created_at=project.created_at)
                    db.add(area)
                    db.flush()
                    new_areas += 1

                matching_goal = db.query(models.Goal).filter(
                    models.Goal.area_id == area.id,
                    func.lower(models.Goal.name) == project.name.lower(),
                    models.Goal.plan == project.plan,
                ).first()
                if matching_goal is None:
                    db.add(models.Goal(
                        area_id=area.id,
                        name=project.name,
                        plan=project.plan,
                        created_at=project.created_at,
                        updated_at=project.updated_at,
                    ))
                    new_goals += 1

            db.add(models.DataMigration(name=PROJECTS_TO_GOALS_MIGRATION))
            db.commit()
            return len(projects), new_areas, new_goals


EXAM_DISCIPLINES_SEED = "exam_disciplines_seed_2026_12"
# (name, midterm 2 already done) for the 2026 first academic period.
STARTER_EXAM_DISCIPLINES = [
    ("Foreign Language (Professional)", False),
    ("Psychology of Management", True),
    ("History and Philosophy of Science", False),
    ("Higher Education Pedagogy", False),
    ("Software Development Technologies", False),
    ("Artificial Intelligence and Decision Theory", False),
    ("Web Programming", False),
]


def seed_exam_disciplines_once(bind):
    """Add the semester's disciplines a single time.

    The marker is stored even when disciplines already exist, so deleting one
    later never brings it back on the next server start.
    """
    with _transaction(bind) as connection:
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            if db.get(models.DataMigration, EXAM_DISCIPLINES_SEED):
                return
            if not db.query(models.ExamDiscipline.id).first():
                for position, (name, midterm_done) in enumerate(STARTER_EXAM_DISCIPLINES):
                    db.add(models.ExamDiscipline(name=name, position=position, midterm_done=midterm_done))
            db.add(models.DataMigration(name=EXAM_DISCIPLINES_SEED))
            db.commit()


TASKS_REDESIGN_MIGRATION = "tasks_redesign_2026_12"
TASKS_BACKUP_PREFIX = "backup_tasks_redesign_"
TASKS_BACKUP_TABLES = ("tasks", "subtasks", "projects", "inbox_entries", "goal_areas", "goals")
BUY_PREFIXES = ("надо купить", "купить", "buy")
AREA_ALIASES = {
    "work": "work", "university": "university", "uni": "university",
    "tomorrow school": "tomorrow_school", "tomorrowschool": "tomorrow_school", "ts": "tomorrow_school",
    "personal": "personal", "money": "money", "finance": "money",
}
ITEM_COLUMNS = {
    "area": "VARCHAR(32)",
    "when_bucket": "VARCHAR(8)",
    "status": "VARCHAR(12)",
    "parent_id": "INTEGER REFERENCES tasks(id) ON DELETE SET NULL",
    "goal_id": "INTEGER REFERENCES tasks(id) ON DELETE SET NULL",
    "price": "INTEGER",
    "bought": "BOOLEAN NOT NULL DEFAULT FALSE",
}


def add_item_columns_if_missing(engine):
    """Add the Tasks-page fields without touching the pre-redesign columns."""
    columns = {column["name"] for column in inspect(engine).get_columns("tasks")}
    missing = {name: ddl for name, ddl in ITEM_COLUMNS.items() if name not in columns}
    if not missing:
        return
    with _transaction(engine) as connection:
        for name, ddl in missing.items():
            connection.execute(text(f"ALTER TABLE tasks ADD COLUMN {name} {ddl}"))
        for name in ("area", "parent_id", "goal_id"):
            connection.execute(text(f"CREATE INDEX IF NOT EXISTS ix_tasks_{name} ON tasks ({name})"))


def _is_buy(title: str) -> bool:
    lowered = title.strip().lower()
    return any(lowered == prefix or lowered.startswith(prefix + " ") for prefix in BUY_PREFIXES)


def _map_area(category):
    """(new area id or None, old area name that had no match)."""
    if not category or category.strip().lower() == "inbox":
        return None, None
    area = AREA_ALIASES.get(category.strip().lower())
    return (area, None) if area else ("personal", category.strip())


def _join_notes(*parts) -> str:
    return "\n\n".join(part.strip() for part in parts if part and part.strip())


def _steps_as_notes(steps) -> str:
    return "\n".join(f"{'✓' if step.completed else '•'} {step.title}" for step in steps)


def redesign_tasks_once(bind, today: dt.date = None):
    """One-time move to inbox / task / project / goal / buy items.

    Every source table is copied to backup_tasks_redesign_* first, in the same
    transaction, so a failure leaves nothing half-done. Completed tasks always stay
    tasks with their completion time, so XP history does not change. Returns the
    count of items per kind, or None when the migration already ran.
    """
    today = today or dt.datetime.now(ZoneInfo("Asia/Almaty")).date()
    with _transaction(bind) as connection:
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            if db.get(models.DataMigration, TASKS_REDESIGN_MIGRATION):
                return None
            existing = set(inspect(connection).get_table_names())
            for table in TASKS_BACKUP_TABLES:
                if table in existing and TASKS_BACKUP_PREFIX + table not in existing:
                    connection.execute(text(f"CREATE TABLE {TASKS_BACKUP_PREFIX}{table} AS SELECT * FROM {table}"))

            counts = Counter()
            old_tasks = db.query(models.Task).order_by(models.Task.id).all()

            # Goals first, so projects can link to a goal with the same name.
            goal_by_name = {}
            for goal in db.query(models.Goal).order_by(models.Goal.id).all():
                item = models.Task(kind="goal", title=goal.name, status="someday",
                                   description=_join_notes(f"Area: {goal.area.name}" if goal.area else "", goal.plan),
                                   created_at=goal.created_at)
                db.add(item)
                db.flush()
                goal_by_name.setdefault(goal.name.strip().lower(), item.id)
                counts["goal"] += 1

            project_map = {}
            for project in db.query(models.Project).order_by(models.Project.id).all():
                item = models.Task(kind="project", title=project.name, description=project.plan or "", area="personal",
                                   status="active", goal_id=goal_by_name.get(project.name.strip().lower()),
                                   created_at=project.created_at)
                db.add(item)
                db.flush()
                project_map[project.id] = item.id
                counts["project"] += 1

            for task in old_tasks:
                area, unmatched = _map_area(task.category)
                former = f"Former area: {unmatched}" if unmatched else ""
                parent = project_map.get(task.project_id)
                if task.completed:
                    task.kind, task.area, task.when_bucket, task.parent_id = "task", area, "later", parent
                    task.description = _join_notes(former, task.description)
                elif _is_buy(task.title):
                    task.kind = "buy"
                    task.description = _join_notes(task.description, _steps_as_notes(task.subtasks),
                                                   f"Due {task.due_date}" if task.due_date else "")
                    task.subtasks = []
                    task.due_date = None
                elif area is None:
                    task.kind = "inbox"
                    task.description = _join_notes(task.description, _steps_as_notes(task.subtasks),
                                                   f"Due {task.due_date}" if task.due_date else "")
                    task.subtasks = []
                    task.due_date = None
                elif task.kind == "long_term":
                    task.kind, task.area, task.status = "project", area, "active"
                    task.description = _join_notes(former, task.description,
                                                   f"Due {task.due_date}" if task.due_date else "")
                    task.due_date = None
                    # Its steps become its tasks. Finished steps have no completion time, so they add no XP.
                    for step in task.subtasks:
                        db.add(models.Task(kind="task", title=step.title, area=area, when_bucket="later",
                                           completed=step.completed, completed_at=None, parent=task,
                                           created_at=step.created_at))
                        counts["task"] += 1
                    task.subtasks = []
                else:
                    task.kind, task.area, task.parent_id = "task", area, parent
                    task.description = _join_notes(former, task.description)
                    task.when_bucket = ("today" if task.due_date and task.due_date <= today.isoformat()
                                        else "week" if task.priority == "high" else "later")
                counts[task.kind] += 1

            for entry in db.query(models.InboxEntry).order_by(models.InboxEntry.id).all():
                first, _, rest = entry.content.strip().partition("\n")
                title = first.strip()[:255] or "Untitled"
                notes = _join_notes(first.strip() if len(first.strip()) > 255 else "", rest)
                db.add(models.Task(kind="inbox", title=title, description=notes, created_at=entry.created_at))
                counts["inbox"] += 1

            db.add(models.DataMigration(name=TASKS_REDESIGN_MIGRATION))
            db.commit()
            return dict(counts)


def restore_tasks_backup(bind):
    """Put tasks and steps back exactly as they were before the redesign.

    Items created after the migration are removed. Run it with the previous app
    version deployed, otherwise the next start migrates again.
    """
    with _transaction(bind) as connection:
        tables = set(inspect(connection).get_table_names())
        if TASKS_BACKUP_PREFIX + "tasks" not in tables:
            raise RuntimeError("No tasks backup found")
        connection.execute(text("DELETE FROM subtasks"))
        connection.execute(text("DELETE FROM tasks"))
        for table in ("tasks", "subtasks"):
            columns = ", ".join(column["name"] for column in inspect(connection).get_columns(TASKS_BACKUP_PREFIX + table))
            connection.execute(text(f"INSERT INTO {table} ({columns}) SELECT {columns} FROM {TASKS_BACKUP_PREFIX}{table}"))
        connection.execute(text("DELETE FROM data_migrations WHERE name = :name"), {"name": TASKS_REDESIGN_MIGRATION})
