import { useState } from 'react';
import { ArrowRight, Check, Trash2 } from 'lucide-react';
import { useCompletionFlash } from '../useCompletionFlash';
import { WHEN, isShownKind, kindLabel } from '../../utils/items';
import { AreaChips, AreaDot, DueChip } from './parts';

const checkable = (item) => item.kind === 'task' || item.kind === 'project' || item.kind === 'buy';
const isDone = (item) => (item.kind === 'buy' ? item.bought : item.completed);

export default function ItemRow({ item, today, onToggle, onOpen, onConvert, onDelete, showKind = false, showProject = true }) {
  const [flash, triggerFlash] = useCompletionFlash();
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState(null); // 'task' | 'project' while picking an area
  const [area, setArea] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = isDone(item);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await onToggle(item, !done);
      if (ok && !done) triggerFlash();
    } finally {
      setBusy(false);
    }
  };

  const convert = async (payload) => {
    setBusy(true);
    try {
      await onConvert(item, payload);
    } finally {
      setBusy(false);
    }
  };

  const pickArea = (next) => {
    setArea(next);
    if (converting === 'project') convert({ kind: 'project', area: next });
  };

  return (
    <li className={`item-row kind-${item.kind}${done ? ' done' : ''}${flash ? ' completion-flash' : ''}`}>
      <div className="item-row-main">
        {checkable(item) ? (
          <button type="button" className={`custom-checkbox${done ? ' checked' : ''}`} onClick={toggle} disabled={busy}
            aria-label={`${done ? 'Mark not done' : item.kind === 'buy' ? 'Mark bought' : 'Complete'}: ${item.title}`}>
            {done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
          </button>
        ) : <span className={`item-kind-mark ${item.kind}`} aria-hidden="true" />}
        <button type="button" className="item-row-open" onClick={() => onOpen(item)}>
          <span className="item-title">{item.title}</span>
          <span className="item-meta">
            {showKind && <span className="item-kind-label">{kindLabel[item.kind]}</span>}
            <AreaDot area={item.area} />
            <DueChip date={item.due_date} today={today} completed={item.completed} />
            {item.kind === 'buy' && item.price ? <span className="item-price">{item.price.toLocaleString()} ₸</span> : null}
            {showProject && item.project_name && <span className="item-project">{item.project_name}</span>}
          </span>
        </button>
      </div>

      {onConvert && (
        <div className="inbox-actions">
          {converting ? (
            <div className="inbox-convert" role="group" aria-label={`Move to ${converting}`}>
              <AreaChips value={area} onChange={pickArea} size="small" label={`Area for the ${converting}`} />
              {converting === 'task' && area && (
                <div className="when-chips" role="group" aria-label="When">
                  {WHEN.map((option) => (
                    <button key={option.id} type="button" className="kind-chip" disabled={busy}
                      onClick={() => convert({ kind: 'task', area, when: option.id })}>{option.label}</button>
                  ))}
                </div>
              )}
              <button type="button" className="inbox-action-btn" onClick={() => { setConverting(null); setArea(null); }}>Cancel</button>
            </div>
          ) : confirmDelete ? (
            <>
              <button type="button" className="inbox-action-btn danger" disabled={busy} onClick={() => onDelete(item)}>Confirm delete</button>
              <button type="button" className="inbox-action-btn" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </>
          ) : (
            <>
              {['task', 'project'].map((kind) => (
                <button key={kind} type="button" className="inbox-action-btn" disabled={busy} onClick={() => setConverting(kind)}>
                  <ArrowRight size={12} aria-hidden="true" />{kindLabel[kind]}
                </button>
              ))}
              {['goal', 'buy'].filter(isShownKind).map((kind) => (
                <button key={kind} type="button" className="inbox-action-btn" disabled={busy} onClick={() => convert({ kind })}>
                  <ArrowRight size={12} aria-hidden="true" />{kindLabel[kind]}
                </button>
              ))}
              <button type="button" className="inbox-action-btn" aria-label={`Delete ${item.title}`} onClick={() => setConfirmDelete(true)}>
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
