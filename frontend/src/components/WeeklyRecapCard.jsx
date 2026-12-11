import { useState } from 'react';
import { CalendarCheck, CheckCircle2, Download, Flame, Zap } from 'lucide-react';
import './WeeklyRecapCard.css';

const verdict = (days) => days >= 7 ? 'Perfect week' : days >= 5 ? 'Strong week' : days >= 3 ? 'Steady week' : days >= 1 ? 'A start' : 'A quiet week';

function summarizeWeek(data) {
  const days = data.day_breakdown.map((day) => ({ ...day, total: day.tasks_completed + day.habits_completed }));
  const best = days.reduce((top, day) => day.total > top.total ? day : top, days[0]);
  return {
    days,
    max: Math.max(1, ...days.map((day) => day.total)),
    best: best?.total ? best : null,
    title: verdict(data.days_active),
  };
}

export default function WeeklyRecapCard({ data, isCurrentWeek }) {
  const [saving, setSaving] = useState(false);
  const { days, max, best, title } = summarizeWeek(data);

  const save = async () => {
    setSaving(true);
    try {
      const blob = await drawRecap(data, isCurrentWeek);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `lock-in-week-${data.week_year}-${data.week_number}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="recap-card" aria-label={`Week ${data.week_number} recap`}>
      <div className="recap-glow" aria-hidden="true" />
      <div className="recap-top">
        <span className="recap-kicker">{isCurrentWeek ? 'This week so far' : `Week ${data.week_number}, ${data.week_year}`}</span>
        <button type="button" className="recap-save" onClick={save} disabled={saving}>
          <Download size={14} aria-hidden="true" /> {saving ? 'Saving…' : 'Save image'}
        </button>
      </div>
      <h3 className="recap-title">{title}</h3>
      <div className="recap-hero"><Zap size={26} aria-hidden="true" /><strong>{data.xp_earned}</strong><span>XP earned</span></div>

      <div className="recap-stats">
        <div><CheckCircle2 size={16} aria-hidden="true" /><strong>{data.total_tasks_completed}</strong><span>tasks done</span></div>
        <div><Flame size={16} aria-hidden="true" /><strong>{data.habit_consistency_rate}%</strong><span>habit consistency</span></div>
        <div><CalendarCheck size={16} aria-hidden="true" /><strong>{data.days_active}/7</strong><span>active days</span></div>
      </div>

      <div className="recap-bars" aria-hidden="true">
        {days.map((day) => (
          <div key={day.date} className={`recap-bar${best && day.date === best.date ? ' is-best' : ''}`}>
            <span style={{ height: `${Math.max(6, (day.total / max) * 100)}%` }} />
            <small>{day.day_name.slice(0, 1)}</small>
          </div>
        ))}
      </div>
      <p className="recap-best">{best ? `Best day: ${best.day_name}, ${best.total} done` : 'No completions yet this week.'}</p>
    </section>
  );
}

// Draws a portrait share image (1080×1350) in the current theme's colours.
function drawRecap(data, isCurrentWeek) {
  const css = getComputedStyle(document.documentElement);
  const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const accent = color('--accent', '#c2410c');
  const surface = color('--bg-surface', '#ffffff');
  const text = color('--text-primary', '#111111');
  const muted = color('--text-secondary', '#555555');
  const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const { days, max, best, title } = summarizeWeek(data);

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = surface;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(920, 140, 420, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = accent;
  ctx.font = `700 34px ${font}`;
  ctx.fillText((isCurrentWeek ? 'THIS WEEK SO FAR' : `WEEK ${data.week_number}, ${data.week_year}`), 90, 150);
  ctx.fillStyle = text;
  ctx.font = `700 96px ${font}`;
  ctx.fillText(title, 90, 270);

  ctx.fillStyle = accent;
  ctx.font = `800 210px ${font}`;
  ctx.fillText(String(data.xp_earned), 82, 500);
  ctx.fillStyle = muted;
  ctx.font = `500 44px ${font}`;
  ctx.fillText('XP earned', 90, 570);

  const stats = [
    [String(data.total_tasks_completed), 'tasks done'],
    [`${data.habit_consistency_rate}%`, 'habit consistency'],
    [`${data.days_active}/7`, 'active days'],
  ];
  stats.forEach(([value, label], index) => {
    const x = 90 + index * 310;
    ctx.fillStyle = text;
    ctx.font = `700 72px ${font}`;
    ctx.fillText(value, x, 720);
    ctx.fillStyle = muted;
    ctx.font = `400 32px ${font}`;
    ctx.fillText(label, x, 768);
  });

  const barWidth = 96;
  const gap = (900 - barWidth * 7) / 6;
  days.forEach((day, index) => {
    const height = Math.max(16, (day.total / max) * 260);
    const x = 90 + index * (barWidth + gap);
    ctx.globalAlpha = best && day.date === best.date ? 1 : 0.55;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(x, 1130 - height, barWidth, height, 18);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = muted;
    ctx.font = `600 32px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(day.day_name.slice(0, 1), x + barWidth / 2, 1185);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = text;
  ctx.font = `500 36px ${font}`;
  ctx.fillText(best ? `Best day: ${best.day_name}, ${best.total} done` : 'Fresh start next week', 90, 1265);
  ctx.fillStyle = muted;
  ctx.font = `700 30px ${font}`;
  ctx.textAlign = 'right';
  ctx.fillText('Lock In', 990, 1265);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not draw image')), 'image/png'));
}
