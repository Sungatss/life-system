import { useEffect, useRef, useState } from 'react';
import {
  Award, BookOpen, Crown, Flame, Footprints, GraduationCap, Lock, Moon, Repeat, Shield, Sprout, Sunrise, Swords, Target, X, Zap,
} from 'lucide-react';
import { api, PROGRESS_CHANGED } from '../api/client';
import { playRewardSound } from '../utils/rewardSound';
import './Achievements.css';

const icons = {
  footprints: Footprints, sprout: Sprout, shield: Shield, crown: Crown, flame: Flame, zap: Zap, target: Target,
  repeat: Repeat, sunrise: Sunrise, moon: Moon, swords: Swords, graduation: GraduationCap, book: BookOpen,
};
const SEEN_KEY = 'life-system-achievements-seen';

export function AchievementIcon({ name, size = 22 }) {
  const Icon = icons[name] || Award;
  return <Icon size={size} aria-hidden="true" />;
}

export function AchievementWall({ data }) {
  if (!data) return null;
  const percent = Math.round((data.unlocked / data.total) * 100);
  // Unlocked first, then the locked badges closest to done.
  const sorted = [...data.achievements].sort((a, b) =>
    Number(b.unlocked) - Number(a.unlocked) || (b.progress / b.target) - (a.progress / a.target));

  return (
    <section className="achievement-wall" aria-labelledby="achievement-wall-heading">
      <div className="achievement-wall-header">
        <div>
          <h3 id="achievement-wall-heading">Achievements</h3>
          <p>{data.unlocked} of {data.total} unlocked</p>
        </div>
        <div className="achievement-wall-total" role="progressbar" aria-label="Achievements unlocked" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.unlocked}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </div>
      <ul className="achievement-grid">
        {sorted.map((item) => (
          <li key={item.id} className={`achievement-tile tier-${item.tier}${item.unlocked ? ' unlocked' : ' locked'}`}>
            <span className="achievement-medal">
              <AchievementIcon name={item.icon} />
              {!item.unlocked && <span className="achievement-lock"><Lock size={11} aria-hidden="true" /></span>}
            </span>
            <strong>{item.title}</strong>
            <span className="achievement-description">{item.description}</span>
            {item.unlocked ? (
              <span className="achievement-tier">{item.tier}</span>
            ) : (
              <span className="achievement-progress" aria-label={`${item.progress} of ${item.target}`}>
                <span className="achievement-progress-bar"><span style={{ width: `${(item.progress / item.target) * 100}%` }} /></span>
                <small>{item.progress} / {item.target}</small>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Watches for badges that become unlocked and announces them one at a time.
export function AchievementToast({ soundEnabled }) {
  const [current, setCurrent] = useState(null);
  const queueRef = useRef([]);
  const soundRef = useRef(soundEnabled);

  useEffect(() => { soundRef.current = soundEnabled; }, [soundEnabled]);

  useEffect(() => {
    let active = true;
    let showing = false;
    let timer;

    const showNext = () => {
      const next = queueRef.current.shift();
      if (!next || !active) { showing = false; setCurrent(null); return; }
      showing = true;
      setCurrent(next);
      if (soundRef.current) playRewardSound('level');
      timer = setTimeout(showNext, 4200);
    };

    // The first visit on a device records current badges quietly; later checks announce new ones.
    const check = async () => {
      try {
        const data = await api.getAchievements();
        if (!active) return;
        const unlocked = data.achievements.filter((item) => item.unlocked);
        const stored = localStorage.getItem(SEEN_KEY);
        const seen = new Set(stored ? JSON.parse(stored) : unlocked.map((item) => item.id));
        const fresh = stored ? unlocked.filter((item) => !seen.has(item.id)) : [];
        localStorage.setItem(SEEN_KEY, JSON.stringify(unlocked.map((item) => item.id)));
        if (fresh.length) {
          queueRef.current.push(...fresh);
          // Let the XP toast play first.
          if (!showing) { showing = true; timer = setTimeout(showNext, 900); }
        }
      } catch { /* Badges are a bonus; a failed check is retried on the next change. */ }
    };

    check();
    window.addEventListener(PROGRESS_CHANGED, check);
    window.addEventListener('focus', check);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener(PROGRESS_CHANGED, check);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (!current) return null;
  return (
    <div className="achievement-toast-layer">
      <div key={current.id} className={`achievement-toast tier-${current.tier}`} role="status" aria-atomic="true">
        <span className="achievement-medal"><AchievementIcon name={current.icon} size={24} /></span>
        <span className="achievement-toast-copy">
          <small>Achievement unlocked</small>
          <strong>{current.title}</strong>
          <span>{current.description}</span>
        </span>
        <button type="button" className="achievement-toast-close" aria-label="Dismiss" onClick={() => setCurrent(null)}><X size={15} /></button>
      </div>
    </div>
  );
}
