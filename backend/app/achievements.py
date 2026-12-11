"""Badges derived from saved activity. Nothing is stored, so history counts and undoing a completion is honest."""
import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from . import models, progress, schemas


def _local_hours(db: Session, timezone: ZoneInfo) -> list[int]:
    hours = []
    for (completed_at,) in db.query(models.Task.completed_at).filter(
        models.Task.completed.is_(True), models.Task.completed_at.isnot(None), models.Task.kind.in_(models.XP_KINDS)
    ):
        stamp = completed_at if completed_at.tzinfo else completed_at.replace(tzinfo=datetime.timezone.utc)
        hours.append(stamp.astimezone(timezone).hour)
    return hours


def get_achievements(db: Session, timezone: ZoneInfo, now=None) -> schemas.AchievementsResponse:
    now = now or models.utcnow()
    today = now.astimezone(timezone).date()
    completions = progress.completion_days(db, timezone, today)
    total = sum(completions.values())
    level = total * progress.XP_PER_COMPLETION // progress.XP_PER_LEVEL + 1
    best = progress.best_streak(completions)
    goal_days = sum(1 for count in completions.values()
                    if count * progress.XP_PER_COMPLETION >= progress.DAILY_GOAL)
    habit_checks = db.query(models.HabitLog).filter(models.HabitLog.completed.is_(True)).count()
    hours = _local_hours(db, timezone)
    disciplines = db.query(models.ExamDiscipline).all()
    exams_passed = sum(1 for item in disciplines if item.exam_done)
    reviews = db.query(models.WeeklyReview).filter(
        (models.WeeklyReview.wins != "") | (models.WeeklyReview.blockers != "") | (models.WeeklyReview.next_focus != "")
    ).count()

    # (id, title, description, icon, tier, progress, target)
    badges = [
        ("first-step", "First step", "Complete your first task or habit", "footprints", "bronze", total, 1),
        ("warming-up", "Warming up", "Complete 10 tasks or habits", "sprout", "bronze", total, 10),
        ("centurion", "Centurion", "Complete 100 tasks or habits", "shield", "silver", total, 100),
        ("legend", "Legend", "Complete 500 tasks or habits", "crown", "gold", total, 500),
        ("streak-3", "On a roll", "Reach a 3-day streak", "flame", "bronze", best, 3),
        ("streak-7", "Week warrior", "Reach a 7-day streak", "flame", "silver", best, 7),
        ("streak-30", "Unstoppable", "Reach a 30-day streak", "flame", "gold", best, 30),
        ("level-5", "Rising", "Reach level 5", "zap", "bronze", level, 5),
        ("level-10", "Seasoned", "Reach level 10", "zap", "silver", level, 10),
        ("level-25", "Master", "Reach level 25", "zap", "gold", level, 25),
        ("goal-10", "Goal crusher", "Hit your daily goal on 10 days", "target", "silver", goal_days, 10),
        ("habits-50", "Creature of habit", "Check in on habits 50 times", "repeat", "silver", habit_checks, 50),
        ("early-bird", "Early bird", "Finish a task before 7 am", "sunrise", "bronze", int(any(4 <= hour < 7 for hour in hours)), 1),
        ("night-owl", "Night owl", "Finish a task after midnight", "moon", "bronze", int(any(hour < 4 for hour in hours)), 1),
        ("exam-slayer", "Exam slayer", "Pass your first exam", "swords", "silver", exams_passed, 1),
        ("scholar", "Scholar", "Pass every exam on your list", "graduation", "gold",
         exams_passed, max(len(disciplines), 1)),
        ("reflective", "Reflective", "Write 4 weekly reviews", "book", "silver", reviews, 4),
    ]
    items = [
        schemas.Achievement(id=badge_id, title=title, description=description, icon=icon, tier=tier,
                            progress=min(value, target), target=target,
                            unlocked=value >= target and (badge_id != "scholar" or bool(disciplines)))
        for badge_id, title, description, icon, tier, value, target in badges
    ]
    return schemas.AchievementsResponse(
        achievements=items,
        unlocked=sum(item.unlocked for item in items),
        total=len(items),
    )
