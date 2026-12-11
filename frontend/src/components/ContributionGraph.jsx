import React, { useRef, useState } from 'react';
import { Check, Flame, Trophy } from 'lucide-react';
import { getLocalDateStr } from '../utils/date';
import './ContributionGraph.css';

// Day labels for the left axis
const DAY_LABELS = [
  { index: 1, label: 'Mon' },
  { index: 3, label: 'Wed' },
  { index: 5, label: 'Fri' },
];

const RANGES = [{ days: 112, label: '16 weeks' }, { days: 364, label: 'Year' }];

// streak / bestStreak / range / onRangeChange are optional extras used on the profile.
export default function ContributionGraph({ contributions, title, defaultMode = 'all', streak, bestStreak, range, onRangeChange }) {
  const [mode, setMode] = useState(defaultMode); // 'all' or 'habits'
  const [hoveredDay, setHoveredDay] = useState(null); // { item, x, y }
  const containerRef = useRef(null);

  const showDay = (item, element) => {
    const box = containerRef.current?.getBoundingClientRect();
    const cell = element.getBoundingClientRect();
    if (!box) return;
    const x = Math.min(Math.max(cell.left + cell.width / 2 - box.left, 120), box.width - 120);
    setHoveredDay({ item, x, y: cell.top - box.top });
  };

  if (!contributions || !contributions.days || contributions.days.length === 0) {
    return null;
  }

  const { days, total_habits_completed, total_tasks_completed } = contributions;

  // Build a lookup map by YYYY-MM-DD
  const dayMap = {};
  days.forEach((d) => {
    dayMap[d.date] = d;
  });

  // Align dates into weeks (Sunday = 0 to Saturday = 6)
  const firstDate = new Date(days[0].date + 'T00:00:00');
  const lastDate = new Date(days[days.length - 1].date + 'T00:00:00');

  // Find start of the first week (previous Sunday)
  const startSunday = new Date(firstDate);
  startSunday.setDate(firstDate.getDate() - firstDate.getDay());

  // Find end of the last week (next Saturday)
  const endSaturday = new Date(lastDate);
  endSaturday.setDate(lastDate.getDate() + (6 - lastDate.getDay()));

  const weeks = [];
  let currentWeek = [];
  const monthLabels = []; // { colIndex: number, text: string }

  let curr = new Date(startSunday);
  let colIndex = 0;
  let lastSeenMonth = -1;

  while (curr <= endSaturday) {
    const dayOfWeek = curr.getDay(); // 0 is Sunday, 6 is Saturday
    const dateStr = getLocalDateStr(curr);
    const item = dayMap[dateStr] || null;

    // Check for month label change around the first week of a month
    const month = curr.getMonth();
    if (dayOfWeek === 0 && month !== lastSeenMonth) {
      const monthName = curr.toLocaleDateString('en-US', { month: 'short' });
      monthLabels.push({ colIndex, text: monthName });
      lastSeenMonth = month;
    }

    currentWeek.push({
      dateStr,
      item,
      inRange: Boolean(item),
      dayOfWeek,
    });

    if (dayOfWeek === 6) {
      weeks.push(currentWeek);
      currentWeek = [];
      colIndex++;
    }

    curr.setDate(curr.getDate() + 1);
  }

  // Calculate intensity level (0 to 4)
  const getIntensityLevel = (item) => {
    if (!item) return 0;

    if (mode === 'habits') {
      if (!item.habits_completed) return 0;
      const ratio = item.total_habits > 0 ? item.habits_completed / item.total_habits : 0;
      if (ratio >= 0.8) return 4;
      if (ratio >= 0.5) return 3;
      if (ratio >= 0.25) return 2;
      return 1;
    }

    // 'all' combined mode
    let score = 0;
    if (item.tasks_completed > 0) score += Math.min(item.tasks_completed, 2);
    if (item.habits_completed > 0) {
      const ratio = item.total_habits > 0 ? item.habits_completed / item.total_habits : 0;
      score += ratio >= 0.6 ? 2 : 1;
    }
    return Math.min(score, 4);
  };

  // Active days count
  const activeDaysCount = days.filter((d) => {
    if (mode === 'habits') return d.habits_completed > 0;
    return d.habits_completed > 0 || d.tasks_completed > 0;
  }).length;

  return (
    <div className="contribution-container" ref={containerRef} onMouseLeave={() => setHoveredDay(null)}>
      <div className="contribution-header">
        <div>
          <h3 className="contribution-title">{title || 'Consistency heatmap'}</h3>
          <div className="contribution-stats">
            <span>{activeDaysCount} active days</span>
            <span>&bull;</span>
          <span>{total_habits_completed} habits checked</span>
          <span>&bull;</span>
          <span>{total_tasks_completed} tasks finished</span>
          </div>
          {streak !== undefined && (
            <div className="contribution-streaks">
              <span className={streak ? 'is-active' : ''}><Flame size={14} aria-hidden="true" /> {streak} day streak</span>
              {bestStreak !== undefined && <span><Trophy size={14} aria-hidden="true" /> Best {bestStreak} days</span>}
            </div>
          )}
        </div>

        <div className="contribution-controls">
        {onRangeChange && (
          <div className="contribution-mode-selector" role="group" aria-label="Time range">
            {RANGES.map((option) => (
              <button key={option.days} type="button" className={`mode-btn ${range === option.days ? 'active' : ''}`}
                onClick={() => onRangeChange(option.days)} aria-pressed={range === option.days}>{option.label}</button>
            ))}
          </div>
        )}
        <div className="contribution-mode-selector">
          <button
            type="button"
            className={`mode-btn ${mode === 'all' ? 'active' : ''}`}
            onClick={() => setMode('all')}
            aria-pressed={mode === 'all'}
          >
            All
          </button>
          <button
            type="button"
            className={`mode-btn ${mode === 'habits' ? 'active' : ''}`}
            onClick={() => setMode('habits')}
            aria-pressed={mode === 'habits'}
          >
            Habits
          </button>
        </div>
        </div>
      </div>

      {/* Heatmap Grid Wrapper with horizontal scroll on small screens */}
      <div className="heatmap-scroll-area">
        <div className="heatmap-grid-table">
          {/* Month Labels */}
          <div className="heatmap-month-row">
            <div className="heatmap-day-label-space" />
            <div className="heatmap-months-container">
              {monthLabels.map((m, idx) => (
                <span
                  key={idx}
                  className="heatmap-month-label"
                  style={{ left: `${m.colIndex * 15}px` }}
                >
                  {m.text}
                </span>
              ))}
            </div>
          </div>

          <div className="heatmap-body">
            {/* Day Axis Labels (Mon, Wed, Fri) */}
            <div className="heatmap-day-labels">
              {DAY_LABELS.map((dl) => (
                <span
                  key={dl.index}
                  className="heatmap-day-label"
                  style={{ top: `${dl.index * 15}px` }}
                >
                  {dl.label}
                </span>
              ))}
            </div>

            {/* Weeks Columns */}
            <div className="heatmap-columns">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="heatmap-week-column" style={{ '--col': wIdx }}>
                  {week.map((day) => {
                    const level = day.inRange ? getIntensityLevel(day.item) : 0;
                    return (
                      <div
                        key={day.dateStr}
                        className={`heatmap-cell level-${level} ${!day.inRange ? 'outside-range' : ''}`}
                        onMouseEnter={(event) => day.inRange && showDay(day.item, event.currentTarget)}
                        onFocus={(event) => day.inRange && showDay(day.item, event.currentTarget)}
                        onBlur={() => setHoveredDay(null)}
                        onClick={(event) => day.inRange && showDay(day.item, event.currentTarget)}
                        onKeyDown={(event) => {
                          if (day.inRange && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            showDay(day.item, event.currentTarget);
                          }
                        }}
                        role={day.inRange ? 'button' : undefined}
                        tabIndex={day.inRange ? 0 : -1}
                        aria-label={day.inRange ? `${day.dateStr}: ${day.item.habits_completed} habits completed, ${day.item.tasks_completed} tasks finished` : undefined}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tooltip / Status Display */}
      <div className="heatmap-footer">
        <div className="heatmap-tooltip">
          Hover or tap a day to see what you did
        </div>

        <div className="heatmap-legend">
          <span>Less</span>
          <div className="heatmap-cell level-0" />
          <div className="heatmap-cell level-1" />
          <div className="heatmap-cell level-2" />
          <div className="heatmap-cell level-3" />
          <div className="heatmap-cell level-4" />
          <span>More</span>
        </div>
      </div>
      {hoveredDay && <DayCard {...hoveredDay} />}
    </div>
  );
}

function DayCard({ item, x, y }) {
  const date = new Date(`${item.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const titles = item.task_titles || [];
  const habits = item.habit_names || [];
  const hiddenTasks = item.tasks_completed - titles.length;
  const hiddenHabits = item.habits_completed - habits.length;
  const empty = !item.tasks_completed && !item.habits_completed;
  return (
    <div className="heatmap-day-card" role="status" style={{ left: x, top: y }}>
      <strong>{date}</strong>
      <span className="heatmap-day-xp">{empty ? 'Rest day' : `+${(item.tasks_completed + item.habits_completed) * 10} XP`}</span>
      {titles.map((title, index) => <span key={`t${index}`} className="heatmap-day-line"><Check size={12} aria-hidden="true" />{title}</span>)}
      {hiddenTasks > 0 && <span className="heatmap-day-more">+{hiddenTasks} more tasks</span>}
      {habits.length > 0 && <span className="heatmap-day-habits">Habits: {habits.join(', ')}{hiddenHabits > 0 ? ` +${hiddenHabits}` : ''}</span>}
    </div>
  );
}
