import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock, Check, ChevronDown, GraduationCap, MapPin, NotebookPen, PenLine, Plus, Skull, Trash2, Trophy, UserRound,
} from 'lucide-react';
import { api } from '../api/client';
import { BOSS_MAX_HP, HITS, PLAN_MIN_LENGTH, bossHp, hasPlan } from '../utils/examBoss';
import {
  countdownLabel, daysUntil, examWeek, formatExamDate, groupByDay, localDateString, nextExam,
} from '../utils/examSchedule';
import './ExamsPage.css';

const SAVE_DELAY = 800;
const SCHEDULE_FIELDS = ['exam_date', 'start_time', 'end_time', 'exam_format', 'examiner', 'room', 'exam_notes'];
const FORMAT_SUGGESTIONS = ['Essay', 'Case assignment', 'Written exam', 'Oral exam', 'Test', 'Project defence'];
const scheduleDraft = (exam) => Object.fromEntries(SCHEDULE_FIELDS.map((field) => [field, exam[field] || '']));
const hasSchedule = (exam) => SCHEDULE_FIELDS.some((field) => exam[field]);
const dayAnchor = (date) => `exam-day-${date || 'undated'}`;

const checks = [
  { key: 'midterm_done', label: 'Midterm 2', damage: HITS.midterm_done },
  { key: 'exam_done', label: 'Exam', damage: HITS.exam_done },
];

