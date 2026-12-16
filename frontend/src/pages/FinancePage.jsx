import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { formatFriendlyDate, getLocalDateStr } from '../utils/date';
import { amountText, money, toBalanceMinor, toMinor } from '../utils/financeMoney';
import { billPayload, canEditDebt, debtPayload, nextBill, nextDueDate, nextPayment, settingsForBalance, shiftMonth, totalBalance, wholePrice } from '../utils/financeSimple';
import './FinancePage.css';

const PAGE_SIZE = 50;
const monthName = (month) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' });
const monthLabel = (month) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

// Every form here saves, shows its own error and stays open until the save worked.
function MoneyForm({ label, top, onSubmit, onCancel, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { await onSubmit(); }
    catch (cause) { setError(cause.message || 'Could not save. Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <form className="finance-form" onSubmit={submit}>
      {top}
      <div className="finance-fields">
        {children}
        <div className="finance-form-actions">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : label}</button>
          {onCancel && <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>}
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}

function Field({ label, className = '', ...input }) {
  return <label className={`finance-field ${className}`}><span>{label}</span><input className="task-input-field" {...input} /></label>;
}

function KindSwitch({ value, onChange }) {
  return (
    <div className="finance-filters" role="group" aria-label="Type">
      {[['expense', 'Spent'], ['income', 'Received']].map(([kind, label]) => (
        <button key={kind} type="button" className={value === kind ? 'active' : ''} aria-pressed={value === kind} onClick={() => onChange(kind)}>{label}</button>
      ))}
    </div>
  );
}

function EntryForm({ initial, currency, onSave, onCancel }) {
  const [kind, setKind] = useState(initial?.kind || 'expense');
  const [amount, setAmount] = useState(initial ? amountText(initial.amount_minor) : '');
  const [title, setTitle] = useState(initial?.title || '');
  const [date, setDate] = useState(initial?.date || getLocalDateStr());
  const amountRef = useRef(null);

  const save = async () => {
    await onSave({
      kind, date, title: title.trim(), amount_minor: toMinor(amount),
      category: initial?.category || '', description: initial?.description || '', account: initial?.account || 'cash',
      classification: kind === 'expense' ? initial?.classification || 'essential' : null,
    });
    if (!initial) {
      setAmount('');
      setTitle('');
      amountRef.current?.focus();
    }
  };

  return (
    <MoneyForm label={initial ? 'Save' : 'Add'} onSubmit={save} onCancel={onCancel}
      top={!initial?.income_source_id && <KindSwitch value={kind} onChange={setKind} />}>
      <label className="finance-field amount"><span>Amount ({currency})</span><input ref={amountRef} className="task-input-field" inputMode="decimal" placeholder="0" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <Field className="wide" label={kind === 'income' ? 'From' : 'What for'} placeholder={kind === 'income' ? 'Salary' : 'Food'} required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Field className="date" label="Date" type="date" required max={getLocalDateStr()} value={date} onChange={(e) => setDate(e.target.value)} />
    </MoneyForm>
  );
}

function DebtForm({ initial, currency, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [left, setLeft] = useState(initial ? amountText(initial.remaining_minor) : '');
  const [dueDate, setDueDate] = useState(initial ? nextDueDate(initial) || '' : '');
  return (
    <MoneyForm label="Save" onCancel={onCancel} onSubmit={() => onSave(debtPayload(initial, {
      title: title.trim(), leftMinor: initial ? toBalanceMinor(left) : toMinor(left), dueDate,
    }))}>
      <Field className="wide" label="Who or what" placeholder="Loan" autoFocus required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Field className="amount" label={`Amount left (${currency})`} inputMode="decimal" placeholder="0" required value={left} onChange={(e) => setLeft(e.target.value)} />
      <Field className="date" label="Pay by (optional)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
    </MoneyForm>
  );
}

function BillForm({ initial, currency, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [amount, setAmount] = useState(initial ? amountText(initial.initial_minor) : '');
  const [dueDate, setDueDate] = useState(initial?.due_date || '');
  return (
    <MoneyForm label="Save" onCancel={onCancel} onSubmit={() => onSave(billPayload({ title: title.trim(), amountMinor: toMinor(amount), dueDate }))}>
      <Field className="wide" label="What" placeholder="Phone" autoFocus required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Field className="amount" label={`Each month (${currency})`} inputMode="decimal" placeholder="0" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Field className="date" label="First payment by (optional)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
    </MoneyForm>
  );
}

function IncomeForm({ initial, currency, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [amount, setAmount] = useState(initial ? amountText(initial.amount_minor) : '');
  const [note, setNote] = useState(initial?.arrival_note || '');
  const [monthly, setMonthly] = useState(initial?.frequency === 'monthly');
  return (
    <MoneyForm label="Save" onCancel={onCancel} onSubmit={() => onSave({
      title: title.trim(), amount_minor: toMinor(amount), frequency: monthly ? 'monthly' : 'one_time',
      expected_date: initial?.expected_date || null, arrival_note: note.trim(), active: true,
    })}>
      <Field className="wide" label="From" placeholder="Salary" autoFocus required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Field className="amount" label={`Amount (${currency})`} inputMode="decimal" placeholder="0" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Field className="wide" label="Note (optional)" maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="finance-check"><input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} /> Every month</label>
    </MoneyForm>
  );
}

function ReceiveForm({ source, month, currency, onSave, onCancel }) {
  const [amount, setAmount] = useState(amountText(source.amount_minor));
  return (
    <MoneyForm label="Received" onCancel={onCancel} onSubmit={() => onSave({ amount_minor: toMinor(amount), date: getLocalDateStr(), period: month })}>
      <Field className="amount" label={`How much did you get? (${currency})`} inputMode="decimal" autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} />
    </MoneyForm>
  );
}

function PayForm({ part, currency, onSave, onCancel }) {
  const [amount, setAmount] = useState(amountText(part.remaining_minor));
  return (
    <MoneyForm label="Pay" onCancel={onCancel} onSubmit={() => {
      const minor = toMinor(amount);
      if (minor > part.remaining_minor) throw new Error(`You can pay up to ${money(part.remaining_minor, currency)} here.`);
      return onSave({ amount_minor: minor, date: getLocalDateStr(), schedule_item_id: part.id, bill_month: part.bill_month });
    }}>
      <Field className="amount" label={`How much did you pay? (${currency})`} inputMode="decimal" autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} />
    </MoneyForm>
  );
}

function BalanceForm({ balance, currency, onSave, onCancel }) {
  const [amount, setAmount] = useState(amountText(balance));
  return (
    <MoneyForm label="Save" onCancel={onCancel} onSubmit={() => onSave(toBalanceMinor(amount, true))}>
      <Field className="amount" label={`How much do you have now? (${currency})`} autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} />
    </MoneyForm>
  );
}

// The first tap asks, the second one deletes.
function DeleteButton({ name, onDelete }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return <button type="button" className="finance-icon" aria-label={`Delete ${name}`} onClick={() => setAsking(true)}><Trash2 size={15} aria-hidden="true" /></button>;
  return (
    <button type="button" className="finance-confirm" autoFocus disabled={busy} aria-label={`Confirm deleting ${name}`}
      onBlur={() => setAsking(false)}
      onClick={async () => { setBusy(true); await onDelete(); setBusy(false); setAsking(false); }}>Delete?</button>
  );
}

function WantForm({ initial, onSave, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [price, setPrice] = useState(initial?.price ? String(initial.price) : '');
  return (
    <MoneyForm label="Save" onCancel={onCancel} onSubmit={() => onSave({ title: title.trim(), price: wholePrice(price) })}>
      <Field className="wide" label="What" placeholder="New shoes" autoFocus required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Field className="amount" label="Price in ₸ (optional)" inputMode="decimal" placeholder="0" value={price} onChange={(e) => setPrice(e.target.value)} />
    </MoneyForm>
  );
}

// The same items as Tasks → Buy, so something added on either page shows on both.
function WantSection() {
  const [wants, setWants] = useState(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [open, setOpen] = useState(''); // '', 'new' or an item id

  useEffect(() => {
    let active = true;
    api.getTasks('buy').then((items) => {
      if (!active) return;
      setWants(items.filter((item) => !item.bought));
      setLoadError('');
    }).catch((cause) => { if (active) setLoadError(cause.message || 'Could not load this list.'); });
    return () => { active = false; };
  }, [revision]);

  const refresh = () => setRevision((value) => value + 1);
  const close = () => setOpen('');
  const save = (request) => async (payload) => {
    await request(payload);
    close();
    setActionError('');
    refresh();
  };
  const act = async (request) => {
    setActionError('');
    try { await request(); refresh(); }
    catch (cause) { setActionError(cause.message || 'Could not save. Please try again.'); }
  };
  const total = (wants || []).reduce((sum, item) => sum + (item.price || 0), 0);

  return (
    <section className="cockpit-section finance-panel finance-wants" aria-labelledby="finance-wants">
      <div className="finance-section-head">
        <h2 id="finance-wants">Want to spend on</h2>
        {open !== 'new' && <button type="button" className="finance-link" onClick={() => setOpen('new')}><Plus size={14} aria-hidden="true" /> Add</button>}
      </div>
      {open === 'new' && <WantForm onSave={save((payload) => api.createTask({ kind: 'buy', ...payload }))} onCancel={close} />}
      {actionError && <p className="form-error" role="alert">{actionError}</p>}
      {loadError && <div className="finance-notice" role="alert"><p className="form-error">{loadError}</p><button type="button" className="btn-secondary" onClick={refresh}>Try again</button></div>}
      {!wants && !loadError && <p className="finance-empty" role="status">Loading…</p>}
      {wants?.length === 0 && open !== 'new' && <p className="finance-empty">Nothing on the list.</p>}
      {total > 0 && <p className="finance-totals">Total <b>{money(total * 100)}</b></p>}
      {wants?.length > 0 && <ul className="finance-list">{wants.map((item) => (
        <li key={item.id}>
          {open === item.id ? <WantForm initial={item} onSave={save((payload) => api.updateTask(item.id, payload))} onCancel={close} /> : (
            <div className="finance-row">
              <div className="finance-row-text"><strong>{item.title}</strong></div>
              {item.price ? <b className="finance-amount">{money(item.price * 100)}</b> : null}
              <div className="finance-row-actions">
                <button type="button" className="finance-link" aria-label={`Mark ${item.title} as bought`} onClick={() => act(() => api.updateTask(item.id, { bought: true }))}>Bought</button>
                <button type="button" className="finance-icon" aria-label={`Edit ${item.title}`} onClick={() => setOpen(item.id)}><Pencil size={15} aria-hidden="true" /></button>
                <DeleteButton name={item.title} onDelete={() => act(() => api.deleteTask(item.id))} />
              </div>
            </div>
          )}
        </li>
      ))}</ul>}
    </section>
  );
}

export default function FinancePage() {
  const today = getLocalDateStr();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [open, setOpen] = useState(''); // which inline form is open, e.g. "pay-3"

  useEffect(() => {
    let active = true;
    const pages = Array.from({ length: limit / PAGE_SIZE }, (_, index) => api.getFinanceTransactions(month, index * PAGE_SIZE, PAGE_SIZE));
    // Balance, debts and income are always about now; only History follows the chosen month.
    const current = api.getFinanceOverview(thisMonth, today);
    const chosen = month === thisMonth ? current : api.getFinanceOverview(month, today);
    Promise.all([current, chosen, ...pages]).then(([overview, history, ...lists]) => {
      if (!active) return;
      setData({ month, overview, totals: history.month, entries: lists.flat(), hasMore: lists.at(-1).length === PAGE_SIZE });
      setLoadError('');
    }).catch((cause) => { if (active) setLoadError(cause.message || 'Could not load Finance.'); });
    return () => { active = false; };
  }, [month, thisMonth, today, revision, limit]);

  const refresh = () => setRevision((value) => value + 1);
  const save = (request) => async (...args) => {
    await request(...args);
    setOpen('');
    setActionError('');
    refresh();
  };
  const remove = async (request) => {
    setActionError('');
    try { await request(); refresh(); }
    catch (cause) { setActionError(cause.message || 'Could not delete. Please try again.'); }
  };
  const goToMonth = (next) => { setMonth(next); setLimit(PAGE_SIZE); setOpen(''); };

  const header = <header className="cockpit-date-banner finance-banner"><h1 className="cockpit-title">Finance</h1></header>;
  const errorNotice = loadError && (
    <div className="cockpit-section finance-panel finance-notice" role="alert"><p className="form-error">{loadError}</p><button type="button" className="btn-secondary" onClick={refresh}>Try again</button></div>
  );
  if (!data) return <div className="finance-page">{header}{errorNotice || <p className="cockpit-section finance-panel finance-empty" role="status">Loading…</p>}</div>;

  const { overview, entries } = data;
  const { currency } = overview.settings;
  const balance = totalBalance(overview.balances_minor);
  const payments = overview.payment_history;
  const bills = overview.obligations.filter((item) => item.kind === 'bill');
  const billsTotal = bills.reduce((sum, bill) => sum + bill.initial_minor, 0);
  const debts = overview.obligations.filter((debt) => debt.kind !== 'bill' && debt.remaining_minor > 0);
  const paidDebts = overview.obligations.filter((debt) => debt.kind !== 'bill' && debt.remaining_minor === 0);
  // One-time income leaves the list once it arrives; monthly income stays for next month.
  const income = overview.income_sources.filter((source) => source.active && !(source.frequency === 'one_time' && source.received_minor > 0));
  const expected = income.reduce((sum, source) => sum + (source.received_minor > 0 ? 0 : source.amount_minor), 0);
  const owed = debts.reduce((sum, debt) => sum + debt.remaining_minor, 0);
  const close = () => setOpen('');

  const deleteDebt = (debt) => remove(async () => {
    if (payments.some((payment) => payment.obligation_id === debt.id)) {
      throw new Error(`You already paid part of “${debt.title}”. To close it, edit it and set the amount left to 0.`);
    }
    await api.deleteFinanceObligation(debt.id);
  });

  const deleteBill = (bill) => remove(async () => {
    if (payments.some((payment) => payment.obligation_id === bill.id)) {
      throw new Error(`“${bill.title}” has payments in History. Delete those first, then delete it.`);
    }
    await api.deleteFinanceObligation(bill.id);
  });
  // Income that already arrived keeps its history, so it is switched off instead of deleted.
  const deleteIncome = (source) => remove(async () => {
    try { await api.deleteFinanceIncomeSource(source.id); }
    catch (cause) {
      if (!/received income/.test(cause.message)) throw cause;
      await api.updateFinanceIncomeSource(source.id, {
        title: source.title, amount_minor: source.amount_minor, frequency: source.frequency,
        expected_date: source.expected_date, arrival_note: source.arrival_note, active: false,
      });
    }
  });

  return (
    <div className="finance-page">
      {header}
      {errorNotice}

      <section className="cockpit-section finance-panel" aria-label="Balance">
        <div className="finance-balance">
          <div>
            <span className="finance-label">You have</span>
            <strong className={balance < 0 ? 'negative' : ''}>{money(balance, currency)}</strong>
          </div>
          {open !== 'balance' && <button type="button" className="finance-link" onClick={() => setOpen('balance')}><Pencil size={13} aria-hidden="true" /> Change</button>}
        </div>
        {open === 'balance' && <BalanceForm balance={balance} currency={currency} onCancel={close}
          onSave={save((wanted) => api.saveFinanceSettings(settingsForBalance(overview.settings, overview.balances_minor, wanted)))} />}
        {owed > 0 && <p className="finance-owed">You owe <b>{money(owed, currency)}</b></p>}
      </section>

      <section className="cockpit-section finance-panel" aria-labelledby="finance-add">
        <div className="finance-section-head"><h2 id="finance-add">Add</h2></div>
        <EntryForm currency={currency} onSave={save(api.createFinanceTransaction)} />
      </section>

      {actionError && <p className="cockpit-section finance-panel form-error" role="alert">{actionError}</p>}

      <section className="cockpit-section finance-panel finance-debts" aria-labelledby="finance-debts">
        <div className="finance-section-head">
          <h2 id="finance-debts">I owe</h2>
          {open !== 'debt-new' && <button type="button" className="finance-link" onClick={() => setOpen('debt-new')}><Plus size={14} aria-hidden="true" /> Add debt</button>}
        </div>
        {open === 'debt-new' && <DebtForm currency={currency} onSave={save(api.createFinanceObligation)} onCancel={close} />}
        {debts.length === 0 && open !== 'debt-new' && <p className="finance-empty">No debts.</p>}
        {debts.length > 0 && <ul className="finance-list">{debts.map((debt) => {
          const due = nextDueDate(debt);
          const part = nextPayment(debt);
          if (open === `debt-${debt.id}`) return <li key={debt.id}><DebtForm initial={debt} currency={currency} onSave={save((payload) => api.updateFinanceObligation(debt.id, payload))} onCancel={close} /></li>;
          return (
            <li key={debt.id}>
              <div className="finance-row">
                <div className="finance-row-text">
                  <strong>{debt.title}</strong>
                  {due && <small className={due < today ? 'late' : ''}>{due < today ? 'Was due' : 'Pay by'} {formatFriendlyDate(due)}</small>}
                </div>
                <b className="finance-amount">{money(debt.remaining_minor, currency)}</b>
                <div className="finance-row-actions">
                  {part && <button type="button" className="finance-link" aria-label={`Pay ${debt.title}`} onClick={() => setOpen(`pay-${debt.id}`)}>Pay</button>}
                  {canEditDebt(debt) && <button type="button" className="finance-icon" aria-label={`Edit ${debt.title}`} onClick={() => setOpen(`debt-${debt.id}`)}><Pencil size={15} aria-hidden="true" /></button>}
                  <DeleteButton name={debt.title} onDelete={() => deleteDebt(debt)} />
                </div>
              </div>
              {open === `pay-${debt.id}` && part && <PayForm part={part} currency={currency} onSave={save((payload) => api.payFinanceObligation(debt.id, payload))} onCancel={close} />}
            </li>
          );
        })}</ul>}
        {paidDebts.length > 0 && (
          <details className="finance-paid">
            <summary>Paid ({paidDebts.length})</summary>
            <ul className="finance-list">{paidDebts.map((debt) => (
              <li key={debt.id}>
                <div className="finance-row">
                  <div className="finance-row-text"><strong><Check size={14} aria-hidden="true" /> {debt.title}</strong></div>
                  <b className="finance-amount">{money(debt.initial_minor, currency)}</b>
                  <div className="finance-row-actions">
                    {!payments.some((payment) => payment.obligation_id === debt.id) && <DeleteButton name={debt.title} onDelete={() => deleteDebt(debt)} />}
                  </div>
                </div>
              </li>
            ))}</ul>
          </details>
        )}
      </section>

      <section className="cockpit-section finance-panel finance-debts" aria-labelledby="finance-bills">
        <div className="finance-section-head">
          <h2 id="finance-bills">Every month</h2>
          {open !== 'bill-new' && <button type="button" className="finance-link" onClick={() => setOpen('bill-new')}><Plus size={14} aria-hidden="true" /> Add</button>}
        </div>
        {open === 'bill-new' && <BillForm currency={currency} onSave={save(api.createFinanceObligation)} onCancel={close} />}
        {bills.length === 0 && open !== 'bill-new' && <p className="finance-empty">No monthly payments.</p>}
        {bills.length > 0 && <p className="finance-totals">Total <b>{money(billsTotal, currency)}</b> a month</p>}
        {bills.length > 0 && <ul className="finance-list">{bills.map((bill) => {
          const next = nextBill(bill, payments, thisMonth);
          const late = next.due_date && next.due_date < today;
          if (open === `bill-${bill.id}`) return <li key={bill.id}><BillForm initial={bill} currency={currency} onSave={save((payload) => api.updateFinanceObligation(bill.id, payload))} onCancel={close} /></li>;
          return (
            <li key={bill.id}>
              <div className="finance-row">
                <div className="finance-row-text">
                  <strong>{bill.title}</strong>
                  <small className={late ? 'late' : ''}>{next.due_date ? `${late ? 'Was due' : 'Pay by'} ${formatFriendlyDate(next.due_date)}` : `Next: ${monthName(next.bill_month)}`}{next.remaining_minor < bill.initial_minor ? ` · ${money(next.remaining_minor, currency)} left` : ''}</small>
                </div>
                <b className="finance-amount">{money(bill.initial_minor, currency)}</b>
                <div className="finance-row-actions">
                  <button type="button" className="finance-link" aria-label={`Pay ${bill.title} for ${monthName(next.bill_month)}`} onClick={() => setOpen(`pay-${bill.id}`)}>Pay</button>
                  <button type="button" className="finance-icon" aria-label={`Edit ${bill.title}`} onClick={() => setOpen(`bill-${bill.id}`)}><Pencil size={15} aria-hidden="true" /></button>
                  <DeleteButton name={bill.title} onDelete={() => deleteBill(bill)} />
                </div>
              </div>
              {open === `pay-${bill.id}` && <PayForm part={next} currency={currency} onSave={save((payload) => api.payFinanceObligation(bill.id, payload))} onCancel={close} />}
            </li>
          );
        })}</ul>}
      </section>

      <section className="cockpit-section finance-panel finance-income" aria-labelledby="finance-income">
        <div className="finance-section-head">
          <h2 id="finance-income">Future income</h2>
          {open !== 'income-new' && <button type="button" className="finance-link" onClick={() => setOpen('income-new')}><Plus size={14} aria-hidden="true" /> Add</button>}
        </div>
        {open === 'income-new' && <IncomeForm currency={currency} onSave={save(api.createFinanceIncomeSource)} onCancel={close} />}
        {income.length === 0 && open !== 'income-new' && <p className="finance-empty">Nothing expected.</p>}
        {expected > 0 && <p className="finance-totals">Expected <b className="positive">{money(expected, currency)}</b></p>}
        {income.length > 0 && <ul className="finance-list">{income.map((source) => {
          const received = source.received_minor > 0;
          const details = [source.frequency === 'monthly' && 'Every month', received && `Received for ${monthName(thisMonth)}`, source.arrival_note].filter(Boolean).join(' · ');
          if (open === `income-${source.id}`) return <li key={source.id}><IncomeForm initial={source} currency={currency} onSave={save((payload) => api.updateFinanceIncomeSource(source.id, payload))} onCancel={close} /></li>;
          return (
            <li key={source.id}>
              <div className="finance-row">
                <div className="finance-row-text"><strong>{source.title}</strong>{details && <small>{details}</small>}</div>
                <b className="finance-amount">{money(source.amount_minor, currency)}</b>
                <div className="finance-row-actions">
                  {!received && <button type="button" className="finance-link" aria-label={`Mark ${source.title} as received`} onClick={() => setOpen(`receive-${source.id}`)}>Received</button>}
                  <button type="button" className="finance-icon" aria-label={`Edit ${source.title}`} onClick={() => setOpen(`income-${source.id}`)}><Pencil size={15} aria-hidden="true" /></button>
                  <DeleteButton name={source.title} onDelete={() => deleteIncome(source)} />
                </div>
              </div>
              {open === `receive-${source.id}` && <ReceiveForm source={source} month={thisMonth} currency={currency} onSave={save((payload) => api.receiveFinanceIncome(source.id, payload))} onCancel={close} />}
            </li>
          );
        })}</ul>}
      </section>

      <WantSection />

      <section className="cockpit-section finance-panel" aria-labelledby="finance-history">
        <div className="finance-section-head">
          <h2 id="finance-history">History</h2>
          <div className="finance-month">
            <button type="button" className="finance-icon" aria-label="Previous month" onClick={() => goToMonth(shiftMonth(month, -1))}><ChevronLeft size={17} aria-hidden="true" /></button>
            <span aria-live="polite">{monthLabel(month)}</span>
            <button type="button" className="finance-icon" aria-label="Next month" disabled={month >= thisMonth} onClick={() => goToMonth(shiftMonth(month, 1))}><ChevronRight size={17} aria-hidden="true" /></button>
          </div>
        </div>
        {data.month !== month ? <p className="finance-empty" role="status">Loading…</p> : <>
          {entries.length > 0 && <p className="finance-totals">Received <b className="positive">{money(data.totals.income_minor, currency)}</b> · Spent <b>{money(data.totals.expenses_minor, currency)}</b></p>}
          {entries.length === 0 && <p className="finance-empty">Nothing this month.</p>}
          {entries.length > 0 && <ul className="finance-list">{entries.map((entry) => {
            if (open === `entry-${entry.id}`) return <li key={entry.id}><EntryForm initial={entry} currency={currency} onSave={save((payload) => api.updateFinanceTransaction(entry.id, payload))} onCancel={close} /></li>;
            const editable = entry.kind !== 'transfer' && !entry.obligation_id;
            return (
              <li key={entry.id}>
                <div className="finance-row">
                  <div className="finance-row-text"><strong>{entry.title}</strong><small>{formatFriendlyDate(entry.date)}</small></div>
                  <b className={`finance-amount ${entry.kind === 'income' ? 'positive' : ''}`}>{entry.kind === 'income' ? '+' : entry.kind === 'expense' ? '−' : ''}{money(entry.amount_minor, currency)}</b>
                  <div className="finance-row-actions">
                    {editable && <button type="button" className="finance-icon" aria-label={`Edit ${entry.title}`} onClick={() => setOpen(`entry-${entry.id}`)}><Pencil size={15} aria-hidden="true" /></button>}
                    <DeleteButton name={entry.title} onDelete={() => remove(() => api.deleteFinanceTransaction(entry.id))} />
                  </div>
                </div>
              </li>
            );
          })}</ul>}
          {data.hasMore && <button type="button" className="btn-secondary finance-more" onClick={() => setLimit((value) => value + PAGE_SIZE)}>Show more</button>}
        </>}
      </section>
    </div>
  );
}
