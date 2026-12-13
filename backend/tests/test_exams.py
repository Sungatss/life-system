import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.app import main, migrations, schemas
from backend.app.database import Base


class ExamTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_seed_runs_once_and_deleted_disciplines_stay_deleted(self):
        migrations.seed_exam_disciplines_once(self.engine)
        disciplines = main.read_exam_disciplines(self.db)
        self.assertEqual(len(disciplines), len(migrations.STARTER_EXAM_DISCIPLINES))
        self.assertEqual(disciplines[0].name, 'Foreign Language (Professional)')
        self.assertTrue(disciplines[1].midterm_done)

        main.delete_exam_discipline(disciplines[0].id, self.db)
        migrations.seed_exam_disciplines_once(self.engine)
        with Session(self.engine) as fresh_db:
            self.assertEqual(len(main.read_exam_disciplines(fresh_db)), len(migrations.STARTER_EXAM_DISCIPLINES) - 1)

    def test_checkboxes_and_study_plan_are_saved(self):
        created = main.create_exam_discipline(schemas.ExamDisciplineCreate(name='  Statistics  '), self.db)
        self.assertEqual((created.name, created.midterm_done, created.exam_done, created.study_plan), ('Statistics', False, False, ''))

        main.update_exam_discipline(created.id, schemas.ExamDisciplineUpdate(midterm_done=True), self.db)
        main.update_exam_discipline(created.id, schemas.ExamDisciplineUpdate(study_plan='Mon: chapter 1\nTue: practice'), self.db)
        with Session(self.engine) as fresh_db:
            saved = main.read_exam_disciplines(fresh_db)[0]
            self.assertEqual((saved.midterm_done, saved.exam_done, saved.study_plan), (True, False, 'Mon: chapter 1\nTue: practice'))

        second = main.create_exam_discipline(schemas.ExamDisciplineCreate(name='Algebra'), self.db)
        self.assertEqual([d.id for d in main.read_exam_disciplines(self.db)], [created.id, second.id])

    def test_blank_and_missing_disciplines_are_rejected(self):
        for call in (
            lambda: main.create_exam_discipline(schemas.ExamDisciplineCreate(name='  '), self.db),
            lambda: main.update_exam_discipline(9, schemas.ExamDisciplineUpdate(exam_done=True), self.db),
            lambda: main.delete_exam_discipline(9, self.db),
        ):
            with self.assertRaises(HTTPException):
                call()


    def test_schedule_details_are_saved_trimmed_and_clearable(self):
        exam = main.create_exam_discipline(schemas.ExamDisciplineCreate(name='Web Programming'), self.db)
        main.update_exam_discipline(exam.id, schemas.ExamDisciplineUpdate(
            exam_date='2026-12-21', start_time='14:00', end_time='18:00', exam_format=' Essay ',
            examiner='Ustinova Tatyana', room='705, Компьютерный класс (8)', exam_notes='Bring a laptop'), self.db)
        with Session(self.engine) as fresh_db:
            saved = main.read_exam_disciplines(fresh_db)[0]
            self.assertEqual((saved.exam_date, saved.start_time, saved.end_time, saved.exam_format, saved.room),
                             ('2026-12-21', '14:00', '18:00', 'Essay', '705, Компьютерный класс (8)'))
            self.assertFalse(saved.exam_done)  # Details never change progress.

        main.update_exam_discipline(exam.id, schemas.ExamDisciplineUpdate(end_time='', room=''), self.db)
        with Session(self.engine) as fresh_db:
            saved = main.read_exam_disciplines(fresh_db)[0]
            self.assertEqual((saved.start_time, saved.end_time, saved.room, saved.examiner), ('14:00', None, '', 'Ustinova Tatyana'))

    def test_schedule_rejects_bad_dates_and_times(self):
        exam = main.create_exam_discipline(schemas.ExamDisciplineCreate(name='Pedagogy'), self.db)
        for bad in ({'exam_date': '2026-02-30'}, {'exam_date': '22.12.2026'}, {'start_time': '25:00'}):
            with self.assertRaises(ValueError):
                schemas.ExamDisciplineUpdate(**bad)
        with self.assertRaises(HTTPException) as error:
            main.update_exam_discipline(exam.id, schemas.ExamDisciplineUpdate(start_time='13:00', end_time='12:00'), self.db)
        self.assertEqual(error.exception.status_code, 400)
        with self.assertRaises(HTTPException):
            main.update_exam_discipline(exam.id, schemas.ExamDisciplineUpdate(end_time='12:00'), self.db)

    def test_schedule_columns_are_added_to_an_existing_table(self):
        engine = create_engine('sqlite:///:memory:')
        with engine.begin() as connection:
            connection.exec_driver_sql(
                "CREATE TABLE exam_disciplines (id INTEGER PRIMARY KEY, name VARCHAR(200) NOT NULL, position INTEGER NOT NULL, "
                "midterm_done BOOLEAN NOT NULL, exam_done BOOLEAN NOT NULL, study_plan TEXT NOT NULL, "
                "created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)")
            connection.exec_driver_sql(
                "INSERT INTO exam_disciplines VALUES (1, 'Kept', 0, 1, 0, 'plan', '2026-12-01', '2026-12-01')")
        migrations.add_exam_schedule_if_missing(engine)
        migrations.add_exam_schedule_if_missing(engine)  # Safe to run on every start.
        with Session(engine) as db:
            kept = main.read_exam_disciplines(db)[0]
            self.assertEqual((kept.name, kept.midterm_done, kept.study_plan, kept.exam_date, kept.room), ('Kept', True, 'plan', None, ''))
        engine.dispose()


if __name__ == '__main__':
    unittest.main()
