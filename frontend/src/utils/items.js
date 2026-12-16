// Shared rules for the five kinds of item on the Tasks page.

export const AREAS = [
  { id: 'work', label: 'Work', tag: 'work', color: '#4f86f7' },
  { id: 'university', label: 'University', tag: 'uni', color: '#9b6dd6' },
  { id: 'tomorrow_school', label: 'Tomorrow School', tag: 'ts', color: '#e07b39' },
  { id: 'personal', label: 'Personal', tag: 'personal', color: '#3fb68b' },
  { id: 'money', label: 'Money', tag: 'money', color: '#d4a020' },
];
export const areaById = Object.fromEntries(AREAS.map((area) => [area.id, area]));

export const KINDS = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'task', label: 'Task' },
  { id: 'project', label: 'Project' },
  { id: 'goal', label: 'Goal' },
  { id: 'buy', label: 'Buy' },
];
// Goals are switched off for now. Saved goals stay in the database and existing project links
// are kept; set this to true to bring back the tab, sidebar link and menus.
export const SHOW_GOALS = false;
export const isShownKind = (kind) => SHOW_GOALS || kind !== 'goal';
export const kindLabel = Object.fromEntries(KINDS.map((kind) => [kind.id, kind.label]));
export const WHEN = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'later', label: 'Later' },
];
export const STATUSES = {
  project: [{ id: 'active', label: 'Active' }, { id: 'paused', label: 'Paused' }, { id: 'done', label: 'Done' }],
  goal: [{ id: 'active', label: 'Active' }, { id: 'someday', label: 'Someday' }, { id: 'done', label: 'Done' }],
};
export const MAX_ACTIVE_GOALS = 3;
export const needsArea = (kind) => kind === 'task' || kind === 'project';

const BUY_PREFIX = /^(?:надо\s+купить|купить|buy)\s+/i;
const TAG = /(^|\s)#([\p{L}\p{N}_-]+)/gu;
const tagToArea = Object.fromEntries(AREAS.map((area) => [area.tag, area.id]));

/**
 * Reads the optional prefixes in quick add:
 * "buy …" / "купить …" → buy, "!…" → task for today, "#work #uni #ts #personal #money" → task in that area.
 * An explicitly chosen kind wins over the prefixes; plain text goes to the Inbox.
 */
export function parseQuickAdd(text, explicitKind = null) {
  let title = text.trim();
  let kind = null;
  let when = null;
  let area = null;

  if (BUY_PREFIX.test(title)) {
    title = title.replace(BUY_PREFIX, '');
    kind = 'buy';
  } else if (title.startsWith('!')) {
    title = title.replace(/^!+\s*/, '');
    kind = 'task';
    when = 'today';
  }
  title = title.replace(TAG, (match, space, tag) => {
    const found = tagToArea[tag.toLowerCase()];
    if (!found) return match;
    area = area || found;
    return space;
  }).replace(/\s{2,}/g, ' ').trim();
  if (area && !kind) kind = 'task';

  kind = explicitKind || kind || 'inbox';
  if (!needsArea(kind)) area = null;
  if (kind !== 'task') when = null;
  return { kind, title, area, when };
}

const isOpenTask = (item) => item.kind === 'task' && !item.completed;
const localDate = (stamp) => {
  if (!stamp) return null;
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp) ? stamp : `${stamp}Z`);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const isOverdue = (item, today) => Boolean(!item.completed && item.due_date && item.due_date < today);
export const isForToday = (item, today) => isOpenTask(item) && (item.when === 'today' || Boolean(item.due_date && item.due_date <= today));

/** Today: planned, due or overdue tasks. This week: the rest planned for the week. Done today: finished today. */
export function todaySections(items, today) {
  const sortToday = (a, b) => Number(isOverdue(b, today)) - Number(isOverdue(a, today))
    || (a.due_date || '9999').localeCompare(b.due_date || '9999');
  return {
    today: items.filter((item) => isForToday(item, today)).sort(sortToday),
    week: items.filter((item) => isOpenTask(item) && item.when === 'week' && !isForToday(item, today)),
    done: items.filter((item) => (item.kind === 'task' || item.kind === 'project') && item.completed
      && localDate(item.completed_at) === today),
  };
}

export function projectProgress(project, items) {
  const tasks = items.filter((item) => item.kind === 'task' && item.project_id === project.id);
  const done = tasks.filter((item) => item.completed).length;
  const open = tasks.filter((item) => !item.completed);
  const next = open.find((item) => item.when === 'today') || open.find((item) => item.due_date) || open[open.length - 1] || null;
  return { done, total: tasks.length, next };
}

export function tabCounts(items, today) {
  return {
    today: items.filter((item) => isForToday(item, today)).length,
    inbox: items.filter((item) => item.kind === 'inbox').length,
    projects: items.filter((item) => item.kind === 'project' && item.status === 'active').length,
    goals: items.filter((item) => item.kind === 'goal' && item.status === 'active').length,
    buy: items.filter((item) => item.kind === 'buy' && !item.bought).length,
  };
}

export function searchItems(items, query) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return items.filter((item) => [item.title, item.notes, item.project_name, kindLabel[item.kind], areaById[item.area]?.label,
    ...(item.checklist || []).map((step) => step.title)]
    .some((value) => String(value || '').toLocaleLowerCase().includes(needle)));
}
