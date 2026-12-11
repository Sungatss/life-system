import { useState } from 'react';
import { ArrowLeft, FolderKanban, Pencil, Plus, Target } from 'lucide-react';
import { AREAS, areaById, projectProgress } from '../../utils/items';
import ItemRow from './ItemRow';
import { AreaDot, Section } from './parts';

function ProgressBar({ done, total }) {
  return (
    <div className="project-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done} aria-label={`${done} of ${total} tasks done`}>
      <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

function ProjectCard({ project, items, onSelect }) {
  const { done, total, next } = projectProgress(project, items);
  const goal = items.find((item) => item.id === project.goal_id);
  return (
    <button type="button" className={`project-card status-${project.status}`} onClick={() => onSelect(project.id)}>
      <span className="project-card-title"><AreaDot area={project.area} />{project.title}</span>
      <ProgressBar done={done} total={total} />
      <span className="project-card-count">{done} / {total} tasks</span>
      <span className="project-card-next">{next ? `Next: ${next.title}` : total ? 'All tasks done' : 'No tasks yet'}</span>
      {goal && <span className="project-card-goal"><Target size={12} aria-hidden="true" />{goal.title}</span>}
    </button>
  );
}

function ProjectView({ project, items, rowProps, onBack, onCreate }) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const tasks = items.filter((item) => item.kind === 'task' && item.project_id === project.id);
  const open = tasks.filter((item) => !item.completed);
  const done = tasks.filter((item) => item.completed);
  const goal = items.find((item) => item.id === project.goal_id);

  const add = async (event) => {
    event.preventDefault();
    if (!title.trim()) return;
    setError('');
    try {
      await onCreate({ kind: 'task', title: title.trim(), area: project.area, project_id: project.id, when: 'later' });
      setTitle('');
    } catch (err) {
      setError(err.message || 'Could not add this task.');
    }
  };

  return (
    <div className="project-view">
      <div className="project-view-head">
        <button type="button" className="inbox-action-btn" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> All projects</button>
        <button type="button" className="inbox-action-btn" onClick={() => rowProps.onOpen(project)}><Pencil size={13} aria-hidden="true" /> Edit project</button>
      </div>
      <h3 className="project-view-title"><AreaDot area={project.area} withLabel />{project.title}</h3>
      {goal && <p className="project-card-goal"><Target size={13} aria-hidden="true" />{goal.title}</p>}
      <ProgressBar done={done.length} total={tasks.length} />
      <p className="project-card-count">{done.length} / {tasks.length} tasks done</p>
      <form className="project-add" onSubmit={add}>
        <input className="task-input-field" placeholder="Add a task to this project" value={title} maxLength={255}
          onChange={(event) => setTitle(event.target.value)} aria-label="New task in this project" />
        <button type="submit" className="btn-primary" disabled={!title.trim()}><Plus size={16} aria-hidden="true" /> Add</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {open.length ? <ul className="item-list">{open.map((item) => <ItemRow key={item.id} item={item} {...rowProps} showProject={false} />)}</ul>
        : <p className="tab-intro">No open tasks. Add the next step above.</p>}
      {done.length > 0 && (
        <Section title="Done" count={done.length} defaultOpen={false}>
          <ul className="item-list">{done.map((item) => <ItemRow key={item.id} item={item} {...rowProps} showProject={false} />)}</ul>
        </Section>
      )}
    </div>
  );
}

export default function ProjectsTab({ items, area, rowProps, onCreate, openProjectId, onOpenProject }) {
  const open = items.find((item) => item.id === openProjectId && item.kind === 'project');
  if (open) {
    return <ProjectView project={open} items={items} rowProps={rowProps} onBack={() => onOpenProject(null)} onCreate={onCreate} />;
  }
  const projects = items.filter((item) => item.kind === 'project' && (!area || item.area === area));
  const active = projects.filter((item) => item.status === 'active');
  const resting = projects.filter((item) => item.status !== 'active');
  if (!projects.length) {
    return <div className="items-empty"><FolderKanban size={22} aria-hidden="true" /><p>No projects{area ? ` in ${areaById[area].label}` : ''} yet.</p><small>Pick “Project” next to the input to start one.</small></div>;
  }
  return (
    <div className="items-tab">
      {AREAS.map((group) => {
        const cards = active.filter((item) => item.area === group.id);
        if (!cards.length) return null;
        return (
          <section key={group.id} className="project-group">
            <h3 className="project-group-title"><AreaDot area={group.id} withLabel /></h3>
            <div className="project-grid">{cards.map((project) => <ProjectCard key={project.id} project={project} items={items} onSelect={onOpenProject} />)}</div>
          </section>
        );
      })}
      {!active.length && <p className="tab-intro">No active projects.</p>}
      {resting.length > 0 && (
        <Section title="Paused and done" count={resting.length} defaultOpen={false}>
          <div className="project-grid">{resting.map((project) => <ProjectCard key={project.id} project={project} items={items} onSelect={onOpenProject} />)}</div>
        </Section>
      )}
    </div>
  );
}
