import test from 'node:test';
import assert from 'node:assert/strict';
import { daysBetween, formatDueLabel } from './date.js';

test('counts whole calendar days across months and years', () => {
  assert.equal(daysBetween('2026-11-30', '2026-12-02'), 2);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-12-02', '2026-11-28'), -4);
});

test('labels due dates relative to today', () => {
  const today = '2026-12-02'; // Wednesday
  assert.equal(formatDueLabel('2026-12-02', today), 'Today');
  assert.equal(formatDueLabel('2026-12-03', today), 'Tomorrow');
  assert.equal(formatDueLabel('2026-12-01', today), 'Yesterday');
  assert.equal(formatDueLabel('2026-12-05', today), 'Sat');
  assert.equal(formatDueLabel('2026-12-09', today), 'Dec 9');
  assert.equal(formatDueLabel('2026-11-28', today), 'Nov 28');
  assert.equal(formatDueLabel('2027-01-15', today), 'Jan 15, 2027');
  assert.equal(formatDueLabel('someday', today), 'someday');
});
