import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, GraduationCap, Plus, Skull, Swords, Trash2, Trophy } from 'lucide-react';
import { api } from '../api/client';
import { BOSS_MAX_HP, HITS, PLAN_MIN_LENGTH, bossHp, hasPlan } from '../utils/examBoss';
import './ExamsPage.css';

const SAVE_DELAY = 800;
const checks = [
  { key: 'midterm_done', label: 'Midterm 2', damage: HITS.midterm_done },
  { key: 'exam_done', label: 'Exam', damage: HITS.exam_done },
];

export default function ExamsPage() {
  const [disciplines, setDisciplines] = useState([]);
  const [plans, setPlans] = useState({});
  const [planStatus, setPlanStatus] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [rowError, setRowError] = useState({});
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [hits, setHits] = useState({}); // { [id]: { amount, at } } drives the damage pop-up
  const timers = useRef({});
  const savedPlans = useRef({});

  const loadDisciplines = useCallback(async (isActive = () => true) => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.getExams();
      if (!isActive()) return;
      setDisciplines(data);
      setPlans(Object.fromEntries(data.map((item) => [item.id, item.study_plan])));
      savedPlans.current = Object.fromEntries(data.map((item) => [item.id, item.study_plan]));
    } catch {
      if (isActive()) setLoadError('Could not load your exams. Check your connection and try again.');
    } finally {
      if (isActive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) loadDisciplines(() => active); });
    const pending = timers.current;
    return () => { active = false; Object.values(pending).forEach(clearTimeout); };
  }, [loadDisciplines]);

  const setError = (id, message) => setRowError((current) => ({ ...current, [id]: message }));

  const registerHit = (id, before, after) => {
    if (before !== after) setHits((current) => ({ ...current, [id]: { amount: before - after, at: Date.now() } }));
  };

  const savePlan = async (id, text) => {
    clearTimeout(timers.current[id]);
    if (savedPlans.current[id] === text) return;
    setPlanStatus((current) => ({ ...current, [id]: 'saving' }));
    try {
      await api.updateExam(id, { study_plan: text });
      savedPlans.current[id] = text;
      setPlanStatus((current) => ({ ...current, [id]: 'saved' }));
    } catch {
      setPlanStatus((current) => ({ ...current, [id]: 'error' }));
    }
  };

  const editPlan = (id, text) => {
    const discipline = disciplines.find((item) => item.id === id);
    if (discipline) registerHit(id, bossHp(discipline, plans[id]), bossHp(discipline, text));
    setPlans((current) => ({ ...current, [id]: text }));
    setPlanStatus((current) => ({ ...current, [id]: 'editing' }));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => savePlan(id, text), SAVE_DELAY);
  };

  const toggle = async (discipline, key) => {
    const value = !discipline[key];
    registerHit(discipline.id, bossHp(discipline, plans[discipline.id]), bossHp({ ...discipline, [key]: value }, plans[discipline.id]));
    const apply = (next) => setDisciplines((current) => current.map((item) => item.id === discipline.id ? { ...item, [key]: next } : item));
    apply(value);
    setError(discipline.id, '');
    try {
      await api.updateExam(discipline.id, { [key]: value });
    } catch {
      apply(!value);
      setError(discipline.id, 'Could not save that change. Try again.');
    }
  };

  const addDiscipline = async (event) => {
    event.preventDefault();
    if (!newName.trim() || adding) return;
    setAdding(true);
    setAddError('');
    try {
      const created = await api.createExam(newName.trim());
      setDisciplines((current) => [...current, created]);
      setPlans((current) => ({ ...current, [created.id]: '' }));
      savedPlans.current[created.id] = '';
      setNewName('');
    } catch (error) {
      setAddError(error.message || 'Could not add this discipline. Try again.');
    } finally {
      setAdding(false);
    }
  };

  const deleteDiscipline = async (id) => {
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return; }
    clearTimeout(timers.current[id]);
    try {
      await api.deleteExam(id);
      setDisciplines((current) => current.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setError(id, 'Could not delete this discipline. Try again.');
    }
  };

  const defeated = disciplines.filter((item) => bossHp(item, plans[item.id]) === 0).length;

  const statusText = (id) => ({
    editing: 'Unsaved…',
    saving: 'Saving…',
    saved: 'Saved',
    error: 'Not saved. Click outside the box to retry.',
  })[planStatus[id]] || '';

  return (
    <div className="exams-page">
      <div className="cockpit-date-banner exams-banner">
        <h1 className="cockpit-title">Exams</h1>
        <p className="page-intro">Every discipline is a boss. A study plan hits for {HITS.plan}, Midterm 2 for {HITS.midterm_done} and the exam for {HITS.exam_done}.</p>
      </div>

      <section className="cockpit-section exams-section" aria-labelledby="exams-list-heading">
        <div className="section-header">
          <div className="section-title-wrap">
            <Swords size={17} aria-hidden="true" />
            <h2 className="section-title" id="exams-list-heading">Bosses</h2>
          </div>
          {!loading && !loadError && disciplines.length > 0 && <span className="section-badge">{defeated} / {disciplines.length} defeated</span>}
        </div>

        {loading ? <div className="empty-state"><p>Loading your exams…</p></div> :
          loadError ? (
            <div className="empty-state error-state" role="alert">
              <p>{loadError}</p>
              <button className="btn-secondary" type="button" onClick={() => loadDisciplines()}>Retry</button>
            </div>
          ) : disciplines.length === 0 ? (
            <div className="empty-state exams-empty">
              <GraduationCap size={24} aria-hidden="true" />
              <p>No disciplines yet. Add one below.</p>
            </div>
          ) : (
            <ul className="exams-list">
              {disciplines.map((discipline) => {
                const hp = bossHp(discipline, plans[discipline.id]);
                const hit = hits[discipline.id];
                return (
                <li className={`exam-item${hp === 0 ? ' defeated' : ''}`} key={discipline.id}>
                  <div className="exam-head">
                    <span key={hit?.at} className={`boss-avatar${hit ? (hit.amount > 0 ? ' is-hit' : ' is-healed') : ''}`} aria-hidden="true">
                      {hp === 0 ? <Trophy size={22} /> : <Skull size={22} />}
                      {hit && <span className={`boss-damage${hit.amount < 0 ? ' heal' : ''}`}>{hit.amount > 0 ? `−${hit.amount}` : `+${-hit.amount}`}</span>}
                    </span>
                    <div className="boss-info">
                      <h3 className="exam-name">{discipline.name}</h3>
                      <div className="boss-hp" role="meter" aria-label={`${discipline.name} boss health`} aria-valuemin={0} aria-valuemax={BOSS_MAX_HP} aria-valuenow={hp}>
                        <span className="boss-hp-bar"><span style={{ width: `${hp}%` }} /></span>
                        <small>{hp === 0 ? 'Defeated' : `${hp} / ${BOSS_MAX_HP} HP`}</small>
                      </div>
                    </div>
                    {hp === 0 && <span className="boss-stamp" aria-hidden="true">Defeated</span>}
                    <div className="exam-delete">
                      {confirmDeleteId === discipline.id && (
                        <button type="button" className="exam-action" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                      )}
                      <button
                        type="button"
                        className={`exam-action${confirmDeleteId === discipline.id ? ' exam-danger' : ''}`}
                        onClick={() => deleteDiscipline(discipline.id)}
                        aria-label={confirmDeleteId === discipline.id ? `Confirm delete ${discipline.name}` : `Delete ${discipline.name}`}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        {confirmDeleteId === discipline.id && ' Confirm delete'}
                      </button>
                    </div>
                  </div>

                  <div className="exam-checks">
                    {checks.map(({ key, label, damage }) => (
                      <label className={`exam-check${discipline[key] ? ' done' : ''}`} key={key}>
                        <input type="checkbox" className="sr-only" checked={discipline[key]} onChange={() => toggle(discipline, key)} />
                        <span className={`custom-checkbox${discipline[key] ? ' checked' : ''}`} aria-hidden="true">
                          {discipline[key] && <Check size={12} strokeWidth={3} />}
                        </span>
                        {label}<span className="exam-hit">−{damage}</span>
                      </label>
                    ))}
                  </div>

                  <label className="exam-plan-label" htmlFor={`exam-plan-${discipline.id}`}>
                    Study plan <span className={`exam-hit${hasPlan(plans[discipline.id]) ? ' landed' : ''}`}>−{HITS.plan}{hasPlan(plans[discipline.id]) ? '' : ` at ${PLAN_MIN_LENGTH}+ characters`}</span>
                  </label>
                  <textarea
                    id={`exam-plan-${discipline.id}`}
                    className="task-input-field exam-plan"
                    placeholder="Topics to review, practice tasks, days to study…"
                    value={plans[discipline.id] ?? ''}
                    onChange={(event) => editPlan(discipline.id, event.target.value)}
                    onBlur={(event) => savePlan(discipline.id, event.target.value)}
                    rows={4}
                    maxLength={50000}
                  />
                  <p className={`exam-plan-status${planStatus[discipline.id] === 'error' ? ' error' : ''}`} aria-live="polite">{statusText(discipline.id)}</p>
                  {rowError[discipline.id] && <p className="form-error" role="alert">{rowError[discipline.id]}</p>}
                </li>
                );
              })}
            </ul>
          )}
      </section>

      {!loading && !loadError && (
        <section className="cockpit-section exams-section" aria-labelledby="exams-add-heading">
          <div className="section-header">
            <div className="section-title-wrap">
              <h2 className="section-title" id="exams-add-heading">Add a discipline</h2>
            </div>
          </div>
          <form className="exams-add-form" onSubmit={addDiscipline}>
            <label className="sr-only" htmlFor="exams-new-name">Discipline name</label>
            <input
              id="exams-new-name"
              className="task-input-field"
              placeholder="Discipline name"
              value={newName}
              onChange={(event) => { setNewName(event.target.value); setAddError(''); }}
              maxLength={200}
              disabled={adding}
            />
            <button type="submit" className="btn-primary" disabled={!newName.trim() || adding}>
              <Plus size={17} aria-hidden="true" /> {adding ? 'Adding…' : 'Add'}
            </button>
          </form>
          {addError && <p className="form-error" role="alert">{addError}</p>}
        </section>
      )}
    </div>
  );
}
