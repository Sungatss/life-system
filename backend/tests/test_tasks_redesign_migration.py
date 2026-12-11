import datetime
import unittest
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from backend.app import migrations, models, progress
from backend.app.database import Base

UTC = datetime.timezone.utc
TODAY = datetime.date(2026, 12, 11)
DONE_AT = datetime.datetime(2026, 12, 1, 9, tzinfo=UTC)


class TasksRedesignMigrationTests(unittest.TestCase):
    """Old-style rows (action / long_term kinds, priorities, free-text areas) become the five kinds."""

    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            def old(title, category=None, kind='action', priority='none', due=None, steps=(), completed=False, **extra):
                task = models.Task(title=title, category=category, kind=kind, priority=priority, due_date=due,
                                   completed=completed, completed_at=DONE_AT if completed else None, **extra)
                task.subtasks = [models.Subtask(title=name, completed=done) for name, done in steps]
                db.add(task)
                return task
            thesis = models.Project(name='Thesis', plan='Chapters 1-5')
            area = models.GoalArea(name='Study')
            db.add_all([thesis, area])
            db.flush()
            db.add(models.Goal(area_id=area.id, name='Thesis', plan='Graduate in June'))
            old('Prepare slides', 'Work', priority='high', steps=[('Outline', False)])
            old('Read chapter', 'University', due='2026-12-10')
            old('Random thought', None, due='2026-12-20', steps=[('Detail', False)], description='Note')
            old('Old inbox', 'Inbox')
            old('Buy milk', 'Work')
            old('купить хлеб')
            old('Надо купить подарок', 'University')
            old('Learn guitar', 'Learning', kind='long_term', steps=[('Chords', True), ('Song', False)])
            old('Get fit', None, kind='long_term')
            old('buy shoes', None, completed=True)
            old('Write intro', 'Uni', project_id=thesis.id)
            old('Shipped feature', 'Work', completed=True)
            db.add(models.InboxEntry(content='Call mom\nabout the trip'))
            db.commit()

    def tearDown(self):
        self.engine.dispose()

    def migrate(self):
        return migrations.redesign_tasks_once(self.engine, today=TODAY)

    def item(self, db, title):
        return db.query(models.Task).filter_by(title=title).one()

    def test_each_rule_lands_items_in_the_right_kind(self):
        counts = self.migrate()
        self.assertEqual(counts, {'goal': 1, 'project': 2, 'task': 7, 'inbox': 4, 'buy': 3})
        with Session(self.engine) as db:
            slides = self.item(db, 'Prepare slides')
            self.assertEqual((slides.kind, slides.area, slides.when_bucket, [s.title for s in slides.subtasks]),
                             ('task', 'work', 'week', ['Outline']))
            self.assertEqual(self.item(db, 'Read chapter').when_bucket, 'today')

            thought = self.item(db, 'Random thought')
            self.assertEqual((thought.kind, thought.due_date, thought.subtasks), ('inbox', None, []))
            self.assertEqual(thought.description, 'Note\n\n• Detail\n\nDue 2026-12-20')
            self.assertEqual(self.item(db, 'Old inbox').kind, 'inbox')
            self.assertEqual(self.item(db, 'Get fit').kind, 'inbox')

            for title in ('Buy milk', 'купить хлеб', 'Надо купить подарок'):
                self.assertEqual(self.item(db, title).kind, 'buy', title)

            guitar = self.item(db, 'Learn guitar')
            self.assertEqual((guitar.kind, guitar.area, guitar.status), ('project', 'personal', 'active'))
            self.assertIn('Former area: Learning', guitar.description)
            steps = db.query(models.Task).filter_by(parent_id=guitar.id).order_by(models.Task.id).all()
            self.assertEqual([(s.title, s.completed, s.completed_at) for s in steps],
                             [('Chords', True, None), ('Song', False, None)])

            project = db.query(models.Task).filter_by(kind='project', title='Thesis').one()
            goal = db.query(models.Task).filter_by(kind='goal').one()
            self.assertEqual((project.area, project.description, project.goal_id), ('personal', 'Chapters 1-5', goal.id))
            self.assertEqual((goal.status, goal.description), ('someday', 'Area: Study\n\nGraduate in June'))
            intro = self.item(db, 'Write intro')
            self.assertEqual((intro.area, intro.parent_id), ('university', project.id))

            call = self.item(db, 'Call mom')
            self.assertEqual((call.kind, call.description), ('inbox', 'about the trip'))

    def test_completed_tasks_keep_their_history_and_xp(self):
        self.migrate()
        with Session(self.engine) as db:
            for title in ('buy shoes', 'Shipped feature'):
                done = self.item(db, title)
                self.assertEqual(done.kind, 'task')
                self.assertTrue(done.completed)
                self.assertIsNotNone(done.completed_at)
            # Two completed tasks; the finished guitar step has no completion time, so no new XP.
            xp = progress.get_progress(db, ZoneInfo('UTC'), datetime.datetime(2026, 12, 11, 12, tzinfo=UTC)).total_xp
            self.assertEqual(xp, 2 * progress.XP_PER_COMPLETION)

    def test_backup_first_run_once_and_restore(self):
        with self.engine.connect() as connection:
            before = connection.execute(text('SELECT id, title, kind, category FROM tasks ORDER BY id')).all()
            steps_before = connection.execute(text('SELECT COUNT(*) FROM subtasks')).scalar_one()
        self.migrate()
        tables = set(inspect(self.engine).get_table_names())
        for table in migrations.TASKS_BACKUP_TABLES:
            self.assertIn(migrations.TASKS_BACKUP_PREFIX + table, tables)
        with self.engine.connect() as connection:
            total = connection.execute(text('SELECT COUNT(*) FROM tasks')).scalar_one()
        self.assertIsNone(self.migrate())
        with self.engine.connect() as connection:
            self.assertEqual(connection.execute(text('SELECT COUNT(*) FROM tasks')).scalar_one(), total)

        migrations.restore_tasks_backup(self.engine)
        with self.engine.connect() as connection:
            after = connection.execute(text('SELECT id, title, kind, category FROM tasks ORDER BY id')).all()
            self.assertEqual(after, before)
            self.assertEqual(connection.execute(text('SELECT COUNT(*) FROM subtasks')).scalar_one(), steps_before)
        with Session(self.engine) as db:
            self.assertIsNone(db.get(models.DataMigration, migrations.TASKS_REDESIGN_MIGRATION))


if __name__ == '__main__':
    unittest.main()
