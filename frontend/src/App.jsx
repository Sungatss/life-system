import React, { lazy, Suspense, useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import TodayPage from './pages/TodayPage';
import ProgressCard from './components/ProgressCard';
import RewardFeedback from './components/RewardFeedback';
import { AchievementToast } from './components/Achievements';
import LoginScreen from './components/LoginScreen';
import CatPet from './components/CatPet';
import AsciiBackground from './components/AsciiBackground';
import YozakuraBackground from './components/YozakuraBackground';
import VoyageBackground from './components/VoyageBackground';
import CanvasBackground from './components/CanvasBackground';
import { api } from './api/client';
import { getTheme } from './theme';
import { getFont } from './fonts';
import { stopRewardAudio, unlockRewardAudio } from './utils/rewardSound';
import { getHiddenPages, saveHiddenPages } from './utils/navigationPreferences';
import { SHOW_GOALS } from './utils/items';

// Today ships in the main bundle; other pages load on demand and are prefetched when idle.
const pageLoaders = {
  exams: () => import('./pages/ExamsPage'),
  calendar: () => import('./pages/CalendarPage'),
  finance: () => import('./pages/FinancePage'),
  tasks: () => import('./pages/TasksPage'),
  habits: () => import('./pages/HabitsPage'),
  profile: () => import('./pages/ProfilePage'),
  settings: () => import('./pages/SettingsPage'),
};
const ExamsPage = lazy(pageLoaders.exams);
const CalendarPage = lazy(pageLoaders.calendar);
const FinancePage = lazy(pageLoaders.finance);
const TasksPage = lazy(pageLoaders.tasks);
const HabitsPage = lazy(pageLoaders.habits);
const ProfilePage = lazy(pageLoaders.profile);
const SettingsPage = lazy(pageLoaders.settings);

const views = ['today', 'inbox', 'projects', 'goals', 'exams', 'calendar', 'finance', 'tasks', 'habits', 'profile', 'settings'];
// Inbox, Projects and Goals are tabs of the Tasks page with their own sidebar links.
const taskRoutes = new Set(['tasks', 'inbox', 'projects', 'goals']);
// Old Goals links open Tasks while Goals is switched off.
const resolveView = (hash) => hash === 'review' ? 'profile' : hash === 'goals' && !SHOW_GOALS ? 'tasks' : views.includes(hash) ? hash : 'today';
const narrowScreen = '(max-width: 900px)';

export default function App() {
  // Sync view state with URL hash
  const getInitialView = () => {
    const hash = window.location.hash.replace('#', '');
    return resolveView(hash);
  };

  const [activeTab, setActiveTab] = useState(getInitialView);
  const [theme, setTheme] = useState(() => getTheme(localStorage.getItem('life-system-theme')).id);
  const [font, setFont] = useState(() => getFont(localStorage.getItem('life-system-font')).id);
  const [asciiPaused, setAsciiPaused] = useState(() => localStorage.getItem('life-system-ascii-paused') === 'true');
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('life-system-sound') !== 'off');
  const [showCat, setShowCat] = useState(() => localStorage.getItem('life-system-show-cat') !== 'false');
  const [authState, setAuthState] = useState({ loading: true, authenticated: false, configured: false });
  const [authError, setAuthError] = useState('');
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia(narrowScreen).matches);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('life-system-sidebar-collapsed') === 'true');
  const [hiddenPages, setHiddenPages] = useState(getHiddenPages);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const sidebarExpanded = isNarrow ? mobileSidebarOpen : !sidebarCollapsed;

  useEffect(() => {
    const media = window.matchMedia(narrowScreen);
    const onChange = (event) => {
      setIsNarrow(event.matches);
      setMobileSidebarOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    localStorage.setItem('life-system-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    saveHiddenPages(hiddenPages);
  }, [hiddenPages]);

  useEffect(() => {
    localStorage.setItem('life-system-show-cat', String(showCat));
  }, [showCat]);

  useEffect(() => {
    if (!mobileSidebarOpen) return undefined;
    const onEscape = (event) => {
      if (event.key === 'Escape') setMobileSidebarOpen(false);
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [mobileSidebarOpen]);

  useEffect(() => {
    let active = true;
    api.getSession().then((session) => {
      if (active) setAuthState({ loading: false, authenticated: session.authenticated, configured: session.configured });
    }).catch((error) => {
      if (active) { setAuthError(error.message === 'API route not found' ? 'The backend needs a restart with the new Lock In code.' : (error.message || 'Could not reach the server.')); setAuthState({ loading: false, authenticated: false, configured: false }); }
    });
    const signedOut = () => { setAuthState((current) => ({ ...current, authenticated: false })); };
    window.addEventListener('lock-in:auth-required', signedOut);
    return () => { active = false; window.removeEventListener('lock-in:auth-required', signedOut); };
  }, []);

  // Fetch the remaining pages after sign-in so navigation is instant and they are cached offline.
  useEffect(() => {
    if (!authState.authenticated) return undefined;
    const prefetch = () => Object.values(pageLoaders).forEach((load) => load().catch(() => {}));
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(prefetch, 1500);
    return () => clearTimeout(id);
  }, [authState.authenticated]);

  // Apply theme to document element
  useEffect(() => {
    // Swap themes in one frame: without this every colour transition fires at once and the switch smears.
    const freeze = document.createElement('style');
    freeze.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.appendChild(freeze);
    document.documentElement.setAttribute('data-theme', theme);
    void window.getComputedStyle(document.body).opacity; // Apply the new colours before transitions return.
    const frame = requestAnimationFrame(() => freeze.remove());
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getTheme(theme).background);
    localStorage.setItem('life-system-theme', theme);
    return () => { cancelAnimationFrame(frame); freeze.remove(); };
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font', font);
    localStorage.setItem('life-system-font', font);
  }, [font]);

  useEffect(() => {
    localStorage.setItem('life-system-ascii-paused', String(asciiPaused));
  }, [asciiPaused]);

  useEffect(() => {
    localStorage.setItem('life-system-sound', soundEnabled ? 'on' : 'off');
    if (!soundEnabled) return undefined;

    const unlockOnKey = (event) => {
      if (event.key === 'Enter' || event.key === ' ') unlockRewardAudio();
    };
    window.addEventListener('pointerdown', unlockRewardAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnKey, true);
    return () => {
      window.removeEventListener('pointerdown', unlockRewardAudio, true);
      window.removeEventListener('keydown', unlockOnKey, true);
    };
  }, [soundEnabled]);

  // Listen to hash changes for browser back/forward buttons
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      setActiveTab(resolveView(hash));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigateTo = (tab) => {
    setMobileSidebarOpen(false);
    setActiveTab(tab);
    window.location.hash = tab;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // A tab change inside the Tasks page updates the address and sidebar without a new history entry.
  const syncTaskRoute = (route) => {
    setActiveTab(route);
    window.history.replaceState(null, '', `#${route}`);
  };

  const togglePageVisibility = (id) => {
    setHiddenPages((current) => current.includes(id)
      ? current.filter((page) => page !== id)
      : [...current, id]);
  };

  const signOut = async () => {
    try {
      const registration = await navigator.serviceWorker?.ready;
      const subscription = await registration?.pushManager?.getSubscription();
      if (subscription) {
        try { await api.removeReminderSubscription(subscription.endpoint); } catch { /* Browser subscription still needs removal. */ }
        await subscription.unsubscribe();
      }
    } catch { /* Sign out even if this device cannot update its reminder subscription. */ }
    try { await api.logout(); } catch { /* Clear the local view even if the network is unavailable. */ }
    setAuthState((current) => ({ ...current, authenticated: false }));
  };

  const retrySession = async () => {
    setAuthState((current) => ({ ...current, loading: true }));
    try {
      const session = await api.getSession();
      setAuthError('');
      setAuthState({ loading: false, authenticated: session.authenticated, configured: session.configured });
    } catch (error) {
      setAuthError(error.message || 'Could not reach the server.');
      setAuthState({ loading: false, authenticated: false, configured: false });
    }
  };

  const background = theme === 'ascii-ink' ? <AsciiBackground paused={asciiPaused} />
    : theme === 'yozakura' ? <YozakuraBackground paused={asciiPaused} />
    : theme === 'night-voyage' ? <VoyageBackground paused={asciiPaused} />
    : theme === 'canvas' ? <CanvasBackground paused={asciiPaused} /> : null;
  if (authState.loading) return <>{background}<div className="login-shell" role="status">Opening Lock In…</div></>;
  if (!authState.authenticated) return <>{background}<LoginScreen configured={authState.configured} serverError={authError} onLogin={() => setAuthState((current) => ({ ...current, authenticated: true }))} onRetry={retrySession} /></>;

  return (
    <>
    {background}
    <div className={`app-shell ${sidebarExpanded ? 'sidebar-expanded' : 'sidebar-collapsed'}${isNarrow && mobileSidebarOpen ? ' mobile-sidebar-open' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {isNarrow && mobileSidebarOpen && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" tabIndex={-1} onClick={() => setMobileSidebarOpen(false)} />}
      <Sidebar
        activeTab={activeTab}
        expanded={sidebarExpanded}
        hiddenPages={hiddenPages}
        onNavigate={navigateTo}
        onToggle={() => {
          if (isNarrow) setMobileSidebarOpen((open) => !open);
          else setSidebarCollapsed((collapsed) => !collapsed);
        }}
      />
      <div className="app-container" inert={isNarrow && mobileSidebarOpen}>
        <main className="app-main" id="main-content">
          <Suspense fallback={<div className="empty-state" role="status"><p>Loading…</p></div>}>
          {activeTab === 'habits' && <ProgressCard />}
          {activeTab === 'today' && (
            <TodayPage
              onNavigateToTasks={() => navigateTo('tasks')}
              onNavigateToHabits={() => navigateTo('habits')}
            />
          )}
          {activeTab === 'exams' && <ExamsPage />}
          {activeTab === 'calendar' && <CalendarPage />}
          {activeTab === 'finance' && <FinancePage />}
          {taskRoutes.has(activeTab) && <TasksPage route={activeTab} onRouteChange={syncTaskRoute} />}
          {activeTab === 'habits' && <HabitsPage />}
          {activeTab === 'profile' && <ProfilePage />}
          {activeTab === 'settings' && (
            <SettingsPage
              theme={theme} onSelectTheme={setTheme}
              font={font} onSelectFont={setFont}
              asciiPaused={asciiPaused} onToggleAscii={() => setAsciiPaused((paused) => !paused)}
              soundEnabled={soundEnabled} onToggleSound={() => {
                if (soundEnabled) stopRewardAudio();
                else unlockRewardAudio();
                setSoundEnabled((enabled) => !enabled);
              }}
              showCat={showCat} onToggleCatVisibility={() => setShowCat((visible) => !visible)}
              sidebarCollapsed={sidebarCollapsed} onToggleSidebar={() => setSidebarCollapsed((collapsed) => !collapsed)}
              hiddenPages={hiddenPages} onTogglePageVisibility={togglePageVisibility}
              onSignOut={signOut}
            />
          )}
          </Suspense>
        </main>
      </div>

      {showCat && <CatPet activeTab={activeTab} paused={mobileSidebarOpen} sidebarExpanded={sidebarExpanded} />}
      <RewardFeedback soundEnabled={soundEnabled} />
      <AchievementToast soundEnabled={soundEnabled} />
    </div>
    </>
  );
}
