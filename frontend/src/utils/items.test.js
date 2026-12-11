import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuickAdd, projectProgress, searchItems, tabCounts, todaySections } from './items.js';

test('plain text goes to the Inbox', () => {
  assert.deepEqual(parseQuickAdd('  Call the bank  '), { kind: 'inbox', title: 'Call the bank', area: null, when: null });
});

test('buy prefixes make shopping items in English and Russian', () => {
  assert.deepEqual(parseQuickAdd('buy milk'), { kind: 'buy', title: 'milk', area: null, when: null });
  assert.equal(parseQuickAdd('Купить хлеб').title, 'хлеб');
  assert.equal(parseQuickAdd('надо купить подарок').kind, 'buy');
  assert.equal(parseQuickAdd('buyer persona').kind, 'inbox');
});

test('! makes a task for today and #tags pick the area', () => {
  assert.deepEqual(parseQuickAdd('!send report #work'), { kind: 'task', title: 'send report', area: 'work', when: 'today' });
  assert.deepEqual(parseQuickAdd('essay draft #uni'), { kind: 'task', title: 'essay draft', area: 'university', when: null });
  assert.equal(parseQuickAdd('lab #ts').area, 'tomorrow_school');
  assert.deepEqual(parseQuickAdd('note #unknown'), { kind: 'inbox', title: 'note #unknown', area: null, when: null });
});

test('an explicitly chosen kind wins and drops fields it cannot use', () => {
  assert.deepEqual(parseQuickAdd('Graduate #uni', 'goal'), { kind: 'goal', title: 'Graduate', area: null, when: null });
  assert.deepEqual(parseQuickAdd('!Thesis #uni', 'project'), { kind: 'project', title: 'Thesis', area: 'university', when: null });
});

const today = '2026-12-11';
const task = (id, fields) => ({ id, kind: 'task', title: `t${id}`, completed: false, when: 'later', ...fields });

test('today shows planned, due and overdue tasks, overdue first; done today is separate', () => {
  const items = [
    task(1, { when: 'today' }),
    task(2, { due_date: '2026-12-01' }),
    task(3, { due_date: today }),
    task(4, { when: 'week' }),
    task(5, { due_date: '2026-12-20' }),
    task(6, { completed: true, completed_at: `${today}T08:00:00` }),
    task(7, { completed: true, completed_at: '2026-12-01T08:00:00' }),
    { id: 8, kind: 'inbox', title: 'idea', completed: false },
  ];
  const sections = todaySections(items, today);
  assert.deepEqual(sections.today.map((item) => item.id), [2, 3, 1]);
  assert.deepEqual(sections.week.map((item) => item.id), [4]);
  assert.deepEqual(sections.done.map((item) => item.id), [6]);
  assert.deepEqual(tabCounts(items, today), { today: 3, inbox: 1, projects: 0, goals: 0, buy: 0 });
});

test('project progress counts its tasks and suggests the next one', () => {
  const project = { id: 10, kind: 'project' };
  const items = [task(1, { project_id: 10, completed: true }), task(2, { project_id: 10 }), task(3, { project_id: 10, when: 'today' }), task(4)];
  const progress = projectProgress(project, items);
  assert.deepEqual([progress.done, progress.total, progress.next.id], [1, 3, 3]);
});

test('search looks through every kind', () => {
  const items = [task(1, { title: 'Essay', notes: '' }), { id: 2, kind: 'buy', title: 'Milk', checklist: [] }];
  assert.deepEqual(searchItems(items, 'milk').map((item) => item.id), [2]);
  assert.deepEqual(searchItems(items, '  '), []);
});
