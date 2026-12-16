import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canEditDebt, debtPayload, nextDueDate, nextPayment, settingsForBalance, shiftMonth, totalBalance, wholePrice } from './financeSimple.js';

const debt = (extra = {}) => ({
  id: 1, title: 'Loan', kind: 'debt', initial_minor: 10000, remaining_minor: 10000, historical_paid_minor: 0,
  due_date: null, urgent: false, recurrence: null, terms: '', schedule: [], ...extra,
});

test('setting the current balance keeps entries and moves only the opening balance', () => {
  const settings = { currency: 'KZT', opening_cash_minor: 5000, opening_emergency_minor: 200 };
  const balances = { cash: -1000, emergency: 200, investment: 0 };
  const saved = settingsForBalance(settings, balances, 9000);
  assert.equal(totalBalance(balances), -800);
  assert.equal(saved.opening_cash_minor, 14800);
  assert.equal(saved.opening_emergency_minor, 200);
  // Entries changed cash by -6000; opening + entries + other funds is the wanted total.
  assert.equal(saved.opening_cash_minor - 6000 + 200, 9000);
});

test('a new debt needs only a name and an amount', () => {
  assert.deepEqual(debtPayload(null, { title: 'Ann', leftMinor: 500, dueDate: '' }),
    { title: 'Ann', kind: 'debt', initial_minor: 500, due_date: null });
});

test('editing the amount left preserves what was already paid', () => {
  const partlyPaid = debt({ remaining_minor: 4000, historical_paid_minor: 1000,
    schedule: [{ id: 7, label: 'Payment', amount_minor: 9000, remaining_minor: 4000, due_date: null }] });
  const payload = debtPayload(partlyPaid, { title: 'Loan', leftMinor: 2500, dueDate: '2026-12-31' });
  assert.equal(payload.initial_minor, 8500);
  assert.equal(payload.historical_paid_minor, 1000);
  assert.deepEqual(payload.schedule, [{ id: 7, label: 'Payment', amount_minor: 7500, due_date: '2026-12-31' }]);
});

test('zero left closes a part-paid debt but is refused when nothing was paid', () => {
  assert.equal(debtPayload(debt({ remaining_minor: 4000 }), { title: 'Loan', leftMinor: 0 }).initial_minor, 6000);
  assert.throws(() => debtPayload(debt(), { title: 'Loan', leftMinor: 0 }), /greater than zero/);
});

test('payments go to the next unpaid part and due dates ignore paid parts', () => {
  const parts = debt({ schedule: [
    { id: 1, remaining_minor: 0, due_date: '2026-01-01' },
    { id: 2, remaining_minor: 300, due_date: '2026-03-01' },
    { id: 3, remaining_minor: 300, due_date: '2026-02-01' },
  ] });
  assert.equal(nextPayment(parts).id, 2);
  assert.equal(nextDueDate(parts), '2026-02-01');
  assert.equal(nextPayment(debt()), null);
  assert.equal(nextDueDate(debt()), null);
});

test('only plain debts can be edited as one amount', () => {
  assert.equal(canEditDebt(debt()), true);
  assert.equal(canEditDebt(debt({ schedule: [{ id: 1 }] })), true);
  assert.equal(canEditDebt(debt({ schedule: [{ id: 1 }, { id: 2 }] })), false);
  assert.equal(canEditDebt(debt({ kind: 'bill' })), false);
});

test('months move across a year boundary', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('a wanted item can have no price or a price in whole tenge', () => {
  assert.equal(wholePrice('  '), null);
  assert.equal(wholePrice('15 000'), 15000);
  assert.equal(wholePrice('99.50'), 100);
  assert.throws(() => wholePrice('abc'));
});
