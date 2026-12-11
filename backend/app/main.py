import os
import datetime
import hmac
import logging
from typing import Optional, List
from contextlib import asynccontextmanager
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import FastAPI, Depends, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload

from . import models, schemas, crud, migrations, progress, achievements, auth, finance, reminders
from .database import engine, get_db, Base


db_startup_error = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global db_startup_error
    try:
        # A single transaction prevents concurrent serverless cold starts from
        # racing to create the same PostgreSQL tables and indexes.
        with engine.begin() as connection:
            if engine.dialect.name == "postgresql":
                connection.execute(text("SELECT pg_advisory_xact_lock(98273, 1)"))
            Base.metadata.create_all(bind=connection)
            migrations.drop_daily_notes_if_present(connection)
            migrations.drop_assistant_proposals_if_present(connection)
            migrations.add_task_description_if_missing(connection)
            migrations.add_task_project_if_missing(connection)
            migrations.add_task_kind_if_missing(connection)
            migrations.add_user_bio_if_missing(connection)
            migrations.add_finance_buffer_target_if_missing(connection)
            migrations.upgrade_finance_dashboard(connection)
            migrations.seed_finance_data_once(connection)
            migrations.seed_exam_disciplines_once(connection)
            copied = migrations.copy_projects_to_goals_once(connection)
        if copied is not None:
            logging.getLogger("uvicorn.error").info(
                "Project to Goals copy: %s projects, %s new areas, %s new goals",
                *copied,
            )
        db_startup_error = None
    except Exception as e:
        db_startup_error = str(e)
        logging.getLogger("uvicorn.error").error(f"Startup DB Error: {e}")
    reminder_stop = reminders.start_scheduler() if db_startup_error is None and not os.getenv("VERCEL") else None
    yield
    if reminder_stop:
        reminder_stop.set()


app = FastAPI(
    title="Life System API",
    description="Minimalist personal productivity backend",
    version="1.0.0",
    lifespan=lifespan
)

app.include_router(finance.router)
app.include_router(reminders.router)

# CORS setup for local dev and custom domain deployment
allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
origins = [origin.strip() for origin in allowed_origins_env.split(",") if origin.strip() and origin.strip() != "*"]



