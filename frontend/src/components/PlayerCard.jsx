import { Flame } from 'lucide-react';
import useProgress from '../hooks/useProgress';
import './PlayerCard.css';

// Profile button styled as a game HUD: level ring, XP bar and streak, visible on every page.
export default function PlayerCard({ active, onNavigate }) {
  const progress = useProgress();
  const levelPercent = progress ? 100 - progress.xp_to_next_level : 0;
  const streakAtRisk = progress && progress.streak > 0 && progress.today_xp === 0;
  const streakText = progress
    ? streakAtRisk ? `${progress.streak}-day streak, complete something today to keep it` : `${progress.streak}-day streak`
    : '';
  const label = progress
    ? `Profile. Level ${progress.level}, ${progress.xp_to_next_level} XP to next level, ${streakText}`
    : 'Profile';

  return (
    <button
      type="button"
      className={`sidebar-link sidebar-profile sidebar-player${active ? ' active' : ''}`}
      onClick={onNavigate}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={label}
      id="nav-profile-btn"
    >
      <span className="player-avatar" aria-hidden="true">
        <svg className="player-ring" viewBox="0 0 44 44">
          <circle className="player-ring-track" cx="22" cy="22" r="20" />
          <circle
            key={progress?.total_xp}
            className="player-ring-fill"
            cx="22" cy="22" r="20"
            pathLength="100"
            style={{ strokeDasharray: `${levelPercent} 100` }}
          />
        </svg>
        <img src="/profile-avatar.png" alt="" width="30" height="30" />
        {progress && <span className="player-level-badge">{progress.level}</span>}
      </span>
      <span className="sidebar-label player-info">
        <span className="player-title">
          {progress ? `Level ${progress.level}` : 'Your profile'}
          {progress && (
            <span className={`player-streak${progress.streak ? ' is-active' : ''}${streakAtRisk ? ' at-risk' : ''}`}>
              <Flame size={13} aria-hidden="true" />{progress.streak}
            </span>
          )}
        </span>
        {progress ? (
          <>
            <span className="player-xp-bar"><span key={progress.total_xp} style={{ width: `${levelPercent}%` }} /></span>
            <span className="player-meta">{streakAtRisk ? 'Streak at risk today' : `${progress.xp_to_next_level} XP to level ${progress.level + 1}`}</span>
          </>
        ) : <span className="player-meta">Progress & weekly review</span>}
      </span>
    </button>
  );
}
