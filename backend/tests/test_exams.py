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


if __name__ == '__main__':
    unittest.main()
