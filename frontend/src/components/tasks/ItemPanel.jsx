import { useEffect, useRef, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import { trapDialogFocus } from '../../utils/dialog';
import { KINDS, MAX_ACTIVE_GOALS, SHOW_GOALS, STATUSES, WHEN, isShownKind, kindLabel, needsArea, projectProgress } from '../../utils/items';
import { AreaChips } from './parts';

// Every field of one item, saved as soon as it changes (text fields when they lose focus).
export default function ItemPanel({ item, items, onUpdate, onDelete, onReplace, onClose }) {
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes);
  const [price, setPrice] = useState(item.price ?? '');
  const [newStep, setNewStep] = useState('');
  const [pendingKind, setPendingKind] = useState(null); // waiting for an area
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef(null);
  const openerRef = useRef(document.activeElement);

  useEffect(() => {
    panelRef.current?.querySelector('input, textarea, button')?.focus();
    const opener = openerRef.current;
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);

  const save = async (changes) => {
    setError('');
    try {
      await onUpdate(item, changes);
      return true;
    } catch (err) {
      setError(err.message || 'Could not save. Try again.');
      return false;
    }
  };
  const saveText = (field, value, original) => {
    if (field === 'title' && !value.trim()) { setTitle(item.title); return; }
    if (value.trim() !== (original || '').trim()) save({ [field]: value });
  };
  const changeKind = (kind) => {
    if (kind === item.kind) return;
    if (needsArea(kind) && !item.area) { setPendingKind(kind); return; }
    setPendingKind(null);
    save({ kind });
  };

  const runStep = async (action) => {
    setError('');
    try {
      onReplace(await action());
    } catch (err) {
      setError(err.message || 'Could not save this step.');
    }
  };
  const addStep = (event) => {
    event.preventDefault();
    if (!newStep.trim()) return;
    runStep(() => api.createSubtask(item.id, newStep.trim())).then(() => setNewStep(''));
  };

  const projects = items.filter((other) => other.kind === 'project' && other.status !== 'done');
  const goals = items.filter((other) => other.kind === 'goal' && other.status !== 'done');
  const activeGoals = items.filter((other) => other.kind === 'goal' && other.status === 'active' && other.id !== item.id).length;
  const progress = item.kind === 'project' ? projectProgress(item, items) : null;

  return (
    <div className="item-panel-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside
        ref={panelRef}
        className="item-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`${kindLabel[item.kind]}: ${item.title}`}
        onKeyDown={(event) => { if (event.key === 'Escape') onClose(); else trapDialogFocus(event); }}
      >
        <div className="item-panel-head">
          <span className="item-panel-kind">{kindLabel[item.kind]}</span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <label className="sr-only" htmlFor="item-title">Title</label>
        <input id="item-title" className="item-panel-title" value={title} maxLength={255}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => saveText('title', title, item.title)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />

        <div className="item-field">
          <span className="item-field-label" id="kind-label">Kind</span>
          <div className="segmented" role="group" aria-labelledby="kind-label">
            {KINDS.filter((kind) => isShownKind(kind.id)).map((kind) => (
              <button key={kind.id} type="button" className={item.kind === kind.id || pendingKind === kind.id ? 'active' : ''}
                aria-pressed={item.kind === kind.id} disabled={item.completed && item.kind !== kind.id}
                onClick={() => changeKind(kind.id)}>{kind.label}</button>
            ))}
          </div>
          {item.completed && <small className="item-field-hint">Reopen it to change the kind.</small>}
          {pendingKind && (
            <div className="item-pending-area">
              <small>Choose an area for the {kindLabel[pendingKind].toLowerCase()}:</small>
              <AreaChips value={null} onChange={(area) => { setPendingKind(null); save({ kind: pendingKind, area }); }} size="small" />
            </div>
          )}
        </div>

        {needsArea(item.kind) && (
          <div className="item-field">
            <span className="item-field-label">Area</span>
            <AreaChips value={item.area} onChange={(area) => save({ area })} size="small" />
          </div>
        )}

        {item.kind === 'task' && (
          <>
            <div className="item-field">
              <span className="item-field-label" id="when-label">When</span>
              <div className="segmented" role="group" aria-labelledby="when-label">
                {WHEN.map((option) => (
                  <button key={option.id} type="button" className={item.when === option.id ? 'active' : ''}
                    aria-pressed={item.when === option.id} onClick={() => save({ when: option.id })}>{option.label}</button>
                ))}
              </div>
            </div>
            <div className="item-field-row">
              <label className="item-field">
                <span className="item-field-label">Due date</span>
                <input type="date" className="task-input-field" value={item.due_date || ''}
                  onChange={(event) => save({ due_date: event.target.value || null })} />
              </label>
              <label className="item-field">
                <span className="item-field-label">Project</span>
                <select className="task-input-field" value={item.project_id || ''}
                  onChange={(event) => save({ project_id: event.target.value ? Number(event.target.value) : null })}>
                  <option value="">No project</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
                </select>
              </label>
            </div>
          </>
        )}

        {item.kind in STATUSES && (
          <div className="item-field">
            <span className="item-field-label" id="status-label">Status</span>
            <div className="segmented" role="group" aria-labelledby="status-label">
              {STATUSES[item.kind].map((option) => (
                <button key={option.id} type="button" className={item.status === option.id ? 'active' : ''}
                  aria-pressed={item.status === option.id} onClick={() => save({ status: option.id })}>{option.label}</button>
              ))}
            </div>
            {item.kind === 'goal' && item.status !== 'active' && activeGoals >= MAX_ACTIVE_GOALS && (
              <small className="item-field-hint warn">You already have {activeGoals} active goals. Three is a good limit.</small>
            )}
          </div>
        )}

        {item.kind === 'project' && (
          <>
            {SHOW_GOALS && (
              <label className="item-field">
                <span className="item-field-label">Goal</span>
                <select className="task-input-field" value={item.goal_id || ''}
                  onChange={(event) => save({ goal_id: event.target.value ? Number(event.target.value) : null })}>
                  <option value="">No goal</option>
                  {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
              </label>
            )}
            <p className="item-field-hint">{progress.done} of {progress.total} tasks done{progress.next ? ` · next: ${progress.next.title}` : ''}</p>
          </>
        )}

        {item.kind === 'buy' && (
          <div className="item-field-row">
            <label className="item-field">
              <span className="item-field-label">Price (₸)</span>
              <input type="number" min="0" inputMode="numeric" className="task-input-field" value={price}
                onChange={(event) => setPrice(event.target.value)}
                onBlur={() => { const next = price === '' ? null : Math.max(0, Math.round(Number(price))); if (next !== item.price) save({ price: next }); }} />
            </label>
            <label className="item-check">
              <input type="checkbox" checked={item.bought} onChange={(event) => save({ bought: event.target.checked })} /> Bought
            </label>
          </div>
        )}

        <label className="item-field">
          <span className="item-field-label">{item.kind === 'goal' ? 'Why' : 'Notes'}</span>
          <textarea className="task-input-field item-notes" rows={item.kind === 'goal' ? 3 : 5} value={notes} maxLength={20000}
            placeholder={item.kind === 'goal' ? 'Why does this matter?' : 'Anything worth remembering'}
            onChange={(event) => setNotes(event.target.value)} onBlur={() => saveText('notes', notes, item.notes)} />
        </label>

        {item.kind === 'task' && (
          <div className="item-field">
            <span className="item-field-label">Checklist</span>
            <ul className="checklist">
              {item.checklist.map((step) => (
                <li key={step.id} className={step.completed ? 'done' : ''}>
                  <button type="button" className={`custom-checkbox${step.completed ? ' checked' : ''}`}
                    aria-label={`${step.completed ? 'Uncheck' : 'Check'} ${step.title}`}
                    onClick={() => runStep(() => api.updateSubtask(item.id, step.id, { completed: !step.completed }))}>
                    {step.completed && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                  </button>
                  <span>{step.title}</span>
                  <button type="button" className="icon-btn" aria-label={`Remove ${step.title}`}
                    onClick={() => runStep(() => api.deleteSubtask(item.id, step.id))}><X size={14} /></button>
                </li>
              ))}
            </ul>
            <form className="checklist-add" onSubmit={addStep}>
              <input className="task-input-field" placeholder="Add a step" value={newStep} maxLength={255}
                onChange={(event) => setNewStep(event.target.value)} aria-label="New step" />
              <button type="submit" className="icon-btn" aria-label="Add step" disabled={!newStep.trim()}><Plus size={16} /></button>
            </form>
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="item-panel-foot">
          {confirmDelete ? (
            <>
              <span>Delete “{item.title}”?{item.completed ? ' Its XP is removed too.' : ''}</span>
              <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(false)}>Cancel</button>
              <button type="button" className="btn-danger" onClick={() => onDelete(item)}>Delete</button>
            </>
          ) : (
            <button type="button" className="item-delete" onClick={() => setConfirmDelete(true)}><Trash2 size={14} aria-hidden="true" /> Delete</button>
          )}
        </div>
      </aside>
    </div>
  );
}
