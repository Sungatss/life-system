import { useEffect, useRef, useState } from 'react';

// Canvas: an editorial design-studio theme. The page is a clean white artboard; this
// component adds the tool chrome around it: a pixel ruler along the bottom edge with a
// marker that follows the pointer, the viewport size, and a live clock.
// The pause setting freezes the header art (via the cv-paused class on <html>).

function useViewport() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const update = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function CanvasBackground({ paused }) {
  const { width, height } = useViewport();
  const now = useClock();
  const rulerRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle('cv-paused', Boolean(paused));
    return () => document.documentElement.classList.remove('cv-paused');
  }, [paused]);

  // Move the marker directly, once per frame, so pointer tracking never re-renders React.
  useEffect(() => {
    let frame = 0;
    let x = 0;
    const draw = () => {
      frame = 0;
      const ruler = rulerRef.current;
      const marker = markerRef.current;
      if (!ruler || !marker) return;
      const local = x - ruler.getBoundingClientRect().left;
      marker.style.transform = `translateX(${local}px)`;
      marker.dataset.x = String(Math.max(0, Math.round(local)));
      marker.classList.toggle('is-visible', local >= 0);
    };
    const onMove = (event) => {
      if (event.pointerType === 'touch') return;
      x = event.clientX;
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const onLeave = () => markerRef.current?.classList.remove('is-visible');
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const labels = Array.from({ length: Math.ceil(width / 100) + 1 }, (_, index) => index * 100);
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div className="cv-ruler" ref={rulerRef} aria-hidden="true">
      <div className="cv-ruler-ticks">
        {labels.map((value) => <span key={value} style={{ left: value }}>{value}</span>)}
      </div>
      <div className="cv-ruler-marker" ref={markerRef} data-x="0" />
      <div className="cv-ruler-meta">
        <span className="cv-chip">{width} × {height}</span>
        <span className="cv-chip cv-clock">{time}</span>
      </div>
    </div>
  );
}
