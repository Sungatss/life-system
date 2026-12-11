import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from backend.app import crud, main, migrations, models, schemas
from backend.app.database import Base


class ProjectTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)

    def tearDown(self):
        self.engine.dispose()

    def test_existing_tasks_table_is_migrated_without_losing_rows(self):
        legacy = create_engine("sqlite:///:memory:")
        try:
            with legacy.begin() as connection:
                connection.execute(text("CREATE TABLE tasks (id INTEGER PRIMARY KEY, title VARCHAR(255) NOT NULL, description TEXT NOT NULL DEFAULT '', completed BOOLEAN NOT NULL DEFAULT 0, priority VARCHAR(20) NOT NULL DEFAULT 'none', due_date VARCHAR(10), category VARCHAR(100), created_at DATETIME, completed_at DATETIME)"))
                connection.execute(text("INSERT INTO tasks (id, title) VALUES (1, 'Existing task')"))
            Base.metadata.create_all(legacy)
            migrations.add_task_project_if_missing(legacy)
            migrations.add_task_kind_if_missing(legacy)
            migrations.add_item_columns_if_missing(legacy)
            self.assertIn("project_id", {column["name"] for column in inspect(legacy).get_columns("tasks")})
            with Session(legacy) as db:
                old = db.get(models.Task, 1)
                self.assertEqual(old.title, "Existing task")
                self.assertIsNone(old.project_id)
        finally:
            legacy.dispose()


if __name__ == "__main__":
    unittest.main()
