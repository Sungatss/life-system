import React, { useState } from 'react';
import { Plus, AlignLeft, ChevronDown } from 'lucide-react';
import { TASK_AREAS } from '../utils/taskAreas';
import TaskKindSwitch from './TaskKindSwitch';

export default function QuickTaskInput({ onAddTask, defaultDueDate = null, projectId = null }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stepsText, setStepsText] = useState('');
  const [showDetails, setShowDetails] = useState(true);
  const [priority, setPriority] = useState('none');
  const [kind, setKind] = useState('action');
  const [category, setCategory] = useState('');
  const [dueDate, setDueDate] = useState(defaultDueDate || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!title.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError('');
    try {
      await onAddTask({
        title: title.trim(),
        description: description.trim(),
        subtasks: stepsText.split('\n').map((line) => line.trim()).filter(Boolean).map((stepTitle) => ({ title: stepTitle })),
        priority: priority !== 'none' ? priority : 'none',
        kind,
        due_date: dueDate || null,
        category: category.trim() || null,
        project_id: projectId,
        completed: false,
      });
      setTitle('');
      setDescription('');
      setStepsText('');
      setCategory('');
      setPriority('none');
      setKind('action');
      if (!defaultDueDate) {
        setDueDate('');
      }
    } catch (err) {
      console.error('Error creating task:', err);
      setSubmitError('Could not add the task. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="quick-task-form task-capture-form" onSubmit={handleSubmit}>
      <input
        type="text"
        className="task-input-field"
        placeholder="New task"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={isSubmitting}
        id="quick-task-input"
      />

      <div className="quick-options">
        <TaskKindSwitch value={kind} onChange={setKind} disabled={isSubmitting} />

        <select
          className="select-compact"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          title="Priority"
          aria-label="Priority"
        >
          <option value="none">Priority: None</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>

        <input
          type="date"
          className="select-compact"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          title="Due date"
          aria-label="Due date"
        />

        <button
          type="submit"
          className="btn-primary"
          disabled={!title.trim() || isSubmitting}
          id="quick-task-submit-btn"
        >
          <Plus size={16} />
          <span>Add</span>
        </button>
      </div>

      <button
        type="button"
        className="task-details-toggle"
        onClick={() => setShowDetails((open) => !open)}
        aria-expanded={showDetails}
      >
        <AlignLeft size={14} />
        {showDetails ? 'Hide details' : 'Details'}
        <ChevronDown size={13} className={showDetails ? 'rotated' : ''} />
      </button>

      {showDetails && (
        <div className="task-details-fields">
          <textarea
            className="task-input-field task-description-input"
            placeholder="Description"
            aria-label="Task description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            rows={2}
          />
          <select
            className="select-compact"
            aria-label="Task area"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={isSubmitting}
          >
            <option value="">Area: None</option>
            {TASK_AREAS.map((area) => <option key={area} value={area}>{area}</option>)}
          </select>
          <textarea
            className="task-input-field task-description-input task-steps-input"
            placeholder="Steps, one per line"
            aria-label="Task steps, one per line"
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
            disabled={isSubmitting}
            rows={3}
          />
        </div>
      )}
      {submitError && <p className="form-error" role="alert">{submitError}</p>}
    </form>
  );
}
