import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from backend.app import main, migrations, schemas
from backend.app.database import Base


class InboxTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_retired_daily_notes_table_is_removed_without_affecting_inbox(self):
        engine = create_engine('sqlite:///:memory:')
        with engine.begin() as connection:
            connection.execute(text('CREATE TABLE daily_notes (id INTEGER PRIMARY KEY, date TEXT, content TEXT)'))
            connection.execute(text("INSERT INTO daily_notes (id, date, content) VALUES (1, '2026-10-11', 'Existing note')"))
        Base.metadata.create_all(engine)
        migrations.drop_daily_notes_if_present(engine)
        self.assertIn('inbox_entries', inspect(engine).get_table_names())
        self.assertNotIn('daily_notes', inspect(engine).get_table_names())
        with engine.connect() as connection:
            self.assertEqual(connection.execute(text('SELECT COUNT(*) FROM inbox_entries')).scalar_one(), 0)
        engine.dispose()


if __name__ == '__main__':
    unittest.main()
