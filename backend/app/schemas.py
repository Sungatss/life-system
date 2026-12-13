import datetime
import re
from typing import Optional, List, Dict, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class LoginRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=1024)


class ProfileUpdate(BaseModel):
    name: str = Field(..., max_length=100)
    bio: str = Field(default="", max_length=1000)


class ProfileResponse(ProfileUpdate):
    id: int
    created_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class ExamDisciplineCreate(BaseModel):
    name: str = Field(..., max_length=200)


EXAM_SCHEDULE_FIELDS = {"exam_date", "start_time", "end_time", "exam_format", "examiner", "room", "exam_notes"}


class ExamDisciplineUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=200)
    midterm_done: Optional[bool] = None
    exam_done: Optional[bool] = None
    study_plan: Optional[str] = Field(default=None, max_length=50000)
    # Schedule fields: send "" (or null) to clear one.
    exam_date: Optional[str] = Field(default=None, pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    start_time: Optional[str] = Field(default=None, pattern=r"^(([01][0-9]|2[0-3]):[0-5][0-9])?$")
    end_time: Optional[str] = Field(default=None, pattern=r"^(([01][0-9]|2[0-3]):[0-5][0-9])?$")
    exam_format: Optional[str] = Field(default=None, max_length=60)
    examiner: Optional[str] = Field(default=None, max_length=200)
    room: Optional[str] = Field(default=None, max_length=200)
    exam_notes: Optional[str] = Field(default=None, max_length=5000)

    @field_validator("exam_date")
    @classmethod
    def real_exam_date(cls, value):
        if value:
            datetime.date.fromisoformat(value)
        return value


class ExamDisciplineResponse(BaseModel):
    id: int
    name: str
    position: int
    midterm_done: bool
    exam_done: bool
    study_plan: str
    exam_date: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    exam_format: str = ""
    examiner: str = ""
    room: str = ""
    exam_notes: str = ""
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


# Input checks. Response models below stay lenient so older saved rows still load.
ItemKind = Literal["inbox", "task", "project", "goal", "buy"]
Area = Literal["work", "university", "tomorrow_school", "personal", "money"]
When = Literal["today", "week", "later"]
ItemStatus = Literal["active", "paused", "someday", "done"]


DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def calendar_date(value: Optional[str]) -> Optional[str]:
    """Accept YYYY-MM-DD or empty (no date); reject anything else."""
    if not value:
        return value
    try:
        if DATE_PATTERN.match(value):
            return datetime.date.fromisoformat(value).isoformat()
    except ValueError:
        pass
    raise ValueError("Use a real date in YYYY-MM-DD format")


# Task Schemas
class SubtaskCreate(BaseModel):
    title: str = Field(..., max_length=255)


class SubtaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    completed: Optional[bool] = None


class SubtaskResponse(BaseModel):
    id: int
    task_id: int
    title: str
    completed: bool

    model_config = ConfigDict(from_attributes=True)


class TaskCreate(BaseModel):
    """Any item on the Tasks page. Fields that do not belong to the kind are cleared on save."""
    title: str = Field(..., max_length=255)
    kind: ItemKind = "inbox"
    notes: str = Field(default="", max_length=20000)
    area: Optional[Area] = None
    when: Optional[When] = None
    due_date: Optional[str] = None
    project_id: Optional[int] = Field(default=None, ge=1)
    goal_id: Optional[int] = Field(default=None, ge=1)
    status: Optional[ItemStatus] = None
    price: Optional[int] = Field(default=None, ge=0, le=10**12)
    completed: Optional[bool] = False
    checklist: List[SubtaskCreate] = Field(default_factory=list, max_length=100)

    @field_validator("due_date")
    @classmethod
    def valid_due_date(cls, value: Optional[str]) -> Optional[str]:
        return calendar_date(value)


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    kind: Optional[ItemKind] = None
    notes: Optional[str] = Field(default=None, max_length=20000)
    area: Optional[Area] = None
    when: Optional[When] = None
    due_date: Optional[str] = None
    project_id: Optional[int] = Field(default=None, ge=1)
    goal_id: Optional[int] = Field(default=None, ge=1)
    status: Optional[ItemStatus] = None
    price: Optional[int] = Field(default=None, ge=0, le=10**12)
    completed: Optional[bool] = None
    bought: Optional[bool] = None

    @field_validator("due_date")
    @classmethod
    def valid_due_date(cls, value: Optional[str]) -> Optional[str]:
        return calendar_date(value)

    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("Title cannot be empty")
        return value


class TaskResponse(BaseModel):
    id: int
    kind: str
    title: str
    notes: str = ""
    area: Optional[str] = None
    when: Optional[str] = None
    due_date: Optional[str] = None
    project_id: Optional[int] = None
    project_name: Optional[str] = None
    goal_id: Optional[int] = None
    status: Optional[str] = None
    price: Optional[int] = None
    bought: bool = False
    completed: bool
    created_at: datetime.datetime
    completed_at: Optional[datetime.datetime] = None
    checklist: List[SubtaskResponse] = Field(default_factory=list)

    @classmethod
    def of(cls, task) -> "TaskResponse":
        return cls(
            id=task.id, kind=task.kind, title=task.title, notes=task.description or "",
            area=task.area, when=task.when_bucket, due_date=task.due_date,
            project_id=task.parent_id, project_name=task.project_name, goal_id=task.goal_id,
            status=task.status, price=task.price, bought=bool(task.bought), completed=task.completed,
            created_at=task.created_at, completed_at=task.completed_at,
            checklist=[SubtaskResponse.model_validate(step) for step in task.subtasks],
        )


class TasksMigrationNotice(BaseModel):
    migrated: bool
    inbox_count: int


class CalendarEventInput(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    kind: Literal["event", "deadline"] = "event"
    date: datetime.date
    start_time: Optional[str] = Field(default=None, pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    end_time: Optional[str] = Field(default=None, pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    notes: str = Field(default="", max_length=5000)

    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value: str) -> str:
        title = value.strip()
        if not title:
            raise ValueError("Title cannot be empty")
        return title

    @model_validator(mode="after")
    def valid_times(self):
        if self.end_time and not self.start_time:
            raise ValueError("End time needs a start time")
        if self.kind == "event" and self.start_time and not self.end_time:
            raise ValueError("Timed events need an end time")
        if self.kind == "deadline" and self.end_time:
            raise ValueError("Deadlines have one due time")
        if self.end_time and self.end_time <= self.start_time:
            raise ValueError("End time must be after start time")
        return self


class CalendarEventResponse(CalendarEventInput):
    id: int
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class CalendarTaskResponse(BaseModel):
    id: int
    title: str
    due_date: str
    completed: bool
    area: Optional[str] = None
    project_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class CalendarFeed(BaseModel):
    events: List[CalendarEventResponse]
    tasks: List[CalendarTaskResponse]


# Habit Schemas
class HabitBase(BaseModel):
    name: str
    active: Optional[bool] = True


class HabitCreate(BaseModel):
    name: str = Field(..., max_length=255)


class HabitUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("Habit name cannot be empty")
        return value


class HabitLogResponse(BaseModel):
    id: int
    habit_id: int
    date: str
    completed: bool

    model_config = ConfigDict(from_attributes=True)


class HabitItemResponse(BaseModel):
    id: int
    name: str
    active: bool
    created_at: datetime.datetime
    completed_today: bool = False
    recent_history: Dict[str, bool] = {}  # date -> completed

    model_config = ConfigDict(from_attributes=True)


class HabitToggleRequest(BaseModel):
    date: datetime.date
    completed: Optional[bool] = None  # None for toggle


# Today Overview
class ProgressResponse(BaseModel):
    date: str
    total_xp: int
    today_xp: int
    daily_goal: int
    streak: int
    best_streak: int = 0
    level: int
    xp_to_next_level: int


class TodayOverview(BaseModel):
    date: str
    tasks: List[TaskResponse] = []
    events: List[CalendarEventResponse] = Field(default_factory=list)
    habits: List[HabitItemResponse] = []


# GitHub-style Contribution Tracker Schemas
class Achievement(BaseModel):
    id: str
    title: str
    description: str
    icon: str
    tier: Literal["bronze", "silver", "gold"]
    progress: int
    target: int
    unlocked: bool


class AchievementsResponse(BaseModel):
    achievements: List[Achievement]
    unlocked: int
    total: int


class ContributionDay(BaseModel):
    date: str
    habits_completed: int = 0
    total_habits: int = 0
    tasks_completed: int = 0
    xp: int = 0
    task_titles: List[str] = []
    habit_names: List[str] = []


class ContributionsResponse(BaseModel):
    start_date: str
    end_date: str
    days: List[ContributionDay]
    total_habits_completed: int
    total_tasks_completed: int


# Weekly Review & Analytics Schemas
class WeeklyReviewUpdate(BaseModel):
    wins: Optional[str] = Field(default="", max_length=20000)
    blockers: Optional[str] = Field(default="", max_length=20000)
    next_focus: Optional[str] = Field(default="", max_length=20000)


class WeeklyReviewResponse(BaseModel):
    id: int
    week_start: str
    wins: str
    blockers: str
    next_focus: str
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class WeeklyDayStat(BaseModel):
    date: str
    day_name: str
    tasks_completed: int
    habits_completed: int
    total_habits: int
    has_activity: bool


class WeeklyCockpitResponse(BaseModel):
    week_start: str
    week_end: str
    week_number: int
    week_year: int
    tasks_planned: int
    planned_tasks_completed: int
    task_completion_rate: int
    total_tasks_completed: int
    total_habits_completed: int
    total_habits_possible: int
    habit_consistency_rate: int
    days_active: int
    projects_moved_forward: int
    xp_earned: int
    day_breakdown: List[WeeklyDayStat]
    review: Optional[WeeklyReviewResponse] = None
