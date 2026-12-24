import { useMemo, useState } from 'react';
import {
  LayoutDashboard, Users, UserCog, Crown, Ban, ShieldCheck, ScrollText, History as HistoryIcon,
  BrainCircuit, SlidersHorizontal, Settings2, LogOut, Menu, X, ExternalLink, ShieldAlert
} from 'lucide-react';
import { api } from '../api.js';
import Logo from '../components/Logo.jsx';
import AdminDashboard from './AdminDashboard.jsx';
import AdminUsers from './AdminUsers.jsx';
import AdminLogs from './AdminLogs.jsx';
import AdminGenerations from './AdminGenerations.jsx';
import AdminSettings from './AdminSettings.jsx';

const TABS = [
  { id: 'dashboard', label: 'Dashboard i statystyki', short: 'Dashboard', icon: LayoutDashboard, group: 'Przegląd' },
  { id: 'users-list', label: 'Lista użytkowników', short: 'Lista użytkowników', icon: Users, group: 'Użytkownicy' },
  { id: 'users-manage', label: 'Zarządzanie użytkownikami', short: 'Zarządzanie użytkownikami', icon: UserCog, group: 'Użytkownicy' },
  { id: 'ranks', label: 'Nadawanie i odbieranie rang', short: 'Rangi', icon: Crown, group: 'Użytkownicy' },
  { id: 'blocks', label: 'Blokowanie i odblokowywanie kont', short: 'Blokowanie kont', icon: Ban, group: 'Użytkownicy' },
  { id: 'admins', label: 'Zarządzanie administratorami', short: 'Administratorzy', icon: ShieldCheck, group: 'Użytkownicy' },
  { id: 'logs', label: 'Logi aktywności', short: 'Logi aktywności', icon: ScrollText, group: 'System i AI' },
  { id: 'generations', label: 'Historia generowania pluginów', short: 'Historia generowania', icon: HistoryIcon, group: 'System i AI' },
  { id: 'settings-ai', label: 'Ustawienia AI', short: 'Ustawienia AI', icon: BrainCircuit, group: 'System i AI' },
  { id: 'settings-generator', label: 'Ustawienia generatora', short: 'Ustawienia generatora', icon: SlidersHorizontal, group: 'System i AI' },
  { id: 'settings-app', label: 'Ustawienia całej aplikacji', short: 'Ustawienia aplikacji', icon: Settings2, group: 'System i AI' }
];

const GROUPS = ['Przegląd', 'Użytkownicy', 'System i AI'];

export default function AdminApp({ user, config, refreshConfig, onUserChange }) {
  const [tab, setTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const active = TABS.find((t) => t.id === tab) || TABS[0];
  const ai = config.ai;

  const groups = useMemo(() => GROUPS.map((g) => ({ name: g, items: TABS.filter((t) => t.group === g) })), []);
  const bump = useMemo(() => () => setRefreshKey((k) => k + 1), []);
  const refreshSelf = useMemo(() => async () => {
    try {
      const me = await api('/auth/me');
      onUserChange(me.user);
    } catch { /* ignoruj */ }
  }, [onUserChange]);

  const selectTab = (id) => {
    setTab(id);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    window.location.href = '/login';
  };

  const renderContent = () => {
    if (tab === 'dashboard') return <AdminDashboard refreshKey={refreshKey} onNavigate={selectTab} />;
    if (['users-list', 'users-manage', 'ranks', 'blocks', 'admins'].includes(tab)) {
      return <AdminUsers mode={tab} currentAdmin={user} onChanged={bump} onSelfChange={refreshSelf} />;
    }
    if (tab === 'logs') return <AdminLogs refreshKey={refreshKey} />;
    if (tab === 'generations') return <AdminGenerations refreshKey={refreshKey} />;
    if (tab === 'settings-ai') return <AdminSettings section="ai" refreshConfig={refreshConfig} />;
    if (tab === 'settings-generator') return <AdminSettings section="generator" refreshConfig={refreshConfig} />;
    if (tab === 'settings-app') return <AdminSettings section="app" refreshConfig={refreshConfig} />;
    return null;
  };

  return (
    <div className="user-shell admin-shell">
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Logo size={40} subtitle />
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Zamknij menu">
            <X size={19} />
          </button>
        </div>

        <div className="admin-badge-card">
          <span className="admin-badge-icon"><ShieldAlert size={19} /></span>
          <div>
            <strong>Centrum dowodzenia</strong>
            <span>Panel administratora</span>
          </div>
        </div>

        <nav className="sidebar-nav admin-nav" aria-label="Menu administratora">
          {groups.map((g) => (
            <div className="nav-group" key={g.name}>
              <div className="sidebar-label">{g.name}</div>
              {g.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${tab === item.id ? 'active' : ''}`}
                  onClick={() => selectTab(item.id)}
                  aria-current={tab === item.id ? 'page' : undefined}
                  title={item.label}
                >
                  <item.icon size={18} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="admin-sidebar-user">
          <span className="avatar avatar-sm">{user.username.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{user.username}</strong>
            <span>Administrator</span>
          </div>
        </div>
        <a href="/" className="sidebar-admin-link admin-link-orange">
          <ExternalLink size={17} />
          <span>Strona użytkownika</span>
        </a>
        <button type="button" className="sidebar-logout" onClick={logout}>
          <LogOut size={18} />
          <span>Wyloguj się</span>
        </button>
        <div className="sidebar-foot">Panel admina · CytrusCode</div>
      </aside>

      <div className="app-main admin-main">
        <header className="topbar admin-topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn topbar-menu" onClick={() => setSidebarOpen(true)} aria-label="Otwórz menu">
              <Menu size={21} />
            </button>
            <div className="topbar-title">
              <active.icon size={17} />
              <span>{active.short}</span>
            </div>
          </div>
          <div className="topbar-right">
            <span className={`topbar-ai ${ai.configured ? 'ok' : 'bad'}`} title={ai.configured ? `Model: ${ai.model}` : ai.reason || 'Brak AI'}>
              <i /> {ai.configured ? <>AI: <b>{ai.model}</b></> : 'AI offline'}
            </span>
            <span className="admin-role-pill"><ShieldCheck size={14} /> ADMIN</span>
          </div>
        </header>

        <main className="content admin-content">
          {renderContent()}
          <footer className="app-footer">
            <span>CytrusCode Plugin AI · Panel administratora</span>
            <span className="footer-sep">·</span>
            <span>Wszystkie zmiany są zapisywane w bazie SQLite.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
