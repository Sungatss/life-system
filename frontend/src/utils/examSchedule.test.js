import assert from 'node:assert/strict';
import test from 'node:test';
import { countdownLabel, daysUntil, formatExamTime, formatExamWhen, nextExam, sortBySchedule } from './examSchedule.js';

const exam = (id, fields = {}) => ({ id, position: id, exam_done: false, exam_date: null, start_time: null, end_time: null, ...fields });

test('formats the date and time range', () => {
  assert.equal(formatExamWhen(exam(1, { exam_date: '2026-12-15', start_time: '10:00', end_time: '12:00' })), 'Tue 15 Dec · 10:00–12:00');
  assert.equal(formatExamTime(exam(1, { start_time: '13:00' })), '13:00');
  assert.equal(formatExamWhen(exam(1)), '');
});

test('counts whole days across a month boundary', () => {
  assert.equal(daysUntil('2027-01-02', '2026-12-31'), 2);
  assert.equal(countdownLabel('2026-12-15', '2026-12-15'), 'Today');
  assert.equal(countdownLabel('2026-12-16', '2026-12-15'), 'Tomorrow');
  assert.equal(countdownLabel('2026-12-22', '2026-12-15'), 'In 7 days');
  assert.equal(countdownLabel('2026-12-14', '2026-12-15'), 'Passed');
});

test('sorts by date and time, undated last in saved order', () => {
  const sorted = sortBySchedule([
    exam(1),
    exam(2, { exam_date: '2026-12-21', start_time: '14:00' }),
    exam(3, { exam_date: '2026-12-15', start_time: '13:00' }),
    exam(4, { exam_date: '2026-12-21', start_time: '10:00' }),
    exam(5, { exam_date: '2026-12-15', start_time: '10:00' }),
    exam(0),
  ]);
  assert.deepEqual(sorted.map((item) => item.id), [5, 3, 4, 2, 0, 1]);
});

test('next exam skips finished and past ones', () => {
  const exams = [
    exam(1, { exam_date: '2026-12-14' }),
    exam(2, { exam_date: '2026-12-15', exam_done: true }),
    exam(3, { exam_date: '2026-12-17' }),
  ];
  assert.equal(nextExam(exams, '2026-12-15').id, 3);
  assert.equal(nextExam([exam(1)], '2026-12-15'), null);
});
