import { useEffect, useState } from 'react';
import { getLocalDateStr } from '../utils/date';

// The device's current date, updated after midnight while the app stays open
// (checked each minute and whenever the app returns to the foreground).
export default function useLocalToday() {
  const [today, setToday] = useState(getLocalDateStr);

  useEffect(() => {
    const check = () => setToday(getLocalDateStr());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  return today;
}