@app.middleware("http")
async def require_single_user_session(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and request.method != "OPTIONS":
        max_body = 32000 if path.startswith("/api/finance/") and request.method not in ("GET", "HEAD") else None
        if max_body is not None:
            length = request.headers.get("content-length", "0")
            if not length.isdigit() or int(length) > max_body:
                return JSONResponse({"detail": "Request is too large."}, status_code=413)
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > max_body:
                    return JSONResponse({"detail": "Request is too large."}, status_code=413)
            request._body = bytes(body)
        origin = request.headers.get("origin")
        if origin:
            scheme = request.headers.get("x-forwarded-proto", request.url.scheme)
            same_origin = origin == f"{scheme}://{request.headers.get('host')}"
            if not same_origin and origin not in origins:
                return JSONResponse({"detail": "Origin is not allowed"}, status_code=403)
        if path not in ("/api/auth/login", "/api/auth/session", "/api/reminders/cron"):
            if not auth.configured():
                return JSONResponse({"detail": "Lock In login is not configured on the server."}, status_code=503)
            session = auth.read_session(request.cookies.get(auth.COOKIE_NAME))
            if session is None:
                return JSONResponse({"detail": "Sign in to Lock In first."}, status_code=401)
            if request.method not in ("GET", "HEAD"):
                csrf = request.headers.get("x-lock-in-csrf", "")
                if not hmac.compare_digest(csrf, session["csrf"]):
                    return JSONResponse({"detail": "Session check failed. Refresh and sign in again."}, status_code=403)
            request.state.session = session
    return await call_next(request)


@app.get("/api/auth/session")
def read_login_session(request: Request):
    session = auth.read_session(request.cookies.get(auth.COOKIE_NAME))
    return {"authenticated": session is not None, "configured": auth.configured(), "csrf": session["csrf"] if session else None}


@app.post("/api/auth/login")
def login(credentials: schemas.LoginRequest, request: Request, db: Session = Depends(get_db)):
    if not auth.configured():
        raise HTTPException(503, "Lock In login is not configured on the server.")
    client_ip = request.client.host if request.client else "unknown"
    auth.login_limit(client_ip, db)
    if not auth.verify_password(credentials.password):
        raise HTTPException(401, "Incorrect password.")
    auth.clear_login_limit(client_ip, db)
    token, csrf = auth.issue_session()
    response = JSONResponse({"authenticated": True, "csrf": csrf})
    response.set_cookie(
        auth.COOKIE_NAME, token, max_age=auth.SESSION_SECONDS, httponly=True,
        secure=request.headers.get("x-forwarded-proto") == "https" or request.url.hostname not in ("localhost", "127.0.0.1", "::1"),
        samesite="strict", path="/api",
    )
    return response


@app.post("/api/auth/logout")
def logout():
    response = JSONResponse({"authenticated": False})
    response.delete_cookie(auth.COOKIE_NAME, path="/api", samesite="strict")
    return response


@app.middleware("http")
async def add_no_cache_headers(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


# Registered last so it is the outermost layer: auth and size errors get CORS headers too.
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



@app.get("/api/health")
def health_check():
    global db_startup_error
    if db_startup_error:
        return {
            "status": "degraded",
            "service": "life-system-api",
            "db_status": "disconnected",
            "db_error": db_startup_error
        }
    return {
        "status": "ok",
        "service": "life-system-api",
        "db_status": "connected"
    }


def parse_timezone(timezone: str) -> ZoneInfo:
    try:
        return ZoneInfo(timezone)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status_code=400, detail="Unknown timezone") from None


@app.get("/api/achievements", response_model=schemas.AchievementsResponse)
def get_achievements(timezone: str = Query("UTC", max_length=64), db: Session = Depends(get_db)):
    return achievements.get_achievements(db, parse_timezone(timezone))


@app.get("/api/progress", response_model=schemas.ProgressResponse)
def get_progress(timezone: str = Query("UTC", max_length=64), db: Session = Depends(get_db)):
    return progress.get_progress(db, parse_timezone(timezone))


@app.get("/api/profile", response_model=schemas.ProfileResponse)
def get_profile(db: Session = Depends(get_db)):
    profile = db.query(models.User).order_by(models.User.id).first()
    if profile is None:
        profile = models.User(name="Your name", bio="")
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@app.put("/api/profile", response_model=schemas.ProfileResponse)
def update_profile(profile_in: schemas.ProfileUpdate, db: Session = Depends(get_db)):
    name = profile_in.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name cannot be empty")
    profile = get_profile(db)
    profile.name = name
    profile.bio = profile_in.bio.strip()
    db.commit()
    db.refresh(profile)
    return profile


@app.get("/api/inbox", response_model=List[schemas.InboxEntryResponse])
def read_inbox(db: Session = Depends(get_db)):
    return crud.get_inbox_entries(db)


@app.post("/api/inbox", response_model=schemas.InboxEntryResponse, status_code=status.HTTP_201_CREATED)
def create_inbox_entry(entry_in: schemas.InboxEntryContent, db: Session = Depends(get_db)):
    if not entry_in.content.strip():
        raise HTTPException(status_code=400, detail="Inbox entry cannot be empty")
    return crud.create_inbox_entry(db, entry_in.content)


@app.put("/api/inbox/{entry_id}", response_model=schemas.InboxEntryResponse)
def update_inbox_entry(entry_id: int, entry_in: schemas.InboxEntryContent, db: Session = Depends(get_db)):
    if not entry_in.content.strip():
        raise HTTPException(status_code=400, detail="Inbox entry cannot be empty")
    entry = crud.update_inbox_entry(db, entry_id, entry_in.content)
    if not entry:
        raise HTTPException(status_code=404, detail="Inbox entry not found")
    return entry


@app.delete("/api/inbox/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_inbox_entry(entry_id: int, db: Session = Depends(get_db)):
    if not crud.delete_inbox_entry(db, entry_id):
        raise HTTPException(status_code=404, detail="Inbox entry not found")
    return None


@app.get("/api/exams", response_model=List[schemas.ExamDisciplineResponse])
def read_exam_disciplines(db: Session = Depends(get_db)):
    return db.query(models.ExamDiscipline).order_by(models.ExamDiscipline.position, models.ExamDiscipline.id).all()


@app.post("/api/exams", response_model=schemas.ExamDisciplineResponse, status_code=status.HTTP_201_CREATED)
def create_exam_discipline(data: schemas.ExamDisciplineCreate, db: Session = Depends(get_db)):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Discipline name cannot be empty")
    last = db.query(models.ExamDiscipline.position).order_by(models.ExamDiscipline.position.desc()).first()
    discipline = models.ExamDiscipline(name=name, position=(last[0] + 1) if last else 0)
    db.add(discipline)
    db.commit()
    db.refresh(discipline)
    return discipline


@app.patch("/api/exams/{discipline_id}", response_model=schemas.ExamDisciplineResponse)
def update_exam_discipline(discipline_id: int, data: schemas.ExamDisciplineUpdate, db: Session = Depends(get_db)):
    discipline = db.get(models.ExamDiscipline, discipline_id)
    if not discipline:
        raise HTTPException(status_code=404, detail="Discipline not found")
    if data.name is not None:
        if not data.name.strip():
            raise HTTPException(status_code=400, detail="Discipline name cannot be empty")
        discipline.name = data.name.strip()
    if data.midterm_done is not None:
        discipline.midterm_done = data.midterm_done
    if data.exam_done is not None:
        discipline.exam_done = data.exam_done
    if data.study_plan is not None:
        discipline.study_plan = data.study_plan
    discipline.updated_at = models.utcnow()
    db.commit()
    db.refresh(discipline)
    return discipline


@app.delete("/api/exams/{discipline_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exam_discipline(discipline_id: int, db: Session = Depends(get_db)):
    discipline = db.get(models.ExamDiscipline, discipline_id)
    if not discipline:
        raise HTTPException(status_code=404, detail="Discipline not found")
    db.delete(discipline)
    db.commit()
    return None


@app.get("/api/projects", response_model=List[schemas.ProjectResponse])
def read_projects(db: Session = Depends(get_db)):
    return crud.get_projects(db)


@app.post("/api/projects", response_model=schemas.ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(project_in: schemas.ProjectCreate, db: Session = Depends(get_db)):
    if not project_in.name.strip():
        raise HTTPException(status_code=400, detail="Project name cannot be empty")
    if crud.project_name_taken(db, project_in.name):
        raise HTTPException(status_code=409, detail="A project with this name already exists")
    return crud.create_project(db, project_in)


@app.put("/api/projects/{project_id}", response_model=schemas.ProjectResponse)
def update_project(project_id: int, project_in: schemas.ProjectUpdate, db: Session = Depends(get_db)):
    project = crud.get_project(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not project_in.name.strip():
        raise HTTPException(status_code=400, detail="Project name cannot be empty")
    if crud.project_name_taken(db, project_in.name, except_id=project_id):
        raise HTTPException(status_code=409, detail="A project with this name already exists")
    return crud.update_project(db, project, project_in)


@app.delete("/api/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, db: Session = Depends(get_db)):
    project = crud.get_project(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    crud.delete_project(db, project)
    return None


@app.get("/api/goal-areas", response_model=List[schemas.GoalAreaResponse])
def read_goal_areas(db: Session = Depends(get_db)):
    return crud.get_goal_areas(db)


@app.post("/api/goal-areas", response_model=schemas.GoalAreaResponse, status_code=status.HTTP_201_CREATED)
def create_goal_area(data: schemas.GoalAreaCreate, db: Session = Depends(get_db)):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Area name cannot be empty")
    if crud.goal_area_name_taken(db, name):
        raise HTTPException(status_code=409, detail="An area with this name already exists")
    area = models.GoalArea(name=name)
    db.add(area)
    db.commit()
    db.refresh(area)
    return area


@app.put("/api/goal-areas/{area_id}", response_model=schemas.GoalAreaResponse)
def update_goal_area(area_id: int, data: schemas.GoalAreaCreate, db: Session = Depends(get_db)):
    area = db.get(models.GoalArea, area_id)
    if not area:
        raise HTTPException(status_code=404, detail="Area not found")
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Area name cannot be empty")
    if crud.goal_area_name_taken(db, name, except_id=area_id):
        raise HTTPException(status_code=409, detail="An area with this name already exists")
    area.name = name
    db.commit()
    db.refresh(area)
    return area


@app.delete("/api/goal-areas/{area_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal_area(area_id: int, db: Session = Depends(get_db)):
    area = db.get(models.GoalArea, area_id)
    if not area:
        raise HTTPException(status_code=404, detail="Area not found")
    db.delete(area)
    db.commit()
    return None


@app.get("/api/goals", response_model=List[schemas.GoalResponse])
def read_goals(db: Session = Depends(get_db)):
    return crud.get_goals(db)


@app.post("/api/goals", response_model=schemas.GoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(data: schemas.GoalCreate, db: Session = Depends(get_db)):
    if not db.get(models.GoalArea, data.area_id):
        raise HTTPException(status_code=404, detail="Area not found")
    if not data.name.strip():
        raise HTTPException(status_code=400, detail="Goal name cannot be empty")
    goal = models.Goal(area_id=data.area_id, name=data.name.strip(), plan=data.plan.strip())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal


@app.put("/api/goals/{goal_id}", response_model=schemas.GoalResponse)
def update_goal(goal_id: int, data: schemas.GoalCreate, db: Session = Depends(get_db)):
    goal = db.get(models.Goal, goal_id)
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    if not db.get(models.GoalArea, data.area_id):
        raise HTTPException(status_code=404, detail="Area not found")
    if not data.name.strip():
        raise HTTPException(status_code=400, detail="Goal name cannot be empty")
    goal.area_id = data.area_id
    goal.name = data.name.strip()
    goal.plan = data.plan.strip()
    goal.updated_at = models.utcnow()
    db.commit()
    db.refresh(goal)
    return goal


@app.delete("/api/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: int, db: Session = Depends(get_db)):
    goal = db.get(models.Goal, goal_id)
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    db.delete(goal)
    db.commit()
    return None


# Today Overview
@app.get("/api/today", response_model=schemas.TodayOverview)
def get_today_overview(
    date: Optional[datetime.date] = None,
    db: Session = Depends(get_db),
    timezone: str = Query("UTC", max_length=64),
):
    zone = parse_timezone(timezone)
    target_date = (date or datetime.datetime.now(zone).date()).isoformat()

    today_tasks = crud.get_today_tasks(db, target_date, zone)
    today_events = db.query(models.CalendarEvent).filter(
        models.CalendarEvent.date == target_date
    ).order_by(models.CalendarEvent.start_time, models.CalendarEvent.id).all()
    habits = crud.get_habits_with_history(db, active_only=True, days=7, reference_date_str=target_date)

    return schemas.TodayOverview(
        date=target_date,
        tasks=[schemas.TaskResponse.model_validate(t) for t in today_tasks],
        events=[schemas.CalendarEventResponse.model_validate(event) for event in today_events],
        habits=habits
    )


# Tasks
@app.get("/api/tasks", response_model=List[schemas.TaskResponse])
def read_tasks(
    filter: Optional[str] = Query(None, description="all, active, completed, today, overdue, high"),
    category: Optional[str] = None,
    project_id: Optional[int] = Query(None, ge=1),
    db: Session = Depends(get_db)
):
    tasks = crud.get_tasks(db, filter_type=filter, category=category, project_id=project_id)
    return [schemas.TaskResponse.model_validate(t) for t in tasks]


@app.post("/api/tasks", response_model=schemas.TaskResponse, status_code=status.HTTP_201_CREATED)
def create_new_task(task_in: schemas.TaskCreate, db: Session = Depends(get_db)):
    if not task_in.title.strip():
        raise HTTPException(status_code=400, detail="Task title cannot be empty")
    if task_in.project_id is not None and not crud.get_project(db, task_in.project_id):
        raise HTTPException(status_code=400, detail="Project not found")
    task = crud.create_task(db, task_in)
    return schemas.TaskResponse.model_validate(task)


@app.get("/api/tasks/{task_id}", response_model=schemas.TaskResponse)
def read_task(task_id: int, db: Session = Depends(get_db)):
    task = crud.get_task(db, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return schemas.TaskResponse.model_validate(task)


@app.put("/api/tasks/{task_id}", response_model=schemas.TaskResponse)
def update_task_item(task_id: int, task_in: schemas.TaskUpdate, db: Session = Depends(get_db)):
    if task_in.project_id is not None and not crud.get_project(db, task_in.project_id):
        raise HTTPException(status_code=400, detail="Project not found")
    task = crud.update_task(db, task_id, task_in)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return schemas.TaskResponse.model_validate(task)


@app.delete("/api/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_task(task_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_task(db, task_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Task not found")
    return None


# Calendar events are independent of tasks. Task deadlines are read from the
# existing due_date field, so adding the calendar never rewrites saved tasks.
@app.get("/api/calendar", response_model=schemas.CalendarFeed)
def read_calendar(
    start: datetime.date,
    end: datetime.date,
    db: Session = Depends(get_db),
):
    if end < start or (end - start).days > 41:
        raise HTTPException(400, "Choose a calendar range of 1 to 42 days.")
    first, last = start.isoformat(), end.isoformat()
    events = db.query(models.CalendarEvent).filter(
        models.CalendarEvent.date.between(first, last)
    ).order_by(models.CalendarEvent.date, models.CalendarEvent.start_time, models.CalendarEvent.id).all()
    tasks = db.query(models.Task).options(joinedload(models.Task.project)).filter(
        models.Task.due_date.between(first, last)
    ).order_by(models.Task.due_date, models.Task.id).all()
    return {"events": events, "tasks": tasks}


@app.post("/api/calendar/events", response_model=schemas.CalendarEventResponse, status_code=status.HTTP_201_CREATED)
def create_calendar_event(payload: schemas.CalendarEventInput, db: Session = Depends(get_db)):
    event = models.CalendarEvent(**payload.model_dump(mode="json"))
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@app.put("/api/calendar/events/{event_id}", response_model=schemas.CalendarEventResponse)
def update_calendar_event(event_id: int, payload: schemas.CalendarEventInput, db: Session = Depends(get_db)):
    event = db.get(models.CalendarEvent, event_id)
    if event is None:
        raise HTTPException(404, "Calendar item not found")
    for name, value in payload.model_dump(mode="json").items():
        setattr(event, name, value)
    db.commit()
    db.refresh(event)
    return event


@app.delete("/api/calendar/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_calendar_event(event_id: int, db: Session = Depends(get_db)):
    event = db.get(models.CalendarEvent, event_id)
    if event is None:
        raise HTTPException(404, "Calendar item not found")
    db.delete(event)
    db.commit()
    return None


@app.post("/api/tasks/{task_id}/subtasks", response_model=schemas.TaskResponse, status_code=status.HTTP_201_CREATED)
def create_new_subtask(task_id: int, subtask_in: schemas.SubtaskCreate, db: Session = Depends(get_db)):
    if not subtask_in.title.strip():
        raise HTTPException(status_code=400, detail="Step title cannot be empty")
    task = crud.create_subtask(db, task_id, subtask_in.title)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return schemas.TaskResponse.model_validate(task)


@app.put("/api/tasks/{task_id}/subtasks/{subtask_id}", response_model=schemas.TaskResponse)
def update_subtask_item(task_id: int, subtask_id: int, subtask_in: schemas.SubtaskUpdate, db: Session = Depends(get_db)):
    if subtask_in.title is not None and not subtask_in.title.strip():
        raise HTTPException(status_code=400, detail="Step title cannot be empty")
    task = crud.update_subtask(db, task_id, subtask_id, subtask_in)
    if not task:
        raise HTTPException(status_code=404, detail="Step not found")
    return schemas.TaskResponse.model_validate(task)


@app.delete("/api/tasks/{task_id}/subtasks/{subtask_id}", response_model=schemas.TaskResponse)
def remove_subtask(task_id: int, subtask_id: int, db: Session = Depends(get_db)):
    task = crud.delete_subtask(db, task_id, subtask_id)
    if not task:
        raise HTTPException(status_code=404, detail="Step not found")
    return schemas.TaskResponse.model_validate(task)


# Habits
@app.get("/api/habits", response_model=List[schemas.HabitItemResponse])
def read_habits(
    days: int = Query(14, ge=1, le=60),
    active_only: bool = True,
    date: Optional[datetime.date] = None,
    db: Session = Depends(get_db)
):
    return crud.get_habits_with_history(db, active_only=active_only, days=days,
                                        reference_date_str=date.isoformat() if date else None)


@app.post("/api/habits", response_model=schemas.HabitItemResponse, status_code=status.HTTP_201_CREATED)
def create_new_habit(habit_in: schemas.HabitCreate, db: Session = Depends(get_db)):
    if not habit_in.name.strip():
        raise HTTPException(status_code=400, detail="Habit name cannot be empty")
    habit = crud.create_habit(db, habit_in)
    return schemas.HabitItemResponse(
        id=habit.id,
        name=habit.name,
        active=habit.active,
        created_at=habit.created_at,
        completed_today=False,
        recent_history={}
    )


@app.put("/api/habits/{habit_id}", response_model=schemas.HabitItemResponse)
def update_habit_item(habit_id: int, habit_in: schemas.HabitUpdate, db: Session = Depends(get_db)):
    habit = crud.update_habit(db, habit_id, habit_in)
    if not habit:
        raise HTTPException(status_code=404, detail="Habit not found")
    history_list = crud.get_habits_with_history(db, active_only=False, days=14)
    item = next((h for h in history_list if h.id == habit.id), None)
    if item:
        return item
    return schemas.HabitItemResponse(
        id=habit.id,
        name=habit.name,
        active=habit.active,
        created_at=habit.created_at,
        completed_today=False,
        recent_history={}
    )


@app.delete("/api/habits/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_habit(habit_id: int, db: Session = Depends(get_db)):
    deleted = crud.delete_habit(db, habit_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Habit not found")
    return None


@app.post("/api/habits/{habit_id}/toggle")
def toggle_habit(
    habit_id: int,
    toggle_req: schemas.HabitToggleRequest,
    db: Session = Depends(get_db)
):
    habit = crud.get_habit(db, habit_id)
    if not habit:
        raise HTTPException(status_code=404, detail="Habit not found")
    new_status = crud.toggle_habit_log(db, habit_id, toggle_req.date.isoformat(), toggle_req.completed)
    return {
        "habit_id": habit_id,
        "date": toggle_req.date.isoformat(),
        "completed": new_status
    }


# Contributions / Consistency Heatmap
@app.get("/api/contributions", response_model=schemas.ContributionsResponse)
def get_contributions(
    days: int = Query(112, ge=14, le=365),
    date: Optional[datetime.date] = None,
    timezone: str = Query("UTC", max_length=64),
    db: Session = Depends(get_db)
):
    return crud.get_contributions_history(db, days=days, reference_date_str=date.isoformat() if date else None,
                                          timezone=parse_timezone(timezone))


# Weekly Review & Analytics Cockpit
@app.get("/api/reviews/weekly", response_model=schemas.WeeklyCockpitResponse)
def get_weekly_review_cockpit(
    date: Optional[datetime.date] = None,
    today: Optional[datetime.date] = None,
    timezone: str = Query("UTC", max_length=64),
    db: Session = Depends(get_db)
):
    zone = parse_timezone(timezone)
    return crud.get_weekly_cockpit(
        db, reference_date_str=date.isoformat() if date else None,
        today_str=today.isoformat() if today else None, timezone=zone,
    )


@app.put("/api/reviews/weekly", response_model=schemas.WeeklyReviewResponse)
def save_weekly_review(
    week_start: datetime.date = Query(..., description="Monday of the week (YYYY-MM-DD)"),
    review_in: schemas.WeeklyReviewUpdate = ...,
    db: Session = Depends(get_db)
):
    if week_start.weekday() != 0:
        raise HTTPException(status_code=400, detail="Choose the Monday of the review week.")
    review = crud.upsert_weekly_review(db, week_start_str=week_start.isoformat(), review_in=review_in)
    return schemas.WeeklyReviewResponse.model_validate(review)



# Frontend static files integration (Single-container / custom domain deployment)
frontend_dist_env = os.getenv("FRONTEND_DIST")
if frontend_dist_env and os.path.isdir(frontend_dist_env):
    frontend_dist = frontend_dist_env
else:
    frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
    if not os.path.isdir(frontend_dist) and os.path.isdir("/frontend/dist"):
        frontend_dist = "/frontend/dist"

def resolve_frontend_file(dist_root: str, requested: str) -> Optional[str]:
    """Return a file inside dist_root, or None. Rejects '..', absolute paths and outward symlinks."""
    root = os.path.realpath(dist_root)
    target = os.path.realpath(os.path.join(root, requested))
    if os.path.commonpath([root, target]) != root or not os.path.isfile(target):
        return None
    return target


if os.path.isdir(frontend_dist):
    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    async def serve_spa(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="API route not found")
        target_file = resolve_frontend_file(frontend_dist, full_path)
        if target_file:
            return FileResponse(target_file)
        index_file = os.path.join(frontend_dist, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Page not found")
