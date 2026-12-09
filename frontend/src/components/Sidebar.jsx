import { Calendar, CalendarDays, Flame, FolderKanban, GraduationCap, Inbox, ListTodo, PanelLeftClose, PanelLeftOpen, Settings, Target, Wallet } from 'lucide-react';

// Pages used every day come first; longer-horizon planning sits in its own group.
const groups = [
  {
    id: 'daily', label: 'Daily', items: [
      { id: 'today', label: 'Today', icon: Calendar },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
      { id: 'tasks', label: 'Tasks', icon: ListTodo },
      { id: 'habits', label: 'Habits', icon: Flame },
      { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    id: 'planning', label: 'Planning', items: [
      { id: 'projects', label: 'Projects', icon: FolderKanban },
      { id: 'goals', label: 'Goals', icon: Target },
      { id: 'exams', label: 'Exams', icon: GraduationCap },
      { id: 'finance', label: 'Finance', icon: Wallet },
    ],
  },
];

export default function Sidebar({ activeTab, expanded, hiddenPages, onNavigate, onToggle }) {
  return (
    <aside className="app-sidebar" aria-label="Sidebar">
      <div className="sidebar-top">
        <button type="button" className="brand" onClick={() => onNavigate('today')} aria-label="Lock In home" title="Lock In home">
          <span className="brand-label">Lock In</span>
        </button>
        <button
          type="button"
          className="sidebar-toggle icon-btn"
          onClick={onToggle}
          aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={expanded}
          aria-controls="sidebar-content"
          title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {expanded ? <PanelLeftClose size={18} aria-hidden="true" /> : <PanelLeftOpen size={18} aria-hidden="true" />}
        </button>
      </div>
      <div className="sidebar-content" id="sidebar-content">
      <nav className="sidebar-nav" id="main-navigation" aria-label="Main navigation">
        {groups.map((group) => {
          const visible = group.items.filter(({ id }) => !hiddenPages.includes(id));
          if (!visible.length) return null;
          return (
            <div className="sidebar-group" role="group" aria-labelledby={`sidebar-group-${group.id}`} key={group.id}>
              <span className="sidebar-section-label" id={`sidebar-group-${group.id}`}>{group.label}</span>
              {visible.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`sidebar-link${activeTab === id ? ' active' : ''}`}
                  onClick={() => onNavigate(id)}
                  aria-label={label}
                  aria-current={activeTab === id ? 'page' : undefined}
                  title={label}
                  id={`nav-${id}-btn`}
                >
                  <Icon size={19} aria-hidden="true" />
                  <span className="sidebar-label">{label}</span>
                </button>
              ))}
            </div>
          );
        })}
      </nav>
      </div>
      <nav className="sidebar-footer" aria-label="Account navigation">
        <button type="button" className={`sidebar-link${activeTab === 'settings' ? ' active' : ''}`} onClick={() => onNavigate('settings')} aria-label="Settings" aria-current={activeTab === 'settings' ? 'page' : undefined} title="Settings" id="nav-settings-btn">
          <Settings size={19} aria-hidden="true" /><span className="sidebar-label">Settings</span>
        </button>
        <button type="button" className={`sidebar-link sidebar-profile${activeTab === 'profile' ? ' active' : ''}`} onClick={() => onNavigate('profile')} aria-label="Profile" aria-current={activeTab === 'profile' ? 'page' : undefined} title="Profile" id="nav-profile-btn">
          <img src="/profile-avatar.png" alt="" width="30" height="30" />
          <span className="sidebar-label sidebar-profile-label">Your profile<span>Progress & weekly review</span></span>
        </button>
      </nav>
    </aside>
  );
}
