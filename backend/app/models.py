import datetime
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.datetime.now(datetime.timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, default="Default User")
    bio = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)


class InboxEntry(Base):
    __tablename__ = "inbox_entries"

    id = Column(Integer, primary_key=True, index=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class ExamDiscipline(Base):
    __tablename__ = "exam_disciplines"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    position = Column(Integer, nullable=False, default=0)
    midterm_done = Column(Boolean, nullable=False, default=False)
    exam_done = Column(Boolean, nullable=False, default=False)
    study_plan = Column(Text, nullable=False, default="")
    # Optional schedule. Dates are local calendar dates (YYYY-MM-DD) and times local wall times (HH:MM).
    exam_date = Column(String(10), nullable=True)
    start_time = Column(String(5), nullable=True)
    end_time = Column(String(5), nullable=True)
    exam_format = Column(String(60), nullable=False, default="")
    examiner = Column(String(200), nullable=False, default="")
    room = Column(String(200), nullable=False, default="")
    exam_notes = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, unique=True)
    plan = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    tasks = relationship("Task", back_populates="project")


class GoalArea(Base):
    __tablename__ = "goal_areas"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, unique=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    goals = relationship("Goal", back_populates="area", cascade="all, delete-orphan")


class Goal(Base):
    __tablename__ = "goals"

    id = Column(Integer, primary_key=True, index=True)
    area_id = Column(Integer, ForeignKey("goal_areas.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    plan = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    area = relationship("GoalArea", back_populates="goals")


class DataMigration(Base):
    __tablename__ = "data_migrations"

    name = Column(String(100), primary_key=True)
    applied_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


# The five kinds of item on the Tasks page. Only tasks and projects can be completed and earn XP.
ITEM_KINDS = ("inbox", "task", "project", "goal", "buy")
XP_KINDS = ("task", "project")
AREAS = ("work", "university", "tomorrow_school", "personal", "money")


class Task(Base):
    """One row per item on the Tasks page; `kind` says which of the five kinds it is.

    `priority`, `category` and `project_id` are the pre-redesign fields. They are kept
    unchanged so the migration can be undone; new code reads `area`, `when_bucket` and
    `parent_id` instead.
    """
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="", nullable=False)  # notes; "why" for goals
    completed = Column(Boolean, default=False, nullable=False, index=True)
    kind = Column(String(16), default="task", server_default="task", nullable=False)
    area = Column(String(32), nullable=True, index=True)          # task and project only
    when_bucket = Column(String(8), nullable=True)                # task: today | week | later
    status = Column(String(12), nullable=True)                    # project: active|paused|done; goal: active|someday|done
    due_date = Column(String(10), nullable=True, index=True)      # YYYY-MM-DD or None
    parent_id = Column(Integer, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)  # a task's project
    goal_id = Column(Integer, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)    # a project's goal
    price = Column(Integer, nullable=True)                        # buy
    bought = Column(Boolean, default=False, server_default=text("false"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    # Pre-redesign fields, read only by the migration and the restore script.
    priority = Column(String(20), default="none", nullable=False)
    category = Column(String(100), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True)

    # Load checklists and parent projects in one batch per list, not one query per item:
    # on a remote Postgres, per-item queries made the Tasks list take many seconds.
    subtasks = relationship("Subtask", back_populates="task", cascade="all, delete-orphan", order_by="Subtask.id", lazy="selectin")
    project = relationship("Project", back_populates="tasks")
    parent = relationship("Task", remote_side=[id], foreign_keys=[parent_id], lazy="selectin")

    @property
    def project_name(self):
        return self.parent.title if self.parent else None


class CalendarEvent(Base):
    __tablename__ = "calendar_events"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    kind = Column(String(20), nullable=False, default="event")
    date = Column(String(10), nullable=False, index=True)  # Local calendar date, YYYY-MM-DD
    start_time = Column(String(5), nullable=True)  # Local wall time, HH:MM
    end_time = Column(String(5), nullable=True)
    notes = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class FinanceSettings(Base):
    __tablename__ = "finance_settings"

    id = Column(Integer, primary_key=True)
    currency = Column(String(3), nullable=False, default="KZT")
    opening_cash_minor = Column(BigInteger, nullable=False, default=0)
    opening_emergency_minor = Column(BigInteger, nullable=False, default=0)
    opening_investment_minor = Column(BigInteger, nullable=False, default=0)
    emergency_buffer_target_minor = Column(BigInteger, nullable=False, default=0)
    runway_target_months = Column(Integer, nullable=False, default=3)


class FinanceTransaction(Base):
    __tablename__ = "finance_transactions"

    id = Column(Integer, primary_key=True)
    date = Column(String(10), nullable=False, index=True)
    kind = Column(String(16), nullable=False)  # income, expense, transfer
    title = Column(String(255), nullable=False)
    amount_minor = Column(BigInteger, nullable=False)
    category = Column(String(100), nullable=False, default="")
    classification = Column(String(16), nullable=True)  # essential or optional for expenses
    account = Column(String(16), nullable=False)  # cash, emergency, investment
    transfer_to = Column(String(16), nullable=True)
    obligation_id = Column(Integer, ForeignKey("finance_obligations.id", ondelete="RESTRICT"), nullable=True, index=True)
    schedule_item_id = Column(Integer, ForeignKey("finance_schedule_items.id", ondelete="RESTRICT"), nullable=True)
    income_source_id = Column(Integer, ForeignKey("finance_income_sources.id", ondelete="RESTRICT"), nullable=True)
    income_period = Column(String(7), nullable=True)
    bill_month = Column(String(7), nullable=True)
    description = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class FinanceBudgetItem(Base):
    __tablename__ = "finance_budget_items"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    amount_minor = Column(BigInteger, nullable=False)
    classification = Column(String(16), nullable=False)  # essential or optional
    month = Column(String(7), nullable=True, index=True)
    category = Column(String(100), nullable=False, default="")
    allocation = Column(String(16), nullable=False, default="living")


class FinanceMonthPlan(Base):
    __tablename__ = "finance_month_plans"

    month = Column(String(7), primary_key=True)
    expected_income_minor = Column(BigInteger, nullable=False, default=0)


class FinanceIncomeSource(Base):
    __tablename__ = "finance_income_sources"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    amount_minor = Column(BigInteger, nullable=False)
    frequency = Column(String(16), nullable=False, default="monthly")
    expected_date = Column(String(10), nullable=True)
    arrival_note = Column(String(255), nullable=False, default="")
    active = Column(Boolean, nullable=False, default=True)


class FinanceIncomeReceipt(Base):
    """Unique receipt claim prevents two simultaneous clicks receiving one salary twice."""
    __tablename__ = "finance_income_receipts"

    source_id = Column(Integer, ForeignKey("finance_income_sources.id", ondelete="RESTRICT"), primary_key=True)
    period = Column(String(7), primary_key=True)
    transaction_id = Column(Integer, ForeignKey("finance_transactions.id", ondelete="CASCADE"), nullable=False, unique=True)


class FinanceScheduleItem(Base):
    __tablename__ = "finance_schedule_items"

    id = Column(Integer, primary_key=True)
    obligation_id = Column(Integer, ForeignKey("finance_obligations.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(100), nullable=False, default="Payment")
    amount_minor = Column(BigInteger, nullable=False)
    due_date = Column(String(10), nullable=True)


class FinancePurchasePlan(Base):
    __tablename__ = "finance_purchase_plans"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    estimated_minor = Column(BigInteger, nullable=False)
    image_url = Column(String(2048), nullable=False, default="")
    product_url = Column(String(2048), nullable=False, default="")
    notes = Column(Text, nullable=False, default="")
    target_date = Column(String(10), nullable=True)
    purchased = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class FinanceObligation(Base):
    __tablename__ = "finance_obligations"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    kind = Column(String(16), nullable=False)  # debt, tuition, other
    initial_minor = Column(BigInteger, nullable=False)
    remaining_minor = Column(BigInteger, nullable=False)
    due_date = Column(String(10), nullable=True)
    urgent = Column(Boolean, nullable=False, default=False)
    historical_paid_minor = Column(BigInteger, nullable=False, default=0)
    recurrence = Column(String(16), nullable=True)
    terms = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class FinanceWeeklyReview(Base):
    __tablename__ = "finance_weekly_reviews"

    id = Column(Integer, primary_key=True)
    week_start = Column(String(10), nullable=False, unique=True, index=True)
    wins = Column(Text, nullable=False, default="")
    spending_to_cut = Column(Text, nullable=False, default="")
    next_action = Column(Text, nullable=False, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Subtask(Base):
    __tablename__ = "subtasks"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    completed = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    task = relationship("Task", back_populates="subtasks")


class Habit(Base):
    __tablename__ = "habits"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    logs = relationship("HabitLog", back_populates="habit", cascade="all, delete-orphan")


class HabitLog(Base):
    __tablename__ = "habit_logs"

    id = Column(Integer, primary_key=True, index=True)
    habit_id = Column(Integer, ForeignKey("habits.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(String(10), nullable=False, index=True)  # Format: YYYY-MM-DD
    completed = Column(Boolean, default=True, nullable=False)

    habit = relationship("Habit", back_populates="logs")

    __table_args__ = (
        UniqueConstraint("habit_id", "date", name="uq_habit_date"),
    )


class ReminderSubscription(Base):
    __tablename__ = "reminder_subscriptions"

    id = Column(Integer, primary_key=True)
    endpoint = Column(Text, nullable=False, unique=True)
    p256dh = Column(String(255), nullable=False)
    auth = Column(String(255), nullable=False)
    timezone = Column(String(100), nullable=False)
    hour = Column(Integer, nullable=False, default=19)
    minute = Column(Integer, nullable=False, default=0)
    last_sent_date = Column(String(10), nullable=True)


class WeeklyReview(Base):
    __tablename__ = "weekly_reviews"

    id = Column(Integer, primary_key=True, index=True)
    week_start = Column(String(10), unique=True, index=True, nullable=False)  # Format: YYYY-MM-DD (Monday)
    wins = Column(Text, default="", nullable=False)
    blockers = Column(Text, default="", nullable=False)
    next_focus = Column(Text, default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class RateWindow(Base):
    """Shared rate counters for serverless instances using one database."""

    __tablename__ = "rate_windows"

    key = Column(String(120), primary_key=True)
    count = Column(Integer, nullable=False)
