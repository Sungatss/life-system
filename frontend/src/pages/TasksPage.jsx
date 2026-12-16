import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Search, Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import ProgressCard from '../components/ProgressCard';
import QuickAdd from '../components/tasks/QuickAdd';
import ItemRow from '../components/tasks/ItemRow';
import ItemPanel from '../components/tasks/ItemPanel';
import TodayTab from '../components/tasks/TodayTab';
import InboxTab from '../components/tasks/InboxTab';
import ProjectsTab from '../components/tasks/ProjectsTab';
import GoalsTab from '../components/tasks/GoalsTab';
import BuyTab from '../components/tasks/BuyTab';
import { AreaChips } from '../components/tasks/parts';
import { SHOW_GOALS, isShownKind, searchItems, tabCounts } from '../utils/items';
import { getLocalDateStr } from '../utils/date';
import './TasksPage.css';

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'projects', label: 'Projects' },
  ...(SHOW_GOALS ? [{ id: 'goals', label: 'Goals' }] : []),
  { id: 'buy', label: 'Buy' },
];
const TAB_KEY = 'life-system-tasks-tab';
const NOTICE_KEY = 'life-system-tasks-reorganized-seen';
// Inbox, Projects and Goals also have sidebar links; the other tabs live under "Tasks".
const SIDEBAR_TABS = new Set(['inbox', 'projects', ...(SHOW_GOALS ? ['goals'] : [])]);
const routeFor = (tab) => (SIDEBAR_TABS.has(tab) ? tab : 'tasks');
const tabFor = (route) => {
  if (SIDEBAR_TABS.has(route)) return route;
  const saved = localStorage.getItem(TAB_KEY);
  return saved === 'buy' || saved === 'today' ? saved : 'today';
};

