import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft } from 'lucide-react';
import { isShownKind, kindLabel, needsArea, parseQuickAdd } from '../../utils/items';
import { AreaChips } from './parts';

const LAST_AREA_KEY = 'life-system-last-area';
const CHIPS = ['task', 'project', 'goal', 'buy'].filter(isShownKind);

// One input: Enter saves to the Inbox. Prefixes or a chip pick another kind.
export default function QuickAdd({ onCreate, inputId = 'quick-add-input' }) {
  const [text, setText] = useState('');
  const [chosenKind, setChosenKind] = useState(null);
  const [pending, setPending] = useState(null); // a task/project waiting for its area
  const [area, setArea] = useState(() => localStorage.getItem(LAST_AREA_KEY) || 'personal');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(''), 1800);
    return () => clearTimeout(timer);
  }, [saved]);

  const save = async (payload) => {
    setSaving(true);
    setError('');
    try {
      await onCreate(payload);
      if (payload.area) localStorage.setItem(LAST_AREA_KEY, payload.area);
      setText('');
      setChosenKind(null);
      setPending(null);
      setSaved(`Saved to ${payload.kind === 'inbox' ? 'Inbox' : kindLabel[payload.kind]}`);
      inputRef.current?.focus();
    } catch (err) {
      setError(err.message || 'Could not save. Your text is still here.');
    } finally {
      setSaving(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (saving) return;
    if (pending) { save({ ...pending, area }); return; }
    const parsed = parseQuickAdd(text, chosenKind);
    if (!parsed.title) return;
    if (needsArea(parsed.kind) && !parsed.area) { setPending(parsed); return; }
    save(parsed);
  };

  const pickKind = (kind) => {
    setChosenKind((current) => current === kind ? null : kind);
    setPending(null);
    inputRef.current?.focus();
  };

  const preview = text.trim() ? parseQuickAdd(text, chosenKind).kind : chosenKind;

  return (
    <form className="quick-add" onSubmit={submit}>
      <div className="quick-add-row">
        <label className="sr-only" htmlFor={inputId}>Add anything</label>
        <input
          id={inputId}
          ref={inputRef}
          className="task-input-field quick-add-input"
          placeholder="Add anything…"
          value={text}
          onChange={(event) => { setText(event.target.value); setPending(null); setError(''); }}
          onKeyDown={(event) => { if (event.key === 'Escape') { setPending(null); setChosenKind(null); } }}
          maxLength={255}
          readOnly={saving}
          aria-busy={saving}
          autoComplete="off"
        />
        <div className="quick-add-kinds" role="group" aria-label="Kind">
          {CHIPS.map((kind) => (
            <button key={kind} type="button" className={`kind-chip${chosenKind === kind ? ' active' : ''}`}
              aria-pressed={chosenKind === kind} onClick={() => pickKind(kind)}>{kindLabel[kind]}</button>
          ))}
        </div>
      </div>
      {pending ? (
        <div className="quick-add-area" role="group" aria-label="Choose an area">
          <span>Area for this {kindLabel[pending.kind].toLowerCase()}:</span>
          <AreaChips value={area} onChange={(next) => { setArea(next); save({ ...pending, area: next }); }} size="small" />
          <span className="quick-add-hint"><CornerDownLeft size={12} aria-hidden="true" /> to use {area.replace('_', ' ')}</span>
        </div>
      ) : (
        <p className={`quick-add-help${error ? " error" : saved ? " saved" : ""}`} aria-live="polite">
          {saved || error || (preview && preview !== 'inbox'
            ? `Will save as ${kindLabel[preview].toLowerCase()}`
            : 'Enter saves to Inbox · buy … · !today · #work #uni #ts #personal #money')}
        </p>
      )}
      {error && pending && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
