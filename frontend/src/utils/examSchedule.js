// Helpers for the optional exam schedule: dates are local YYYY-MM-DD, times local HH:MM.

const pad = (value) => String(value).padStart(2, '0');

export const localDateString = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const parseDate = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

/** "Tue 15 Dec" */
export function formatExamDate(value) {
  if (!value) return '';
  return parseDate(value).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "10:00–12:00", "13:00" or "" */
export function formatExamTime({ start_time: start, end_time: end }) {
  if (!start) return '';
  return end ? `${start}–${end}` : start;
}

/** "Tue 15 Dec · 10:00–12:00" */
export function formatExamWhen(exam) {
  return [formatExamDate(exam.exam_date), formatExamTime(exam)].filter(Boolean).join(' · ');
}

/** Whole days from today to the exam date; negative once it has passed. */
export function daysUntil(value, today = localDateString()) {
  return Math.round((parseDate(value) - parseDate(today)) / 86400000);
}

/** "Today", "Tomorrow", "In 3 days", "Passed" */
export function countdownLabel(value, today = localDateString()) {
  const days = daysUntil(value, today);
  if (days < 0) return 'Passed';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

/** Dated exams first, earliest first; undated ones keep their saved order after them. */
export function sortBySchedule(exams) {
  return [...exams].sort((a, b) => {
    if (a.exam_date && b.exam_date) {
      return `${a.exam_date} ${a.start_time || '99:99'}`.localeCompare(`${b.exam_date} ${b.start_time || '99:99'}`)
        || a.position - b.position;
    }
    if (a.exam_date || b.exam_date) return a.exam_date ? -1 : 1;
    return a.position - b.position || a.id - b.id;
  });
}

/** The next exam not yet marked done, today or later. */
export function nextExam(exams, today = localDateString()) {
  return sortBySchedule(exams).find((exam) => exam.exam_date && !exam.exam_done && exam.exam_date >= today) || null;
}

/** Sorted exams grouped by date: [{ date, exams }], with undated exams last under date null. */
export function groupByDay(exams) {
  const groups = [];
  for (const exam of sortBySchedule(exams)) {
    const date = exam.exam_date || null;
    const last = groups[groups.length - 1];
    if (last && last.date === date) last.exams.push(exam);
    else groups.push({ date, exams: [exam] });
  }
  return groups;
}

/** Every day from the first to the last exam (at most `limit` days), with that day's exams. */
export function examWeek(exams, limit = 21) {
  const dated = sortBySchedule(exams).filter((exam) => exam.exam_date);
  if (!dated.length) return [];
  const first = parseDate(dated[0].exam_date);
  const span = Math.min(daysUntil(dated[dated.length - 1].exam_date, dated[0].exam_date) + 1, limit);
  return Array.from({ length: span }, (_, offset) => {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + offset);
    const date = localDateString(day);
    return { date, exams: dated.filter((exam) => exam.exam_date === date) };
  });
}
