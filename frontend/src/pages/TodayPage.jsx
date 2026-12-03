import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api/client';
import QuickTaskInput from '../components/QuickTaskInput';
import TaskControls from '../components/TaskControls';
import TaskItem from '../components/TaskItem';
import TodayEvents from '../components/TodayEvents';
import HabitItem from '../components/HabitItem';
import ContributionGraph from '../components/ContributionGraph';
import DateNavigator from '../components/DateNavigator';
import { ListTodo, Flame, Plus } from 'lucide-react';
import useLocalToday from '../hooks/useLocalToday';
import { filterAndSortTasks, getTaskAreas } from '../utils/taskFilters';
import useTaskViewSettings from '../hooks/useTaskViewSettings';

export default function TodayPage({ onNavigateToTasks, onNavigateToHabits }) {
  const todayStr = useLocalToday();
  const [currentDateStr, setCurrentDateStr] = useState(todayStr);
  const [lastSeenToday, setLastSeenToday] = useState(todayStr);
  // After midnight, move along with the new day unless another date was chosen.
  if (todayStr !== lastSeenToday) {
    setLastSeenToday(todayStr);
    if (currentDateStr === lastSeenToday) setCurrentDateStr(todayStr);
  }
  const [todayData, setTodayData] = useState(null);
  const [contributions, setContributions] = useState(null);
  const [error, setError] = useState(null);
  const requestIdRef = useRef(0);
  const { settings, change, reset } = useTaskViewSettings('today', 'all');
  const { status, priorities, area, kind, sortBy, pinned, todayOnly } = settings;

  const loadTodayData = async () => {
    const requestId = ++requestIdRef.current;
    try {
      setError(null);
      const [data, contribData] = await Promise.all([
        api.getToday(currentDateStr),
        api.getContributions(112, currentDateStr),
      ]);
      if (requestId !== requestIdRef.current) return;
      setTodayData(data);
      setContributions(contribData);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.error('Failed to load today data:', err);
      setError('Could not load this day. Check your connection and try again.');
    }
  };

  const refreshContributions = async () => {
    try {
      const contribData = await api.getContributions(112, currentDateStr);
      setContributions(contribData);
    } catch (err) {
      console.error('Failed to refresh contributions:', err);
    }
  };

  useEffect(() => {
    loadTodayData();
    return () => { requestIdRef.current += 1; };
  }, [currentDateStr]);

  // Calendar events stay separate from tasks and progress.
  const handleSavedEvent = (saved) => {
    setTodayData((prev) => {
      if (prev?.date !== saved.date) return prev;
      const events = prev.events || [];
      return {
        ...prev,
        events: events.some((item) => item.id === saved.id)
          ? events.map((item) => item.id === saved.id ? saved : item)
          : [...events, saved],
      };
    });
  };

  const handleDeletedEvent = (eventId, date) => {
    setTodayData((prev) => prev?.date === date
      ? { ...prev, events: (prev.events || []).filter((item) => item.id !== eventId) }
      : prev);
  };

  // Task actions
  const handleAddTask = async (taskPayload) => {
    const created = await api.createTask({
      ...taskPayload,
      due_date: taskPayload.due_date || currentDateStr,
    });
    setTodayData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: [created, ...prev.tasks],
      };
    });
  };

  const handleToggleTask = async (taskId, newCompleted) => {
    // Optimistic update
    setTodayData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: newCompleted } : t)),
      };
    });
    try {
      await api.updateTask(taskId, { completed: newCompleted });
      refreshContributions();
      return true;
    } catch (err) {
      console.error('Failed to update task:', err);
      loadTodayData();
      return false;
    }
  };

  const handleUpdateTask = async (taskId, updateData) => {
    try {
      const updated = await api.updateTask(taskId, updateData);
      setTodayData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? updated : t)),
        };
      });
      loadTodayData();
    } catch (err) {
      console.error('Failed to update task:', err);
      throw err;
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await api.deleteTask(taskId);
      setTodayData((prev) => prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) } : prev);
    } catch (err) {
      console.error('Failed to delete task:', err);
      throw err;
    }
  };

  const [newHabitName, setNewHabitName] = useState('');
  const [isSubmittingHabit, setIsSubmittingHabit] = useState(false);
  const [habitError, setHabitError] = useState('');

  // Habit actions
  const handleCreateHabit = async (e) => {
    if (e) e.preventDefault();
    if (!newHabitName.trim() || isSubmittingHabit) return;

    setIsSubmittingHabit(true);
    setHabitError('');
    try {
      const created = await api.createHabit(newHabitName.trim());
      setTodayData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          habits: [...prev.habits, created],
        };
      });
      setNewHabitName('');
      refreshContributions();
    } catch (err) {
      console.error('Failed to create habit:', err);
      setHabitError('Could not add the habit. Try again.');
    } finally {
      setIsSubmittingHabit(false);
    }
  };

  const handleUpdateHabit = async (habitId, updateData) => {
    try {
      const updated = await api.updateHabit(habitId, updateData);
      setTodayData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          habits: prev.habits
            .map((h) => (h.id === habitId ? { ...h, ...updated } : h))
            .filter((h) => h.active),
        };
      });
      refreshContributions();
    } catch (err) {
      console.error('Failed to update habit:', err);
      throw err;
    }
  };

  const handleDeleteHabit = async (habitId) => {
    try {
      await api.deleteHabit(habitId);
      setTodayData((prev) => prev ? { ...prev, habits: prev.habits.filter((h) => h.id !== habitId) } : prev);
      refreshContributions();
    } catch (err) {
      console.error('Failed to delete habit:', err);
      throw err;
    }
  };

  const handleToggleHabit = async (habitId, newCompleted) => {
    // Optimistic update
    setTodayData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId ? { ...h, completed_today: newCompleted } : h
        ),
      };
    });
    try {
      await api.toggleHabit(habitId, currentDateStr, newCompleted);
      refreshContributions();
      return true;
    } catch (err) {
      console.error('Failed to toggle habit:', err);
      loadTodayData();
      return false;
    }
  };

  const hasCurrentData = todayData?.date === currentDateStr;

  if (!hasCurrentData && !error) {
    return (
      <div className="empty-state">
        <p>Loading today...</p>
      </div>
    );
  }

  if (error && !hasCurrentData) {
    return (
      <div className="empty-state" style={{ color: 'var(--danger)' }}>
        <p>{error}</p>
        <button
          className="btn-primary"
          style={{ marginTop: '12px' }}
          onClick={loadTodayData}
        >
          Retry
        </button>
      </div>
    );
  }

  const allTasks = hasCurrentData ? todayData.tasks : [];
  const tasks = todayOnly
    ? allTasks.filter((task) => task.due_date === currentDateStr)
    : allTasks;
  const events = hasCurrentData ? todayData.events || [] : [];
  const habits = hasCurrentData ? todayData.habits : [];
  const visibleTasks = filterAndSortTasks(tasks, settings);
  const taskAreas = getTaskAreas(tasks);
  const hasTaskFilters = todayOnly || status !== 'all' || priorities.length > 0 || Boolean(area) || Boolean(kind);

  const completedTasksCount = tasks.filter((t) => t.completed).length;
  const completedHabitsCount = habits.filter((h) => h.completed_today).length;

  return (
    <div className="today-page">
      {/* Date navigator */}
      <DateNavigator
        currentDateStr={currentDateStr}
        onDateChange={setCurrentDateStr}
      />

      <TodayEvents
        key={currentDateStr}
        date={currentDateStr}
        events={events}
        onSaved={handleSavedEvent}
        onDeleted={handleDeletedEvent}
      />

      {/* Tasks for the selected day */}
      <section className="cockpit-section" aria-label="Tasks for the selected day">
        <div className="section-header">
          <div className="section-title-wrap">
            <ListTodo size={16} />
            <h2 className="section-title">{currentDateStr === todayStr ? "Today's tasks" : 'Tasks for this day'}</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="section-badge">
              {completedTasksCount} / {tasks.length}
            </span>
            <button
              type="button"
              className="action-btn-subtle"
              onClick={onNavigateToTasks}
              title="Open full tasks page"
              style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              All tasks &rarr;
            </button>
          </div>
        </div>

        <QuickTaskInput
          onAddTask={handleAddTask}
          defaultDueDate={currentDateStr}
        />

        <TaskControls
          todayOnly={todayOnly}
          onTodayOnlyChange={(value) => change({ todayOnly: value })}
          todayOnlyLabel={currentDateStr === todayStr ? 'Today only' : 'Selected day only'}
          status={status}
          onStatusChange={(value) => change({ status: value })}
          priorities={priorities}
          onPrioritiesChange={(value) => change({ priorities: value })}
          area={area}
          onAreaChange={(value) => change({ area: value })}
          areas={taskAreas}
          hasUnassignedArea={tasks.some((task) => !task.category)}
          kind={kind}
          onKindChange={(value) => change({ kind: value })}
          sortBy={sortBy}
          onSortChange={(value) => change({ sortBy: value })}
          pinned={pinned}
          onPinnedChange={(value) => change({ pinned: value })}
          onReset={reset}
          visibleCount={visibleTasks.length}
          totalCount={tasks.length}
        />

        {visibleTasks.length === 0 ? (
          <div className="empty-state">
            <p>{tasks.length ? 'No tasks match these filters.' : todayOnly ? 'No tasks due on this day.' : 'No tasks for this day.'}</p>
            {tasks.length > 0 && hasTaskFilters && (
              <button type="button" className="btn-secondary" onClick={reset}>Clear filters</button>
            )}
          </div>
        ) : (
          <div className="task-list">
            {visibleTasks.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                onToggle={handleToggleTask}
                onDelete={handleDeleteTask}
                onUpdate={handleUpdateTask}
                onSubtasksChange={(updated) => setTodayData((prev) => prev ? {
                  ...prev,
                  tasks: prev.tasks.map((item) => item.id === updated.id ? updated : item),
                } : prev)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. Habits */}
      <section className="cockpit-section" aria-label="Habits section">
        <div className="section-header">
          <div className="section-title-wrap">
            <Flame size={16} />
            <h2 className="section-title">Habits</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="section-badge">
              {completedHabitsCount} / {habits.length}
            </span>
            <button
              type="button"
              className="action-btn-subtle"
              onClick={onNavigateToHabits}
              title="Open full habits page"
              style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              History &rarr;
            </button>
          </div>
        </div>

        <form className="quick-task-form" onSubmit={handleCreateHabit}>
          <input
            type="text"
            className="task-input-field"
            placeholder="New habit"
            value={newHabitName}
            onChange={(e) => setNewHabitName(e.target.value)}
            disabled={isSubmittingHabit}
            id="today-new-habit-input"
          />
          <button
            type="submit"
            className="btn-primary"
            disabled={!newHabitName.trim() || isSubmittingHabit}
            id="today-new-habit-submit-btn"
          >
            <Plus size={16} />
            <span>Add</span>
          </button>
        </form>
        {habitError && <p className="form-error" role="alert">{habitError}</p>}

        {habits.length === 0 ? (
          <div className="empty-state">
            <p>No habits configured yet.</p>
          </div>
        ) : (
          <div className="habit-list">
            {habits.map((habit) => (
              <HabitItem
                key={habit.id}
                habit={habit}
                todayDate={currentDateStr}
                onToggleToday={handleToggleHabit}
                onUpdate={handleUpdateHabit}
                onDelete={handleDeleteHabit}
                showHistory={false}
              />
            ))}
          </div>
        )}
      </section>

      {/* Task and habit activity */}
      {contributions && (
        <ContributionGraph
          contributions={contributions}
          title="Daily consistency heatmap"
        />
      )}

    </div>
  );
}
