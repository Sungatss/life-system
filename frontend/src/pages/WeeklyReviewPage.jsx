import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api/client';
import { getLocalDateStr, addDays, formatFriendlyDate } from '../utils/date';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  CheckCircle2,
  Flame,
  Activity,
  BookOpen,
  Sparkles,
  Target,
  AlertCircle,
  Trophy,
  Save,
  Check,
} from 'lucide-react';
import { renderSafeMarkdown } from '../utils/markdown';
import WeeklyRecapCard from '../components/WeeklyRecapCard';

export default function WeeklyReviewPage() {
  const todayStr = getLocalDateStr();
  const [referenceDate, setReferenceDate] = useState(todayStr);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Reflection form state
  const [wins, setWins] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextFocus, setNextFocus] = useState('');
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'unsaved'
  const [activePreview, setActivePreview] = useState(false);

  const saveTimerRef = useRef(null);
  const draftRef = useRef({ wins: '', blockers: '', next_focus: '' });
  const dirtyRef = useRef(false);
  const weekRef = useRef(null);
  const flushRef = useRef(() => {});
  const loadIdRef = useRef(0);

  // Fetch cockpit data
  const loadCockpit = async (date) => {
    const loadId = ++loadIdRef.current;
    try {
      setLoading(true);
      setError(null);
      setData(null);
      const res = await api.getWeeklyCockpit(date, getLocalDateStr());
      if (loadId !== loadIdRef.current) return;
      setData(res);
      weekRef.current = res.week_start;

      // Load saved reflection if available
      const draft = {
        wins: res.review?.wins || '',
        blockers: res.review?.blockers || '',
        next_focus: res.review?.next_focus || '',
      };
      draftRef.current = draft;
      dirtyRef.current = false;
      if (res.review) {
        setWins(draft.wins);
        setBlockers(draft.blockers);
        setNextFocus(draft.next_focus);
      } else {
        setWins('');
        setBlockers('');
        setNextFocus('');
      }
      setSaveStatus('saved');
    } catch (err) {
      if (loadId !== loadIdRef.current) return;
      console.error('Failed to load weekly review cockpit:', err);
      setError('Could not load weekly review. Check your connection.');
    } finally {
      if (loadId === loadIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadCockpit(referenceDate);
  }, [referenceDate]);

  // Handle reflection changes with auto-save
  const handleFieldChange = (field, setter) => (e) => {
    setter(e.target.value);
    draftRef.current = { ...draftRef.current, [field]: e.target.value };
    dirtyRef.current = true;
    setSaveStatus('unsaved');

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      triggerSave(weekRef.current, { ...draftRef.current });
    }, 1200);
  };

  const triggerSave = async (weekStart = weekRef.current, draft = { ...draftRef.current }, background = false) => {
    if (!weekStart) return;
    if (weekRef.current === weekStart) dirtyRef.current = false;
    try {
      if (!background) setSaveStatus('saving');
      const updated = await api.saveWeeklyReview(weekStart, draft);
      setData((prev) => (prev?.week_start === weekStart ? { ...prev, review: updated } : prev));
      if (!background && weekRef.current === weekStart && !dirtyRef.current) setSaveStatus('saved');
    } catch (err) {
      console.error('Failed to save weekly review:', err);
      if (weekRef.current === weekStart) {
        dirtyRef.current = true;
        setSaveStatus('unsaved');
      }
    }
  };

  const flushPendingSave = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (dirtyRef.current && weekRef.current) {
      triggerSave(weekRef.current, { ...draftRef.current }, true);
    }
  };
  useEffect(() => {
    flushRef.current = flushPendingSave;
  });

  useEffect(() => () => flushRef.current(), []);

  const handleManualSave = (e) => {
    e.preventDefault();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    triggerSave(weekRef.current, { ...draftRef.current });
  };

  // Week navigation
  const handlePrevWeek = () => {
    flushPendingSave();
    weekRef.current = null;
    setReferenceDate((prev) => addDays(prev, -7));
  };

  const handleNextWeek = () => {
    flushPendingSave();
    weekRef.current = null;
    setReferenceDate((prev) => addDays(prev, 7));
  };

  const handleCurrentWeek = () => {
    flushPendingSave();
    weekRef.current = null;
    setReferenceDate(todayStr);
  };

  const isCurrentWeek = data?.week_start && data?.week_end && todayStr >= data.week_start && todayStr <= data.week_end;

  // Render markdown helper
  const renderMarkdown = (content) => {
    if (!content.trim()) return '<p class="preview-empty">No reflection written yet.</p>';
    return renderSafeMarkdown(content);
  };

  return (
    <div className="weekly-review-page">
      {/* 1. Header with Week Navigator */}
      <section className="cockpit-section review-nav-section" aria-label="Week navigation">
        <div className="review-nav-container">
          <div className="review-nav-left">
            <h2 className="review-title">Weekly review</h2>
            {data && <p className="review-subtitle">Week {data.week_number}, {data.week_year}</p>}
          </div>

          <div className="review-nav-controls">
            <button
              type="button"
              className="action-btn-subtle"
              onClick={handlePrevWeek}
              title="Previous Week"
              id="weekly-prev-btn"
            >
              <ChevronLeft size={16} />
              <span>Prev Week</span>
            </button>

            {!isCurrentWeek && (
              <button
                type="button"
                className="btn-today-pill"
                onClick={handleCurrentWeek}
                title="Jump to current week"
                id="weekly-current-btn"
              >
                Current Week
              </button>
            )}

            <button
              type="button"
              className="action-btn-subtle"
              onClick={handleNextWeek}
              title="Next Week"
              id="weekly-next-btn"
            >
              <span>Next Week</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {data && (
          <div className="review-week-range-bar">
            <div className="week-range-badge">
              <Calendar size={14} />
              <span>
                {formatFriendlyDate(data.week_start)} — {formatFriendlyDate(data.week_end)}
              </span>
            </div>
            {isCurrentWeek && <span className="active-week-indicator">Current week</span>}
          </div>
        )}
      </section>

      {data && <WeeklyRecapCard data={data} isCurrentWeek={isCurrentWeek} />}

      {loading && !data && (
        <div className="empty-state">
          <p>Loading week…</p>
        </div>
      )}

      {error && !data && (
        <div className="empty-state" style={{ color: 'var(--danger)' }}>
          <p>{error}</p>
          <button className="btn-primary" style={{ marginTop: '12px' }} onClick={() => loadCockpit(referenceDate)}>
            Retry
          </button>
        </div>
      )}

      {data && (
        <>
          <section className="weekly-kpi-grid" aria-label="Weekly statistics">
            <div className="weekly-kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-label">TASKS</span>
                <div className="kpi-icon-wrap" style={{ background: 'var(--success-subtle)', color: 'var(--success)' }}>
                  <CheckCircle2 size={18} />
                </div>
              </div>
              <div className="kpi-number">{data.planned_tasks_completed}<span className="kpi-sub-total"> / {data.tasks_planned}</span></div>
              <p className="kpi-caption">{data.tasks_planned ? `${data.task_completion_rate}% of planned tasks completed` : 'No tasks due this week'}</p>
            </div>

            <div className="weekly-kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-label">HABIT CONSISTENCY</span>
                <div className="kpi-icon-wrap" style={{ background: 'var(--warning-subtle)', color: 'var(--warning)' }}>
                  <Flame size={18} />
                </div>
              </div>
              <div className="kpi-number">{data.total_habits_possible ? `${data.habit_consistency_rate}%` : '—'}</div>
              <p className="kpi-caption">{data.total_habits_possible ? `${data.total_habits_completed} of ${data.total_habits_possible} possible check-ins` : 'No tracked habit days'}</p>
            </div>

            <div className="weekly-kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-label">PROJECTS MOVED FORWARD</span>
                <div className="kpi-icon-wrap" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                  <Target size={18} />
                </div>
              </div>
              <div className="kpi-number">{data.projects_moved_forward}</div>
              <p className="kpi-caption">Projects with a task finished this week</p>
            </div>

            <div className="weekly-kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-label">DAYS ACTIVE</span>
                <div className="kpi-icon-wrap" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                  <Activity size={18} />
                </div>
              </div>
              <div className="kpi-number">
                {data.days_active} <span className="kpi-sub-total">/ 7</span>
              </div>
              <p className="kpi-caption">Days with a task or habit completed</p>
            </div>

            <div className="weekly-kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-label">XP EARNED</span>
                <div className="kpi-icon-wrap" style={{ background: 'var(--warning-subtle)', color: 'var(--warning)' }}>
                  <Sparkles size={18} />
                </div>
              </div>
              <div className="kpi-number">{data.xp_earned}</div>
              <p className="kpi-caption">From this week’s task and habit completions</p>
            </div>
          </section>

          {/* 3. 7-Day Day-by-Day Performance Breakdown */}
          <section className="cockpit-section" aria-label="Day by day breakdown">
            <div className="section-header">
              <div className="section-title-wrap">
                <Calendar size={16} />
                <h2 className="section-title">This week</h2>
              </div>
              <span className="section-badge">Mon – Sun</span>
            </div>

            <div className="weekly-days-grid">
              {data.day_breakdown.map((day) => {
                const isToday = day.date === todayStr;
                const habitPct = day.total_habits > 0 ? Math.round((day.habits_completed / day.total_habits) * 100) : 0;
                const isComplete = day.has_activity;

                return (
                  <div
                    key={day.date}
                    className={`weekly-day-card ${isToday ? 'current-day' : ''} ${isComplete ? 'active-day' : ''}`}
                  >
                    <div className="day-card-header">
                      <span className="day-name">{day.day_name}</span>
                      <span className="day-date">{formatFriendlyDate(day.date)}</span>
                    </div>

                    <div className="day-card-metrics">
                      <div className="day-metric-row">
                        <span className="day-metric-label">Tasks:</span>
                        <span className="day-metric-value">
                          {day.tasks_completed > 0 ? (
                            <strong style={{ color: 'var(--success)' }}>{day.tasks_completed}</strong>
                          ) : (
                            <span className="text-dim">0</span>
                          )}
                        </span>
                      </div>

                      <div className="day-metric-row">
                        <span className="day-metric-label">Habits:</span>
                        <span className="day-metric-value">
                          {day.total_habits > 0 ? (
                            <span>
                              {day.habits_completed}/{day.total_habits} ({habitPct}%)
                            </span>
                          ) : (
                            <span className="text-dim">—</span>
                          )}
                        </span>
                      </div>

                    </div>

                    {/* Progress strip indicator */}
                    <div className="day-progress-bar">
                      <div
                        className="day-progress-fill"
                        style={{
                          width: `${Math.max(habitPct, day.tasks_completed > 0 ? 50 : 0)}%`,
                          backgroundColor: habitPct === 100 ? 'var(--success)' : habitPct > 0 ? 'var(--accent)' : 'transparent',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Sunday Reflection Journal */}
          <section className="cockpit-section reflection-section" aria-label="Weekly reflection journal">
            <div className="section-header">
              <div className="section-title-wrap">
                <Sparkles size={16} style={{ color: 'var(--warning)' }} />
                <h2 className="section-title">Weekly reflection</h2>
              </div>
              <div className="section-header-actions">
                <button
                  type="button"
                  className={`btn-review-preview ${activePreview ? 'active' : ''}`}
                  onClick={() => setActivePreview((prev) => !prev)}
                  title="Toggle Markdown Preview"
                >
                  <BookOpen size={13} />
                  <span>{activePreview ? 'Edit Prompts' : 'Preview'}</span>
                </button>

                <div className="save-status-indicator">
                  {saveStatus === 'saving' && <span className="status-saving">Saving...</span>}
                  {saveStatus === 'saved' && (
                    <span className="status-saved">
                      <Check size={12} /> Saved
                    </span>
                  )}
                  {saveStatus === 'unsaved' && <span className="status-unsaved">Unsaved changes</span>}
                </div>

                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleManualSave}
                  style={{ padding: '6px 12px', fontSize: '13px' }}
                  id="save-weekly-review-btn"
                >
                  <Save size={14} />
                  <span>Save</span>
                </button>
              </div>
            </div>

            {activePreview ? (
              <div className="reflection-preview-container">
                <div className="preview-block">
                  <h3 className="preview-title">
                    <Trophy size={16} color="var(--success)" /> Wins
                  </h3>
                  <div
                    className="markdown-body preview-content"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(wins) }}
                  />
                </div>

                <div className="preview-block">
                  <h3 className="preview-title">
                    <AlertCircle size={16} color="var(--danger)" /> Challenges
                  </h3>
                  <div
                    className="markdown-body preview-content"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(blockers) }}
                  />
                </div>

                <div className="preview-block">
                  <h3 className="preview-title">
                    <Target size={16} color="var(--accent)" /> Next focus
                  </h3>
                  <div
                    className="markdown-body preview-content"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(nextFocus) }}
                  />
                </div>
              </div>
            ) : (
              <div className="reflection-prompts-container">
                {/* Prompt 1 */}
                <div className="reflection-prompt-card">
                  <div className="prompt-header">
                    <div className="prompt-badge win-badge">
                      <Trophy size={14} />
                      <span>Wins</span>
                    </div>
                  </div>
                  <textarea
                    className="reflection-textarea"
                    aria-label="Wins"
                    value={wins}
                    onChange={handleFieldChange('wins', setWins)}
                    rows={4}
                    id="weekly-wins-input"
                  />
                </div>

                {/* Prompt 2 */}
                <div className="reflection-prompt-card">
                  <div className="prompt-header">
                    <div className="prompt-badge blocker-badge">
                      <AlertCircle size={14} />
                      <span>Challenges</span>
                    </div>
                  </div>
                  <textarea
                    className="reflection-textarea"
                    aria-label="Challenges"
                    value={blockers}
                    onChange={handleFieldChange('blockers', setBlockers)}
                    rows={4}
                    id="weekly-blockers-input"
                  />
                </div>

                {/* Prompt 3 */}
                <div className="reflection-prompt-card highlight-focus">
                  <div className="prompt-header">
                    <div className="prompt-badge focus-badge">
                      <Target size={14} />
                      <span>Next focus</span>
                    </div>
                  </div>
                  <textarea
                    className="reflection-textarea focus-textarea"
                    aria-label="Next focus"
                    value={nextFocus}
                    onChange={handleFieldChange('next_focus', setNextFocus)}
                    rows={3}
                    id="weekly-focus-input"
                  />
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