export default function ExamsPage() {
  const [disciplines, setDisciplines] = useState([]);
  const [plans, setPlans] = useState({});
  const [planStatus, setPlanStatus] = useState({});
  const [openPlans, setOpenPlans] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [rowError, setRowError] = useState({});
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [hits, setHits] = useState({}); // { [id]: { amount, at } } drives the damage pop-up
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState('');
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

  const openDetails = (discipline) => {
    setEditingId(discipline.id);
    setDraft(scheduleDraft(discipline));
    setDetailsError('');
  };

  const closeDetails = () => { setEditingId(null); setDraft(null); setDetailsError(''); };

  const saveDetails = async (event, discipline) => {
    event.preventDefault();
    if (savingDetails) return;
    if (draft.end_time && !draft.start_time) { setDetailsError('Add a start time before an end time.'); return; }
    if (draft.start_time && draft.end_time && draft.end_time <= draft.start_time) { setDetailsError('The exam must end after it starts.'); return; }
    setSavingDetails(true);
    setDetailsError('');
    try {
      const saved = await api.updateExam(discipline.id, draft);
      setDisciplines((current) => current.map((item) => (item.id === saved.id ? { ...item, ...Object.fromEntries(SCHEDULE_FIELDS.map((field) => [field, saved[field]])) } : item)));
      closeDetails();
    } catch (error) {
      setDetailsError(error.message || 'Could not save these details. Try again.');
    } finally {
      setSavingDetails(false);
    }
  };

  const togglePlan = (id) => {
    if (openPlans[id]) savePlan(id, plans[id] ?? '');
    setOpenPlans((current) => ({ ...current, [id]: !current[id] }));
  };

  const today = localDateString();
  const groups = useMemo(() => groupByDay(disciplines), [disciplines]);
  const week = useMemo(() => examWeek(disciplines), [disciplines]);
  const upcoming = nextExam(disciplines, today);
  const defeated = disciplines.filter((item) => bossHp(item, plans[item.id]) === 0).length;
  const examsLeft = disciplines.filter((item) => !item.exam_done).length;
  const totalHp = disciplines.reduce((sum, item) => sum + bossHp(item, plans[item.id]), 0);
  const maxHp = disciplines.length * BOSS_MAX_HP;

  const statusText = (id) => ({
    editing: 'Unsaved…',
    saving: 'Saving…',
    saved: 'Saved',
    error: 'Not saved. Click outside the box to retry.',
  })[planStatus[id]] || '';

  const jumpTo = (date) => document.getElementById(dayAnchor(date))?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const renderExam = (discipline) => {
    const hp = bossHp(discipline, plans[discipline.id]);
    const hit = hits[discipline.id];
    const editing = editingId === discipline.id;
    const planOpen = Boolean(openPlans[discipline.id]);
    const planWritten = hasPlan(plans[discipline.id]);
    const passed = discipline.exam_date && daysUntil(discipline.exam_date, today) < 0;
    const planPreview = (plans[discipline.id] || '').trim().split('\n')[0];

    return (
      <li className={`exam-card${hp === 0 ? ' defeated' : ''}${passed && !discipline.exam_done ? ' passed' : ''}`} key={discipline.id}>
        <div className="exam-time" aria-hidden={!discipline.start_time}>
          {discipline.start_time ? (
            <>
              <strong>{discipline.start_time}</strong>
              {discipline.end_time && <span>{discipline.end_time}</span>}
            </>
          ) : <span className="exam-time-empty">—</span>}
        </div>

        <div className="exam-body">
          <div className="exam-head">
            <span key={hit?.at} className={`boss-avatar${hit ? (hit.amount > 0 ? ' is-hit' : ' is-healed') : ''}`} aria-hidden="true">
              {hp === 0 ? <Trophy size={20} /> : <Skull size={20} />}
              {hit && <span className={`boss-damage${hit.amount < 0 ? ' heal' : ''}`}>{hit.amount > 0 ? `−${hit.amount}` : `+${-hit.amount}`}</span>}
            </span>
            <div className="boss-info">
              <h3 className="exam-name">{discipline.name}</h3>
              <div className="boss-hp" role="meter" aria-label={`${discipline.name} boss health`} aria-valuemin={0} aria-valuemax={BOSS_MAX_HP} aria-valuenow={hp}>
                <span className="boss-hp-bar"><span style={{ width: `${hp}%` }} /></span>
                <small>{hp === 0 ? 'Defeated' : `${hp} HP`}</small>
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

          {editing ? (
            <form className="exam-details-form" onSubmit={(event) => saveDetails(event, discipline)} aria-label={`${discipline.name} exam details`}>
              <div className="exam-details-grid">
                <label>Date<input type="date" className="task-input-field" value={draft.exam_date} onChange={(event) => setDraft({ ...draft, exam_date: event.target.value })} /></label>
                <label>Starts<input type="time" className="task-input-field" value={draft.start_time} onChange={(event) => setDraft({ ...draft, start_time: event.target.value })} /></label>
                <label>Ends<input type="time" className="task-input-field" value={draft.end_time} onChange={(event) => setDraft({ ...draft, end_time: event.target.value })} /></label>
                <label>Format<input className="task-input-field" list="exam-format-options" maxLength={60} placeholder="Essay, case assignment…" value={draft.exam_format} onChange={(event) => setDraft({ ...draft, exam_format: event.target.value })} /></label>
                <label className="wide">Room<input className="task-input-field" maxLength={200} placeholder="Room number and name" value={draft.room} onChange={(event) => setDraft({ ...draft, room: event.target.value })} /></label>
                <label className="wide">Examiner<input className="task-input-field" maxLength={200} value={draft.examiner} onChange={(event) => setDraft({ ...draft, examiner: event.target.value })} /></label>
                <label className="full">Notes<textarea className="task-input-field" rows={2} maxLength={5000} placeholder="Rescheduling, what to bring…" value={draft.exam_notes} onChange={(event) => setDraft({ ...draft, exam_notes: event.target.value })} /></label>
              </div>
              {detailsError && <p className="form-error" role="alert">{detailsError}</p>}
              <div className="exam-details-actions">
                <button type="button" className="btn-secondary" onClick={closeDetails} disabled={savingDetails}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingDetails}>{savingDetails ? 'Saving…' : 'Save details'}</button>
              </div>
            </form>
          ) : (
            <>
              {hasSchedule(discipline) && (
                <ul className="exam-facts">
                  {discipline.exam_format && <li className="exam-format">{discipline.exam_format}</li>}
                  {discipline.room && <li><MapPin size={13} aria-hidden="true" /><span className="sr-only">Room: </span>{discipline.room}</li>}
                  {discipline.examiner && <li><UserRound size={13} aria-hidden="true" /><span className="sr-only">Examiner: </span>{discipline.examiner}</li>}
                </ul>
              )}
              {discipline.exam_notes && <p className="exam-notes">{discipline.exam_notes}</p>}
            </>
          )}

          <div className="exam-footer">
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
            <div className="exam-tools">
              <button
                type="button"
                className={`exam-plan-toggle${planWritten ? ' written' : ''}`}
                onClick={() => togglePlan(discipline.id)}
                aria-expanded={planOpen}
                aria-controls={`exam-plan-${discipline.id}`}
              >
                <NotebookPen size={14} aria-hidden="true" />
                {planWritten ? 'Study plan' : `Write a plan −${HITS.plan}`}
                {planWritten && <Check size={13} strokeWidth={3} aria-label="written" />}
                <ChevronDown size={14} className="chevron" aria-hidden="true" />
              </button>
              {!editing && (
                <button type="button" className="exam-action" onClick={() => openDetails(discipline)}>
                  <PenLine size={13} aria-hidden="true" /> {hasSchedule(discipline) ? 'Details' : 'Add date & room'}
                </button>
              )}
            </div>
          </div>

          {!planOpen && planWritten && planPreview && <p className="exam-plan-preview">{planPreview}</p>}
          {planOpen && (
            <div className="exam-plan-wrap">
              <label className="sr-only" htmlFor={`exam-plan-${discipline.id}`}>Study plan for {discipline.name}</label>
              <textarea
                id={`exam-plan-${discipline.id}`}
                className="task-input-field exam-plan"
                placeholder={`Topics to review, practice tasks, days to study… (${PLAN_MIN_LENGTH}+ characters lands the hit)`}
                value={plans[discipline.id] ?? ''}
                onChange={(event) => editPlan(discipline.id, event.target.value)}
                onBlur={(event) => savePlan(discipline.id, event.target.value)}
                rows={5}
                maxLength={50000}
                autoFocus
              />
              <p className={`exam-plan-status${planStatus[discipline.id] === 'error' ? ' error' : ''}`} aria-live="polite">{statusText(discipline.id)}</p>
            </div>
          )}
          {rowError[discipline.id] && <p className="form-error" role="alert">{rowError[discipline.id]}</p>}
        </div>
      </li>
    );
  };

  return (
    <div className="exams-page">
      <header className="cockpit-date-banner exams-banner">
        <h1 className="cockpit-title">Exams</h1>
        <p className="page-intro">Every discipline is a boss. A study plan hits for {HITS.plan}, Midterm 2 for {HITS.midterm_done} and the exam for {HITS.exam_done}.</p>
      </header>

      {!loading && !loadError && disciplines.length > 0 && (
        <section className="exams-overview" aria-label="Exam overview">
            <dl className="exams-stats">
              <div>
                <dt>Next exam</dt>
                <dd>{upcoming ? <><strong>{countdownLabel(upcoming.exam_date, today)}</strong><span>{upcoming.name}</span></> : <strong>None scheduled</strong>}</dd>
              </div>
              <div>
                <dt>Exams left</dt>
                <dd><strong>{examsLeft}</strong><span>of {disciplines.length}</span></dd>
              </div>
              <div>
                <dt>Bosses defeated</dt>
                <dd><strong>{defeated}</strong><span>{maxHp ? `${Math.round(((maxHp - totalHp) / maxHp) * 100)}% damage dealt` : ''}</span></dd>
              </div>
            </dl>

            {week.length > 0 && (
              <nav className="exam-week" aria-label="Exam days">
                {week.map((day) => {
                  const offset = daysUntil(day.date, today);
                  const label = formatExamDate(day.date).split(' ');
                  const cleared = day.exams.length > 0 && day.exams.every((exam) => exam.exam_done);
                  return (
                    <button
                      type="button"
                      key={day.date}
                      className={`exam-week-day${day.exams.length ? ' has-exam' : ''}${offset === 0 ? ' today' : ''}${offset < 0 ? ' past' : ''}${cleared ? ' cleared' : ''}`}
                      onClick={() => day.exams.length && jumpTo(day.date)}
                      disabled={!day.exams.length}
                      aria-label={`${formatExamDate(day.date)}: ${day.exams.length ? day.exams.map((exam) => exam.name).join(', ') : 'no exams'}`}
                    >
                      <span className="weekday">{label[0]}</span>
                      <span className="daynum">{label[1]}</span>
                      <span className="dots" aria-hidden="true">{day.exams.map((exam) => <i key={exam.id} className={exam.exam_done ? 'done' : ''} />)}</span>
                    </button>
                  );
                })}
              </nav>
            )}
        </section>
      )}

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
          <div className="exam-days">
            {groups.map((group) => {
              const offset = group.date ? daysUntil(group.date, today) : null;
              return (
                <section className={`exam-day${offset !== null && offset < 0 ? ' past' : ''}`} key={group.date || 'undated'} id={dayAnchor(group.date)} aria-labelledby={`${dayAnchor(group.date)}-title`}>
                  <h2 className="exam-day-title" id={`${dayAnchor(group.date)}-title`}>
                    {group.date ? (
                      <>
                        <CalendarClock size={15} aria-hidden="true" />
                        <span>{formatExamDate(group.date)}</span>
                        <span className={`exam-countdown${offset < 0 ? ' passed' : offset <= 1 ? ' soon' : ''}`}>{countdownLabel(group.date, today)}</span>
                      </>
                    ) : <span>No date yet</span>}
                    <span className="exam-day-count">{group.exams.length} {group.exams.length === 1 ? 'exam' : 'exams'}</span>
                  </h2>
                  <ul className="exam-cards">{group.exams.map(renderExam)}</ul>
                </section>
              );
            })}
          </div>
        )}

      <datalist id="exam-format-options">
        {FORMAT_SUGGESTIONS.map((format) => <option key={format} value={format} />)}
      </datalist>

      {!loading && !loadError && (
        <section className="exams-add" aria-labelledby="exams-add-heading">
          <h2 className="sr-only" id="exams-add-heading">Add a discipline</h2>
          <form className="exams-add-form" onSubmit={addDiscipline}>
            <label className="sr-only" htmlFor="exams-new-name">Discipline name</label>
            <input
              id="exams-new-name"
              className="task-input-field"
              placeholder="Add a discipline…"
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
