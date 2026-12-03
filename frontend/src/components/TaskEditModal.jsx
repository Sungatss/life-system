import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { getLocalDateStr } from '../utils/date';
import { trapDialogFocus } from '../utils/dialog';
import { api } from '../api/client';
import { taskAreaChoices } from '../utils/taskAreas';
import { taskKind } from '../utils/taskFilters';
import TaskKindSwitch from './TaskKindSwitch';

export default function TaskEditModal({ task, isOpen, onClose, onSave, onDelete }) {
  if (!isOpen || !task) return null;

  return <TaskEditForm key={task.id} task={task} onClose={onClose} onSave={onSave} onDelete={onDelete} />;
}

function TaskEditForm({ task, onClose, onSave, onDelete }) {
  const [title, setTitle] = useState(task.title || '');
  const [description, setDescription] = useState(task.description || '');
  const [priority, setPriority] = useState(task.priority || 'none');
  const [kind, setKind] = useState(taskKind(task));
  const [dueDate, setDueDate] = useState(task.due_date || '');
  const [category, setCategory] = useState(task.category || '');
  const [projectId, setProjectId] = useState(task.project_id ? String(task.project_id) : '');
  const [projects, setProjects] = useState([]);
  const [projectsError, setProjectsError] = useState(false);
  const [completed, setCompleted] = useState(Boolean(task.completed));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.getProjects().then((data) => { if (active) setProjects(data); }).catch(() => { if (active) setProjectsError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setFormError('');
    try {
      await onSave(task.id, {
        title: title.trim(),
        description: description.trim(),
        priority,
        kind,
        due_date: dueDate || null,
        category: category.trim() || null,
        project_id: projectId ? Number(projectId) : null,
        completed,
      });
      onClose();
    } catch {
      setFormError('Could not save this task. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await onDelete(task.id);
      onClose();
    } catch {
      setFormError('Could not delete this task. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const setDueToday = () => {
    setDueDate(getLocalDateStr());
  };

  const setDueTomorrow = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setDueDate(getLocalDateStr(tomorrow));
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-task-title">
      <div className="modal-content" onClick={(e) => e.stopPropagation()} onKeyDown={trapDialogFocus}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 id="modal-task-title" className="modal-title">Edit task</h2>
          <button
            type="button"
            className="action-btn-subtle"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="edit-task-title">Task title</label>
            <input
              id="edit-task-title"
              type="text"
              className="task-input-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="edit-task-description">Description</label>
            <textarea
              id="edit-task-description"
              className="task-input-field task-description-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
            />
          </div>

          <div className="form-group">
            <span className="form-label" id="edit-task-kind">Type</span>
            <TaskKindSwitch value={kind} onChange={setKind} labelledBy="edit-task-kind" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="edit-task-priority">Priority</label>
              <select
                id="edit-task-priority"
                className="select-compact"
                style={{ width: '100%' }}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="none">None</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-task-category">Area</label>
              <select
                id="edit-task-category"
                className="select-compact"
                style={{ width: '100%' }}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">No area</option>
                {taskAreaChoices([task.category]).map((area) => <option key={area} value={area}>{area}</option>)}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="edit-task-project">Project</label>
            <select id="edit-task-project" className="select-compact" style={{ width: '100%' }} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projectId && !projects.some((project) => String(project.id) === projectId) && (
                <option value={projectId}>{task.project_name || 'Current project'}</option>
              )}
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            {projectsError && <span className="form-hint">Could not load project choices. Your current assignment is kept.</span>}
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <label className="form-label" htmlFor="edit-task-due">Due date</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="filter-pill"
                  style={{ padding: '2px 8px', fontSize: '11px' }}
                  onClick={setDueToday}
                >
                  Today
                </button>
                <button
                  type="button"
                  className="filter-pill"
                  style={{ padding: '2px 8px', fontSize: '11px' }}
                  onClick={setDueTomorrow}
                >
                  Tomorrow
                </button>
                {dueDate && (
                  <button
                    type="button"
                    className="filter-pill"
                    style={{ padding: '2px 8px', fontSize: '11px' }}
                    onClick={() => setDueDate('')}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              id="edit-task-due"
              type="date"
              className="select-compact"
              style={{ width: '100%' }}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
            <input
              id="edit-task-completed"
              type="checkbox"
              checked={completed}
              onChange={(e) => setCompleted(e.target.checked)}
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
            />
            <label htmlFor="edit-task-completed" style={{ fontSize: '13px', cursor: 'pointer', color: 'var(--text-secondary)' }}>
              Mark as completed
            </label>
          </div>

          {formError && <p className="form-error" role="alert">{formError}</p>}

          <div className="modal-actions" style={{ justifyContent: 'space-between', marginTop: '8px' }}>
            <button
              type="button"
              className={`btn-secondary ${confirmDelete ? 'priority-high' : ''}`}
              style={confirmDelete ? { color: 'var(--danger)', borderColor: 'var(--danger)' } : {}}
              onClick={handleDelete}
              disabled={busy}
            >
              <Trash2 size={13} style={{ marginRight: '4px' }} />
              {confirmDelete ? 'Click to confirm delete' : 'Delete'}
            </button>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={!title.trim() || busy}>
                Save changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
