"""Input checks and local-day handling for Today and the consistency heatmap."""

import datetime as dt
import unittest
from zoneinfo import ZoneInfo

from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.app import crud, main, models, schemas
from backend.app.database import Base

ALMATY = ZoneInfo("Asia/Almaty")  # UTC+5


class InputValidationTests(unittest.TestCase):
    def test_task_dates_areas_and_kinds_must_be_real_values(self):
        for bad in ({"due_date": "whenever"}, {"due_date": "2026-13-40"}, {"due_date": "2026-1-5"},
                    {"area": "Inbox"}, {"when": "soon"}, {"kind": "long_term"}, {"title": "x" * 256}):
            with self.subTest(bad=bad):
                with self.assertRaises(ValidationError):
                    schemas.TaskCreate(**{"title": "Task", **bad})
                if "title" not in bad:
                    with self.assertRaises(ValidationError):
                        schemas.TaskUpdate(**bad)

    def test_valid_and_empty_dates_are_accepted(self):
        self.assertEqual(schemas.TaskCreate(title="Task", due_date="2026-12-02").due_date, "2026-12-02")
        self.assertEqual(schemas.TaskCreate(title="Task", due_date="").due_date, "")
        self.assertIsNone(schemas.TaskUpdate(due_date=None).due_date)

    def test_blank_edits_and_bad_habit_dates_are_rejected(self):
        with self.assertRaises(ValidationError):
            schemas.TaskUpdate(title="   ")
        with self.assertRaises(ValidationError):
            schemas.HabitUpdate(name="")
        with self.assertRaises(ValidationError):
            schemas.HabitToggleRequest(date="garbage")

    def test_saved_legacy_values_still_load(self):
        # Response models stay lenient so older rows with unusual values never break reads.
        task = schemas.TaskResponse(id=1, kind="action", title="Old", area="Learning", due_date="someday",
                                    completed=False, created_at=dt.datetime.now(dt.timezone.utc))
        self.assertEqual((task.kind, task.area), ("action", "Learning"))


class LocalDayTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_overdue_task_finished_today_stays_on_today(self):
        # 01:30 in Almaty on Dec 2 is still Dec 1 in UTC.
        finished = dt.datetime(2026, 12, 1, 20, 30, tzinfo=dt.timezone.utc)
        self.db.add_all([
            models.Task(title="Was overdue", due_date="2026-11-28", completed=True, completed_at=finished),
            models.Task(title="Finished yesterday", due_date="2026-11-28", completed=True,
                        completed_at=finished - dt.timedelta(hours=3)),
        ])
        self.db.commit()
        today = main.get_today_overview(dt.date(2026, 12, 2), self.db, "Asia/Almaty")
        self.assertEqual([task.title for task in today.tasks], ["Was overdue"])

    def test_heatmap_uses_the_viewers_local_date(self):
        self.db.add_all([
            models.Task(title="Early morning", completed=True,
                        completed_at=dt.datetime(2026, 12, 1, 20, 30, tzinfo=dt.timezone.utc)),
            models.Task(title="Legacy import", completed=True, due_date="2026-11-30"),
            models.Task(title="Long ago", completed=True,
                        completed_at=dt.datetime(2025, 1, 1, tzinfo=dt.timezone.utc)),
        ])
        self.db.commit()
        history = crud.get_contributions_history(self.db, days=14, reference_date_str="2026-12-02", timezone=ALMATY)
        by_day = {day.date: day.tasks_completed for day in history.days if day.tasks_completed}
        self.assertEqual(by_day, {"2026-12-02": 1, "2026-11-30": 1})
        self.assertEqual(history.total_tasks_completed, 2)


if __name__ == "__main__":
    unittest.main()
