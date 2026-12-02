import React, { useState, useEffect } from 'react';
import { api } from '../api/client';
import HabitItem from '../components/HabitItem';
import ContributionGraph from '../components/ContributionGraph';
import { Plus, Flame, CircleAlert } from 'lucide-react';
import useLocalToday from '../hooks/useLocalToday';

export default function HabitsPage() {
  const [habits, setHabits] = useState([]);
  const [contributions, setContributions] = useState(null);
  const [newHabitName, setNewHabitName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const todayStr = useLocalToday();

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [habitsData, contribData] = await Promise.all([
        api.getHabits(14, todayStr),
        api.getContributions(112, todayStr),
      ]);
      setHabits(habitsData);
      setContributions(contribData);
    } catch (err) {
      console.error('Failed to load habits data:', err);
      setError('Could not load habits. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const refreshContributions = async () => {
    try {
      const contribData = await api.getContributions(112, todayStr);
      setContributions(contribData);
    } catch (err) {
      console.error('Failed to refresh contributions:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [todayStr]);

  const handleCreateHabit = async (e) => {
    e.preventDefault();
    if (!newHabitName.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError('');
    try {
      const created = await api.createHabit(newHabitName.trim());
      setHabits((prev) => [...prev, created]);
      setNewHabitName('');
      refreshContributions();
    } catch (err) {
      console.error('Failed to create habit:', err);
      setSubmitError('Could not add the habit. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleHabitToday = async (habitId, newCompleted) => {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        const newHist = { ...(h.recent_history || {}) };
        if (newCompleted) {
          newHist[todayStr] = true;
        } else {
          delete newHist[todayStr];
        }
        return {
          ...h,
          completed_today: newCompleted,
          recent_history: newHist,
        };
      })
    );

    try {
      await api.toggleHabit(habitId, todayStr, newCompleted);
      refreshContributions();
      return true;
    } catch (err) {
      console.error('Failed to toggle habit:', err);
      loadData();
      return false;
    }
  };

  const handleUpdateHabit = async (habitId, updateData) => {
    try {
      const updated = await api.updateHabit(habitId, updateData);
      setHabits((prev) => prev.map((h) => (h.id === habitId ? updated : h)).filter((h) => h.active));
    } catch (err) {
      console.error('Failed to update habit:', err);
      throw err;
    }
  };

  const handleDeleteHabit = async (habitId) => {
    try {
      await api.deleteHabit(habitId);
      setHabits((prev) => prev.filter((h) => h.id !== habitId));
      refreshContributions();
    } catch (err) {
      console.error('Failed to delete habit:', err);
      throw err;
    }
  };

  return (
    <div className="habits-page">
      <div className="cockpit-date-banner">
        <h1 className="cockpit-title">Habits</h1>
        <p className="page-intro">Small things, done daily. Check them off and watch the streak grow.</p>
      </div>

      {/* GitHub-style Contribution Heatmap for Habits & Notes */}
      {contributions && (
        <ContributionGraph
          contributions={contributions}
          title="Habit and task consistency"
          defaultMode="habits"
        />
      )}

      <section className="cockpit-section">
        <div className="section-header">
          <div className="section-title-wrap">
            <Flame size={16} />
            <h2 className="section-title">Habit tracker</h2>
          </div>
          <span className="section-badge">14-day history</span>
        </div>

        <form className="quick-task-form" onSubmit={handleCreateHabit}>
          <input
            type="text"
            className="task-input-field"
            placeholder="New habit"
            value={newHabitName}
            onChange={(e) => setNewHabitName(e.target.value)}
            disabled={isSubmitting}
            id="new-habit-input"
          />
          <button
            type="submit"
            className="btn-primary"
            disabled={!newHabitName.trim() || isSubmitting}
            id="new-habit-submit-btn"
          >
            <Plus size={16} />
            <span>Add habit</span>
          </button>
        </form>
        {submitError && <p className="form-error" role="alert">{submitError}</p>}

        {error ? (
          <div className="empty-state error-state" role="alert">
            <CircleAlert size={24} />
            <p>{error}</p>
            <button type="button" className="btn-secondary" onClick={loadData}>Retry</button>
          </div>
        ) : loading ? (
          <div className="empty-state">
            <p>Loading habits...</p>
          </div>
        ) : habits.length === 0 ? (
          <div className="empty-state">
            <p>No habits tracked yet.</p>
          </div>
        ) : (
          <div className="habit-list">
            {habits.map((habit) => (
              <HabitItem
                key={habit.id}
                habit={habit}
                todayDate={todayStr}
                onToggleToday={handleToggleHabitToday}
                onUpdate={handleUpdateHabit}
                onDelete={handleDeleteHabit}
                daysHistory={14}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
