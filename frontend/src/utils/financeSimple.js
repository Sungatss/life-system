import { toMinor } from './financeMoney.js';

// The Finance page shows one balance and a plain list of debts. These helpers map
// that onto the API, which stores an opening balance and optional installments.

export function totalBalance(balances) {
  return Object.values(balances).reduce((sum, amount) => sum + amount, 0);
}

// "I have X right now" becomes the opening balance that makes today's total equal X.
export function settingsForBalance(settings, balances, wantedMinor) {
  return { ...settings, opening_cash_minor: settings.opening_cash_minor + wantedMinor - totalBalance(balances) };
}

// The next unpaid part of a debt, which is what a payment is recorded against.
export function nextPayment(debt) {
  return debt.schedule.find((part) => part.remaining_minor > 0) || null;
}

export function nextDueDate(debt) {
  const dates = debt.schedule.filter((part) => part.remaining_minor > 0 && part.due_date).map((part) => part.due_date);
  return dates.sort()[0] || null;
}

// Monthly bills and debts split into several installments have no single amount to edit.
export function canEditDebt(debt) {
  return debt.kind !== 'bill' && debt.schedule.filter((part) => part.id).length < 2;
}

export function debtPayload(debt, { title, leftMinor, dueDate }) {
  if (!debt) {
    return { title, kind: 'debt', initial_minor: leftMinor, due_date: dueDate || null };
  }
  const initial = debt.initial_minor - debt.remaining_minor + leftMinor;
  if (initial <= 0) throw new Error('Enter an amount greater than zero, or delete this debt.');
  const part = debt.schedule.find((item) => item.id);
  const partAmount = initial - debt.historical_paid_minor;
  return {
    title,
    kind: debt.kind,
    initial_minor: initial,
    historical_paid_minor: debt.historical_paid_minor,
    due_date: dueDate || null,
    urgent: debt.urgent,
    recurrence: debt.recurrence,
    terms: debt.terms,
    schedule: part && partAmount > 0 ? [{ id: part.id, label: part.label, amount_minor: partAmount, due_date: dueDate || null }] : [],
  };
}

// Buy items keep an optional price in whole tenge, not minor units.
export function wholePrice(text) {
  return text.trim() ? Math.round(toMinor(text) / 100) : null;
}

export function shiftMonth(month, offset) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(year, number - 1 + offset, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// The same day in `month`, or that month's last day when it is shorter.
export function dayInMonth(anchorDate, month) {
  const [year, number] = month.split('-').map(Number);
  const day = Math.min(Number(anchorDate.slice(8)), new Date(year, number, 0).getDate());
  return `${month}-${String(day).padStart(2, '0')}`;
}

// The first month of a monthly payment that is not fully paid yet, from its recorded payments.
export function nextBill(bill, payments, thisMonth) {
  const paidByMonth = {};
  for (const payment of payments) {
    if (payment.obligation_id === bill.id) paidByMonth[payment.bill_month] = (paidByMonth[payment.bill_month] || 0) + payment.amount_minor;
  }
  let month = bill.due_date ? bill.due_date.slice(0, 7) : thisMonth;
  while ((paidByMonth[month] || 0) >= bill.initial_minor) month = shiftMonth(month, 1);
  return {
    id: null,
    bill_month: month,
    remaining_minor: bill.initial_minor - (paidByMonth[month] || 0),
    due_date: bill.due_date ? dayInMonth(bill.due_date, month) : null,
  };
}

export function billPayload({ title, amountMinor, dueDate }) {
  return { title, kind: 'bill', recurrence: 'monthly', initial_minor: amountMinor, due_date: dueDate || null };
}
