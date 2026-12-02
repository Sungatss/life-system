import datetime
import base64
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from starlette.requests import Request

from backend.app import models, reminders
from backend.app.database import Base


class ReminderTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_pending_counts_ignore_completed_tasks_and_checked_or_inactive_habits(self):
        self.db.add_all([
            models.Task(title='Due', due_date='2026-10-22'),
            models.Task(title='Overdue', due_date='2026-10-21'),
            models.Task(title='Future', due_date='2026-10-23'),
            models.Task(title='Done', due_date='2026-10-22', completed=True),
            models.Habit(name='Walk'),
            models.Habit(name='Read', logs=[models.HabitLog(date='2026-10-22', completed=True)]),
            models.Habit(name='Paused', active=False),
        ])
        self.db.commit()
        self.assertEqual(reminders.pending_counts(self.db, '2026-10-22'), (2, 1))

    def test_dispatch_respects_local_time_and_only_sends_once_per_day(self):
        self.db.add(models.ReminderSubscription(
            endpoint='https://push.example/one', p256dh='key', auth='auth',
            timezone='Asia/Almaty', hour=19, minute=0,
        ))
        self.db.add(models.Task(title='Due', due_date='2026-10-22'))
        self.db.commit()
        now = datetime.datetime(2026, 10, 22, 14, 0, tzinfo=datetime.timezone.utc)
        with patch.object(reminders, 'SessionLocal', sessionmaker(bind=self.engine)), \
             patch.object(reminders, 'vapid_config', return_value=('private', 'public', 'mailto:test@example.com')), \
             patch.object(reminders, 'webpush') as send:
            self.assertEqual(reminders.dispatch_due(now - datetime.timedelta(minutes=1)), 0)
            self.assertEqual(reminders.dispatch_due(now), 1)
            self.assertEqual(reminders.dispatch_due(now + datetime.timedelta(minutes=1)), 0)
            send.assert_called_once()

    def test_failed_delivery_retries_only_when_it_could_succeed(self):
        class PushError(Exception):
            def __init__(self, status):
                super().__init__(status)
                self.response = type('Response', (), {'status_code': status})() if status else None

        now = datetime.datetime(2026, 10, 22, 14, 0, tzinfo=datetime.timezone.utc)
        for error, expected in ((PushError(400), 'kept'), (PushError(None), 'retry'),
                                (PushError(503), 'retry'), (PushError(410), 'deleted')):
            with self.subTest(status=error.response and error.response.status_code):
                self.db.query(models.ReminderSubscription).delete()
                self.db.add(models.ReminderSubscription(
                    endpoint='https://push.example/one', p256dh='key', auth='auth',
                    timezone='Asia/Almaty', hour=19, minute=0,
                ))
                self.db.add(models.Task(title='Due', due_date='2026-10-22'))
                self.db.commit()
                with patch.object(reminders, 'SessionLocal', sessionmaker(bind=self.engine)), \
                     patch.object(reminders, 'vapid_config', return_value=('private', 'public', 'mailto:test@example.com')), \
                     patch.object(reminders, 'webpush', side_effect=error):
                    self.assertEqual(reminders.dispatch_due(now), 0)
                self.db.expire_all()
                row = self.db.query(models.ReminderSubscription).first()
                if expected == 'deleted':
                    self.assertIsNone(row)
                else:
                    self.assertEqual(row.last_sent_date, '2026-10-22' if expected == 'kept' else None)

    def test_vercel_subscription_uses_fixed_almaty_schedule(self):
        payload = reminders.SubscriptionInput(
            endpoint='https://push.example/two', p256dh='key', auth='auth',
            timezone='UTC', hour=7, minute=30,
        )
        private = base64.urlsafe_b64encode((1).to_bytes(32, 'big')).decode().rstrip('=')
        with patch.dict('os.environ', {'VERCEL': '1', 'VAPID_PRIVATE_KEY': private,
                                      'VAPID_PUBLIC_KEY': 'malformed-public-key', 'VAPID_SUBJECT': 'https://example.com',
                                      'CRON_SECRET': 'a-long-random-cron-secret'}):
            config = reminders.get_config()
            self.assertTrue(config['available'])
            self.assertEqual(len(config['public_key']), 87)
            reminders.save_subscription(payload, self.db)
        row = self.db.query(models.ReminderSubscription).one()
        self.assertEqual((row.timezone, row.hour, row.minute), ('Asia/Almaty', 19, 0))

    def test_invalid_private_key_disables_reminders(self):
        with patch.dict('os.environ', {'VAPID_PRIVATE_KEY': 'not-a-key', 'VAPID_PUBLIC_KEY': 'ignored',
                                      'VAPID_SUBJECT': 'https://example.com'}):
            self.assertFalse(reminders.get_config()['available'])
            self.assertEqual(reminders.get_config()['public_key'], '')

    def test_cron_requires_secret_and_dispatches_when_authorized(self):
        secret = 'a-long-random-cron-secret'
        def request(header):
            return Request({'type': 'http', 'method': 'GET', 'path': '/api/reminders/cron',
                            'headers': [(b'authorization', header.encode())]})
        with patch.dict('os.environ', {'CRON_SECRET': secret}), patch.object(reminders, 'dispatch_due', return_value=2) as send:
            with self.assertRaises(HTTPException) as failure:
                reminders.run_cron(request('Bearer wrong'))
            self.assertEqual(failure.exception.status_code, 401)
            self.assertEqual(reminders.run_cron(request(f'Bearer {secret}')), {'sent': 2})
            send.assert_called_once()


if __name__ == '__main__':
    unittest.main()
