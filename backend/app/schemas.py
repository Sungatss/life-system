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


class InboxEntryContent(BaseModel):
    content: str = Field(..., max_length=10000)


class InboxEntryResponse(InboxEntryContent):
    id: int
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class ExamDisciplineCreate(BaseModel):
    name: str = Field(..., max_length=200)


class ExamDisciplineUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=200)
    midterm_done: Optional[bool] = None
    exam_done: Optional[bool] = None
    study_plan: Optional[str] = Field(default=None, max_length=50000)


class ExamDisciplineResponse(BaseModel):
    id: int
    name: str
    position: int
    midterm_done: bool
    exam_done: bool
    study_plan: str
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectCreate(BaseModel):
    name: str = Field(..., max_length=100)
    plan: str = Field(default="", max_length=50000)


class ProjectUpdate(BaseModel):
    name: str = Field(..., max_length=100)
    plan: str = Field(..., max_length=50000)


class ProjectResponse(ProjectCreate):
    id: int
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class GoalAreaCreate(BaseModel):
    name: str = Field(..., max_length=100)


class GoalAreaResponse(GoalAreaCreate):
    id: int
    created_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class GoalCreate(BaseModel):
    area_id: int = Field(..., ge=1)
    name: str = Field(..., max_length=100)
    plan: str = Field(default="", max_length=50000)


class GoalResponse(GoalCreate):
    id: int
    created_at: datetime.datetime
    updated_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)



# Input checks. Response models below stay lenient so older saved rows still load.
Priority = Literal["none", "low", "medium", "high"]
TaskKind = Literal["action", "long_term"]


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


class TaskBase(BaseModel):
    title: str
    description: str = ""
    priority: Optional[str] = "none"  # "none", "low", "medium", "high"
    kind: str = "action"              # "action" or "long_term"
    due_date: Optional[str] = None    # YYYY-MM-DD or None
    category: Optional[str] = None    # Optional category tag
    project_id: Optional[int] = Field(default=None, ge=1)


class TaskCreate(BaseModel):
    title: str = Field(..., max_length=255)
    description: str = Field(default="", max_length=20000)
    priority: Optional[Priority] = "none"
    kind: TaskKind = "action"
    due_date: Optional[str] = None
    category: Optional[str] = Field(default=None, max_length=100)
    project_id: Optional[int] = Field(default=None, ge=1)
    completed: Optional[bool] = False
    subtasks: List[SubtaskCreate] = Field(default_factory=list, max_length=100)

    @field_validator("due_date")
    @classmethod
    def valid_due_date(cls, value: Optional[str]) -> Optional[str]:
        return calendar_date(value)


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    description: Optional[str] = Field(default=None, max_length=20000)
    completed: Optional[bool] = None
    priority: Optional[Priority] = None
    kind: Optional[TaskKind] = None
    due_date: Optional[str] = None
    category: Optional[str] = Field(default=None, max_length=100)
    project_id: Optional[int] = Field(default=None, ge=1)

    @field_validator("due_date")
    @classmethod
    def valid_due_date(cls, value: Optional[str]) -> Optional[str]:
        return calendar_date(value)

    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("Task title cannot be empty")
        return value


class TaskResponse(TaskBase):
    id: int
    completed: bool
    created_at: datetime.datetime
    completed_at: Optional[datetime.datetime] = None
    project_name: Optional[str] = None
    subtasks: List[SubtaskResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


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
    priority: str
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
