import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AREAS, areaById } from '../../utils/items';
import { formatDueLabel } from '../../utils/date';

export function AreaDot({ area, withLabel = false }) {
  const meta = areaById[area];
  if (!meta) return null;
  return (
    <span className="item-area" title={meta.label}>
      <span className="item-area-dot" style={{ background: meta.color }} aria-hidden="true" />
      {withLabel ? meta.label : <span className="sr-only">{meta.label}</span>}
    </span>
  );
}

// One chip per area; `allowAll` adds an "All" chip that maps to null.
export function AreaChips({ value, onChange, allowAll = false, label = 'Area', size = 'normal' }) {
  return (
    <div className={`area-chips${size === 'small' ? ' small' : ''}`} role="group" aria-label={label}>
      {allowAll && (
        <button type="button" className={`area-chip${!value ? ' active' : ''}`} aria-pressed={!value} onClick={() => onChange(null)}>All</button>
      )}
      {AREAS.map((area) => (
        <button key={area.id} type="button" className={`area-chip${value === area.id ? ' active' : ''}`}
          aria-pressed={value === area.id} onClick={() => onChange(area.id)} style={{ '--area': area.color }}>
          <span className="item-area-dot" aria-hidden="true" />{area.label}
        </button>
      ))}
    </div>
  );
}

export function DueChip({ date, today, completed }) {
  if (!date) return null;
  const overdue = !completed && date < today;
  return <span className={`due-chip${overdue ? ' overdue' : ''}`}>{overdue ? 'Overdue · ' : ''}{formatDueLabel(date, today)}</span>;
}

export function Section({ title, count, defaultOpen = true, children, action }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="items-section">
      <div className="items-section-head">
        <button type="button" className="items-section-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          <ChevronDown size={16} className={open ? '' : 'collapsed'} aria-hidden="true" />
          {title}{count !== undefined && <span className="items-section-count">{count}</span>}
        </button>
        {action}
      </div>
      {open && children}
    </section>
  );
}
