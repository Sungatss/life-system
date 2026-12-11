import { useEffect, useState } from 'react';
import { api, PROGRESS_CHANGED } from '../api/client';

// Live XP, level and streak; refreshes after completions, on focus and each minute (for midnight).
export default function useProgress() {
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const refresh = async () => {
      const id = ++requestId;
      try {
        const next = await api.getProgress();
        if (active && id === requestId) setProgress(next);
      } catch { /* Keep the last known values; the next refresh can recover. */ }
    };
    refresh();
    window.addEventListener(PROGRESS_CHANGED, refresh);
    window.addEventListener('focus', refresh);
    const interval = setInterval(refresh, 60000);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener(PROGRESS_CHANGED, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return progress;
}
