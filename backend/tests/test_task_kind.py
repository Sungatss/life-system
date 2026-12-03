import unittest

from pydantic import ValidationError
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from backend.app import crud, migrations, schemas
from backend.app.database import Base


class TaskKindTests(unittest.TestCase):
    def test_tasks_default_to_action_and_can_become_long_term(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)

        with Session(engine) as db:
            action = crud.create_task(db, schemas.TaskCreate(title="Send the contract"))
            self.assertEqual(action.kind, "action")

            project = crud.create_task(db, schemas.TaskCreate(title="Learn Spanish", kind="long_term"))
            self.assertEqual(schemas.TaskResponse.model_validate(project).kind, "long_term")

            # An update that leaves kind out keeps it.
            project = crud.update_task(db, project.id, schemas.TaskUpdate(title="Learn Spanish to B1"))
            self.assertEqual(project.kind, "long_term")

            action = crud.update_task(db, action.id, schemas.TaskUpdate(kind="long_term"))
            self.assertEqual(action.kind, "long_term")
            action = crud.update_task(db, action.id, schemas.TaskUpdate(kind="action"))
            self.assertEqual(action.kind, "action")

    def test_unknown_kind_is_rejected(self):
        with self.assertRaises(ValidationError):
            schemas.TaskCreate(title="Task", kind="someday")
        with self.assertRaises(ValidationError):
            schemas.TaskUpdate(kind="someday")

    def test_existing_tasks_become_action_tasks(self):
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT NOT NULL)"))
            connection.execute(text("INSERT INTO tasks (id, title) VALUES (1, 'Existing task')"))

        migrations.add_task_kind_if_missing(engine)
        migrations.add_task_kind_if_missing(engine)

        self.assertIn("kind", {column["name"] for column in inspect(engine).get_columns("tasks")})
        with engine.connect() as connection:
            kind = connection.execute(text("SELECT kind FROM tasks WHERE id = 1")).scalar_one()
        self.assertEqual(kind, "action")


if __name__ == "__main__":
    unittest.main()
