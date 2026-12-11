import { ArrowDown, ArrowUp, Target } from 'lucide-react';
import { MAX_ACTIVE_GOALS, projectProgress } from '../../utils/items';
import { AreaDot, Section } from './parts';

export default function GoalsTab({ items, rowProps, onUpdate }) {
  const goals = items.filter((item) => item.kind === 'goal');
  const active = goals.filter((goal) => goal.status === 'active');
  const someday = goals.filter((goal) => goal.status === 'someday');
  const done = goals.filter((goal) => goal.status === 'done');
  const move = (goal, status) => onUpdate(goal, { status }).catch(() => {});

  if (!goals.length) {
    return <div className="items-empty"><Target size={22} aria-hidden="true" /><p>No goals yet.</p><small>Pick “Goal” next to the input for a long-term direction.</small></div>;
  }
  return (
    <div className="items-tab">
      {active.length > MAX_ACTIVE_GOALS && (
        <p className="soft-hint">{active.length} active goals. Three is a good limit; move one to Someday to keep focus.</p>
      )}
      {active.length ? (
        <div className="goal-grid">
          {active.map((goal) => {
            const projects = items.filter((item) => item.kind === 'project' && item.goal_id === goal.id);
            return (
              <article key={goal.id} className="goal-card">
                <button type="button" className="goal-card-title" onClick={() => rowProps.onOpen(goal)}>{goal.title}</button>
                {goal.notes && <p className="goal-why">{goal.notes}</p>}
                {projects.length ? (
                  <ul className="goal-projects">
                    {projects.map((project) => {
                      const { done: finished, total } = projectProgress(project, items);
                      return (
                        <li key={project.id}>
                          <button type="button" onClick={() => rowProps.onOpenProject(project.id)}>
                            <AreaDot area={project.area} />{project.title}<span>{finished}/{total}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="goal-empty">No projects linked yet.</p>}
                <button type="button" className="inbox-action-btn" onClick={() => move(goal, 'someday')}>
                  <ArrowDown size={12} aria-hidden="true" /> Someday
                </button>
              </article>
            );
          })}
        </div>
      ) : <p className="tab-intro">No active goals. Pick up to three from Someday.</p>}

      <Section title="Someday" count={someday.length}>
        {someday.length ? (
          <ul className="someday-list">
            {someday.map((goal) => (
              <li key={goal.id}>
                <button type="button" className="someday-title" onClick={() => rowProps.onOpen(goal)}>{goal.title}</button>
                <button type="button" className="inbox-action-btn" onClick={() => move(goal, 'active')}
                  title={active.length >= MAX_ACTIVE_GOALS ? `You already have ${active.length} active goals` : undefined}>
                  <ArrowUp size={12} aria-hidden="true" /> Make active{active.length >= MAX_ACTIVE_GOALS ? ` (${active.length + 1} active)` : ''}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="tab-intro">Nothing parked here.</p>}
      </Section>
      {done.length > 0 && (
        <Section title="Done" count={done.length} defaultOpen={false}>
          <ul className="someday-list">
            {done.map((goal) => <li key={goal.id}><button type="button" className="someday-title" onClick={() => rowProps.onOpen(goal)}>{goal.title}</button></li>)}
          </ul>
        </Section>
      )}
    </div>
  );
}