export default function TasksPage({ route = 'tasks', onRouteChange = () => {} }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState(() => tabFor(route));
  const [area, setArea] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [openProjectId, setOpenProjectId] = useState(null);
  const [notice, setNotice] = useState(false);
  const searchRef = useRef(null);
  const today = getLocalDateStr();

  // The sidebar route decides the tab when it changes (Inbox / Projects / Goals links).
  const [lastRoute, setLastRoute] = useState(route);
  if (route !== lastRoute) {
    setLastRoute(route);
    if (routeFor(tab) !== route) setTab(tabFor(route));
  }

  // Counts changes made on this page. A list that was requested before a change landed is
  // stale: showing it would bring back a deleted item or hide one just added, so fetch again.
  const changeCount = useRef(0);
  const noteChange = () => { changeCount.current += 1; };

  const loadItems = useCallback(async () => {
    try {
      let data;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const before = changeCount.current;
        data = await api.getTasks();
        if (changeCount.current === before) break;
      }
      setItems(data.filter((item) => isShownKind(item.kind)));
      setLoadError('');
    } catch {
      setLoadError('Could not load your items. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(loadItems);
    if (!localStorage.getItem(NOTICE_KEY)) {
      api.getTasksMigrationNotice().then((data) => {
        if (data.migrated && data.inbox_count > 0) setNotice(true);
        else if (data.migrated) localStorage.setItem(NOTICE_KEY, '1');
      }).catch(() => {});
    }
  }, [loadItems]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const selectTab = (next) => {
    setTab(next);
    setOpenProjectId(null);
    localStorage.setItem(TAB_KEY, next);
    onRouteChange(routeFor(next));
  };

  const replace = (updated) => {
    noteChange();
    setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  };

  const create = async (payload) => {
    const created = await api.createTask(payload);
    noteChange();
    setItems((current) => [created, ...current]);
    return created;
  };

  const update = async (item, changes) => {
    const updated = await api.updateTask(item.id, changes);
    noteChange();
    // Changing what a project or goal is can unlink other items, so reload everything.
    if (changes.kind && (item.kind === 'project' || item.kind === 'goal')) await loadItems();
    else if (changes.title !== undefined && (item.kind === 'project')) await loadItems();
    else replace(updated);
    return updated;
  };

  const toggle = async (item, value) => {
    try {
      await update(item, item.kind === 'buy' ? { bought: value } : { completed: value });
      return true;
    } catch {
      return false;
    }
  };

  const remove = async (item) => {
    await api.deleteTask(item.id);
    noteChange();
    setSelectedId(null);
    if (item.kind === 'project' || item.kind === 'goal') {
      if (openProjectId === item.id) setOpenProjectId(null);
      await loadItems();
    } else {
      setItems((current) => current.filter((other) => other.id !== item.id));
    }
  };

  const clearBought = async (bought) => {
    for (const item of bought) {
      try { await api.deleteTask(item.id); } catch { /* Leave it in the list; the reload shows what remains. */ }
    }
    noteChange();
    await loadItems();
  };

  const openProject = (id) => {
    if (tab !== 'projects') selectTab('projects');
    setOpenProjectId(id);
  };

  const counts = useMemo(() => tabCounts(items, today), [items, today]);
  const filtered = area ? items.filter((item) => item.area === area) : items;
  const results = searchItems(items, query);
  const selected = items.find((item) => item.id === selectedId);
  const rowProps = { today, onToggle: toggle, onOpen: (item) => setSelectedId(item.id), onOpenProject: openProject };
  const showAreas = !query && (tab === 'today' || (tab === 'projects' && !openProjectId));

  const dismissNotice = () => {
    setNotice(false);
    localStorage.setItem(NOTICE_KEY, '1');
  };

  return (
    <div className="tasks-page">
      <ProgressCard slim />

      {notice && (
        <div className="reorganized-banner" role="status">
          <Sparkles size={17} aria-hidden="true" />
          <span>Tasks reorganized — {counts.inbox} item{counts.inbox === 1 ? '' : 's'} in Inbox to sort.</span>
          <button type="button" className="inbox-action-btn" onClick={() => { selectTab('inbox'); dismissNotice(); }}>Open Inbox</button>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismissNotice}><X size={16} /></button>
        </div>
      )}

      <section className="cockpit-section items-workspace" aria-label="Tasks">
        <QuickAdd onCreate={create} />

        <div className="items-toolbar">
          <div className="items-tabs" role="tablist" aria-label="Views">
            {TABS.map((option) => (
              <button key={option.id} type="button" role="tab" aria-selected={tab === option.id && !query}
                className={tab === option.id && !query ? 'active' : ''} onClick={() => { setQuery(''); setSearchOpen(false); selectTab(option.id); }}>
                {option.label}<span className="tab-count">{counts[option.id]}</span>
              </button>
            ))}
          </div>
          <div className={`items-search${searchOpen ? ' open' : ''}`}>
            {searchOpen ? (
              <>
                <Search size={16} aria-hidden="true" />
                <input ref={searchRef} type="search" value={query} placeholder="Search everything"
                  aria-label="Search all items" onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Escape') { setQuery(''); setSearchOpen(false); } }} />
                <button type="button" className="icon-btn" aria-label="Close search" onClick={() => { setQuery(''); setSearchOpen(false); }}><X size={16} /></button>
              </>
            ) : (
              <button type="button" className="icon-btn" aria-label="Search" onClick={() => setSearchOpen(true)}><Search size={18} /></button>
            )}
          </div>
        </div>

        {showAreas && <AreaChips value={area} onChange={setArea} allowAll label="Filter by area" size="small" />}

        {loadError ? (
          <div className="items-empty error-state" role="alert">
            <CircleAlert size={22} aria-hidden="true" /><p>{loadError}</p>
            <button type="button" className="btn-secondary" onClick={() => { setLoading(true); loadItems(); }}>Retry</button>
          </div>
        ) : loading ? (
          <div className="items-empty"><p>Loading…</p></div>
        ) : query.trim() ? (
          results.length ? <ul className="item-list">{results.map((item) => <ItemRow key={item.id} item={item} {...rowProps} showKind />)}</ul>
            : <div className="items-empty"><p>Nothing matches “{query.trim()}”.</p></div>
        ) : tab === 'today' ? <TodayTab items={filtered} rowProps={rowProps} />
          : tab === 'inbox' ? <InboxTab items={items} rowProps={rowProps} onConvert={update} onDelete={remove} />
            : tab === 'projects' ? <ProjectsTab items={items} area={area} rowProps={rowProps} onCreate={create} openProjectId={openProjectId} onOpenProject={setOpenProjectId} />
              : tab === 'goals' ? <GoalsTab items={items} rowProps={rowProps} onUpdate={update} />
                : <BuyTab items={items} rowProps={rowProps} onClear={clearBought} />}
      </section>

      {selected && (
        <ItemPanel key={selected.id} item={selected} items={items} onUpdate={update} onDelete={remove} onReplace={replace}
          onClose={() => setSelectedId(null)} />
      )}
    </div>
  );
}
