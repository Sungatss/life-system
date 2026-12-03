import React, { useId } from 'react';
import { Mountain, Zap } from 'lucide-react';
import { TASK_KINDS } from '../utils/taskFilters';

const ICONS = { action: Zap, long_term: Mountain };

// Two-way choice between a one-action task and long-term work, built from
// radio inputs so arrow keys and screen readers work as for any radio group.
export default function TaskKindSwitch({ value, onChange, disabled = false, labelledBy }) {
  const name = useId();
  return (
    <div className="task-kind-switch" role="radiogroup" aria-label={labelledBy ? undefined : 'Task type'} aria-labelledby={labelledBy}>
      {TASK_KINDS.map(({ value: kind, label, hint }) => {
        const Icon = ICONS[kind];
        return (
          <label key={kind} className={`task-kind-option${value === kind ? ' selected' : ''}`} title={hint}>
            <input type="radio" name={name} value={kind} checked={value === kind}
              onChange={() => onChange(kind)} disabled={disabled} />
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </label>
        );
      })}
    </div>
  );
}
