import datetime
import unittest
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.app import achievements, crud, models, progress
from backend.app.database import Base

UTC = datetime.timezone.utc
NOW = datetime.datetime(2026, 10, 10, 12, tzinfo=UTC)


class AchievementTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def badges(self, zone='UTC'):
        self.db.commit()
        result = achievements.get_achievements(self.db, ZoneInfo(zone), NOW)
        return {item.id: item for item in result.achievements}, result

    def task(self, day, hour=9, title='Example'):
        self.db.add(models.Task(title=title, completed=True,
                                completed_at=datetime.datetime(2026, 10, day, hour, tzinfo=UTC)))

    def test_nothing_is_unlocked_without_activity(self):
        badges, result = self.badges()
        self.assertEqual(result.unlocked, 0)
        self.assertEqual(result.total, len(badges))
        self.assertFalse(badges['scholar'].unlocked)  # An empty exam list is not "every exam passed".

    def test_history_unlocks_badges_and_tracks_progress(self):
        for day in (1, 2, 3, 4, 7):
            self.task(day)
        self.task(9, hour=5)   # early bird
        self.task(10, hour=1)  # night owl
        badges, result = self.badges()
        self.assertTrue(badges['first-step'].unlocked)
        self.assertTrue(badges['streak-3'].unlocked)
        self.assertFalse(badges['streak-7'].unlocked)
        self.assertEqual((badges['streak-7'].progress, badges['streak-7'].target), (4, 7))
        self.assertEqual(badges['warming-up'].progress, 7)
        self.assertTrue(badges['early-bird'].unlocked)
        self.assertTrue(badges['night-owl'].unlocked)
        self.assertEqual(result.unlocked, sum(item.unlocked for item in badges.values()))

    def test_night_owl_follows_local_time(self):
        self.task(9, hour=20)  # 01:00 next day in Almaty
        self.assertFalse(self.badges()[0]['night-owl'].unlocked)
        self.assertTrue(self.badges('Asia/Almaty')[0]['night-owl'].unlocked)

    def test_exam_badges(self):
        self.db.add_all([models.ExamDiscipline(name='A', exam_done=True), models.ExamDiscipline(name='B')])
        badges, _ = self.badges()
        self.assertTrue(badges['exam-slayer'].unlocked)
        self.assertFalse(badges['scholar'].unlocked)
        self.assertEqual((badges['scholar'].progress, badges['scholar'].target), (1, 2))

    def test_best_streak_survives_a_broken_streak(self):
        for day in (1, 2, 3, 4, 5, 8):
            self.task(day)
        self.db.commit()
        result = progress.get_progress(self.db, ZoneInfo('UTC'), NOW)
        self.assertEqual((result.streak, result.best_streak), (0, 5))

    def test_heatmap_days_name_what_was_done(self):
        self.task(10, title='Write essay')
        habit = models.Habit(name='Walk')
        habit.logs = [models.HabitLog(date='2026-10-10', completed=True)]
        self.db.add(habit)
        self.db.commit()
        history = crud.get_contributions_history(self.db, days=14, reference_date_str='2026-10-10')
        today = history.days[-1]
        self.assertEqual((today.task_titles, today.habit_names), (['Write essay'], ['Walk']))


if __name__ == '__main__':
    unittest.main()
