import datetime
import unittest
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from backend.app import items, main, models, progress, schemas
from backend.app.database import Base

UTC = datetime.timezone.utc


class ItemRuleTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def create(self, **fields):
        return main.create_new_task(schemas.TaskCreate(**fields), self.db)

    def update(self, item_id, **fields):
        return main.update_task_item(item_id, schemas.TaskUpdate(**fields), self.db)

    def xp(self):
        return progress.get_progress(self.db, ZoneInfo('UTC')).total_xp

    def test_capture_defaults_to_inbox_and_drops_fields_it_does_not_use(self):
        item = self.create(title='  Call the bank  ', area='work', when='today', due_date='2026-12-20', price=5)
        self.assertEqual((item.kind, item.title, item.area, item.when, item.due_date, item.price),
                         ('inbox', 'Call the bank', None, None, None, None))

    def test_tasks_and_projects_need_an_area(self):
        for kind in ('task', 'project'):
            with self.assertRaises(HTTPException) as error:
                self.create(title='No area', kind=kind)
            self.assertEqual((error.exception.status_code, error.exception.detail), (400, 'Choose an area'))
        task = self.create(title='Essay', kind='task', area='university')
        self.assertEqual(task.when, 'later')

    def test_inbox_item_becomes_a_task_and_keeps_its_notes(self):
        item = self.create(title='Thought', notes='Some detail')
        with self.assertRaises(HTTPException):
            self.update(item.id, kind='task')  # still needs an area
        task = self.update(item.id, kind='task', area='work', when='today')
        self.assertEqual((task.kind, task.area, task.when, task.notes), ('task', 'work', 'today', 'Some detail'))

    def test_project_status_and_completion_stay_in_step_and_pay_double(self):
        project = self.create(title='Launch site', kind='project', area='work')
        self.assertEqual((project.status, project.completed), ('active', False))
        done = self.update(project.id, status='done')
        self.assertTrue(done.completed)
        self.assertEqual(self.xp(), progress.XP_PER_COMPLETION * progress.PROJECT_COMPLETION_UNITS)
        reopened = self.update(project.id, completed=False)
        self.assertEqual((reopened.status, reopened.completed, self.xp()), ('active', False, 0))

    def test_buy_goal_and_inbox_items_never_earn_xp(self):
        buy = self.create(title='Milk', kind='buy', price=900)
        self.assertTrue(self.update(buy.id, bought=True).bought)
        goal = self.create(title='Run a marathon', kind='goal', notes='Health')
        inbox = self.create(title='Idea')
        for item in (buy, goal, inbox):
            with self.assertRaises(HTTPException):
                self.update(item.id, completed=True)
        task = self.create(title='Task', kind='task', area='work')
        with self.assertRaises(HTTPException):
            self.update(task.id, bought=True)
        self.assertEqual(self.xp(), 0)

    def test_goal_status_and_project_links(self):
        goal = self.create(title='Graduate', kind='goal')
        self.assertEqual(goal.status, 'active')
        self.assertEqual(self.update(goal.id, status='someday').status, 'someday')
        project = self.create(title='Thesis', kind='project', area='university', goal_id=goal.id)
        task = self.create(title='Write intro', kind='task', area='university', project_id=project.id)
        self.assertEqual((task.project_id, task.project_name), (project.id, 'Thesis'))
        with self.assertRaises(HTTPException):
            self.create(title='Bad link', kind='task', area='work', project_id=goal.id)

        # Removing a project or goal unlinks what pointed to it instead of deleting it.
        main.remove_task(project.id, self.db)
        self.assertIsNone(main.read_task(task.id, self.db).project_id)
        project = self.create(title='Thesis 2', kind='project', area='university', goal_id=goal.id)
        self.update(goal.id, kind='inbox')
        self.assertIsNone(main.read_task(project.id, self.db).goal_id)

    def test_completed_items_must_be_reopened_before_changing_kind(self):
        task = self.create(title='Done thing', kind='task', area='work')
        self.update(task.id, completed=True)
        with self.assertRaises(HTTPException):
            self.update(task.id, kind='inbox')

    def test_today_shows_planned_due_and_overdue_tasks_and_todays_completions(self):
        def task(title, **fields):
            return self.create(title=title, kind='task', area='work', **fields)
        planned = task('Planned', when='today')
        overdue = task('Overdue', due_date='2026-12-01')
        due = task('Due today', due_date='2026-12-10', when='later')
        task('This week', when='week')
        task('Later', due_date='2026-12-20')
        self.create(title='Inbox thought')
        finished = task('Finished')
        row = self.db.get(models.Task, finished.id)
        row.completed, row.completed_at = True, datetime.datetime(2026, 12, 10, 9, tzinfo=UTC)
        self.db.commit()
        titles = {item.title for item in items.today_items(self.db, '2026-12-10', ZoneInfo('UTC'))}
        self.assertEqual(titles, {planned.title, overdue.title, due.title, 'Finished'})


    def test_listing_items_does_not_query_once_per_item(self):
        # Production runs on a remote Postgres, where one query per item made the list take seconds.
        project = self.create(title='Big project', kind='project', area='work')
        for number in range(30):
            self.create(title=f'Step {number}', kind='task', area='work', project_id=project.id,
                        checklist=[{'title': 'one'}, {'title': 'two'}])
        self.db.expire_all()
        statements = []
        listener = lambda *args: statements.append(args[2])
        event.listen(self.engine, 'before_cursor_execute', listener)
        try:
            listed = main.read_tasks(kind=None, project_id=None, db=self.db)
        finally:
            event.remove(self.engine, 'before_cursor_execute', listener)
        self.assertEqual(len(listed), 31)
        self.assertTrue(all(item.project_name == 'Big project' for item in listed if item.kind == 'task'))
        self.assertTrue(all(len(item.checklist) == 2 for item in listed if item.kind == 'task'))
        self.assertLessEqual(len(statements), 4)


if __name__ == '__main__':
    unittest.main()
