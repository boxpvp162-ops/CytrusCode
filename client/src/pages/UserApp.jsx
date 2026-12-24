import { useMemo, useState } from 'react';
import { Sparkles, FolderKanban, History as HistoryIcon, Download, UserRound, Settings,
  LogOut, ShieldCheck, Menu, X, Crown, PanelLeftClose, Server, Wrench, MessageCircle, Package, Bot,
  Calendar, ShoppingCart, Target, FileCog, BarChart3
} from 'lucide-react';
import { api } from '../api.js';
import Logo from '../components/Logo.jsx';
import Generator from './Generator.jsx';
import ServerBuilder from './ServerBuilder.jsx';
import Tools from './Tools.jsx';
import AIChat from './AIChat.jsx';
import AIPackBuilder from './AIPackBuilder.jsx';
import BotCreator from './BotCreator.jsx';
import EventsPage from './EventsPage.jsx';
import ShopPage from './ShopPage.jsx';
import QuestsPage from './QuestsPage.jsx';
import ConfigPage from './ConfigPage.jsx';
import StatsPage from './StatsPage.jsx';
import Projects from './Projects.jsx';
import History from './History.jsx';
import Downloads from './Downloads.jsx';
import Profile from './Profile.jsx';
import Account from './Account.jsx';
import { ROLE_LABELS } from '../utils.js';

const NAV = [
  { id: 'generator', label: 'Generator pluginów', icon: Sparkles },
  { id: 'serverbuilder', label: 'Kreator serwera', icon: Server },
  { id: 'aipack', label: 'Generator paczki AI', icon: Package },
  { id: 'botcreator', label: 'Kreator bota (AI)', icon: Bot },
  { id: 'events', label: 'Kreator eventów', icon: Calendar },
  { id: 'shop', label: 'Kreator sklepu', icon: ShoppingCart },
  { id: 'quests', label: 'Kreator questów', icon: Target },
  { id: 'config', label: 'Generator konfiguracji', icon: FileCog },
  { id: 'stats', label: 'Statystyki serwera', icon: BarChart3 },
  { id: 'tools', label: 'Narzędzia', icon: Wrench },
  { id: 'aichat', label: 'Asystent AI', icon: MessageCircle },
  { id: 'projects', label: 'Moje projekty', icon: FolderKanban },
  { id: 'history', label: 'Historia pluginów', icon: HistoryIcon },
  { id: 'downloads', label: 'Pobieranie plików JAR', icon: Download },
  { id: 'profile', label: 'Mój profil', icon: UserRound },
  { id: 'account', label: 'Ustawienia konta', icon: Settings }
];

const TITLES = {
  generator: 'Generator pluginów',
  serverbuilder: 'Kreator serwera',
  aipack: 'Generator paczki serwera z opisu (AI)',
  botcreator: 'Kreator bota Discord z AI',
  events: 'Kreator eventów',
  shop: 'Kreator sklepu',
  quests: 'Kreator questów',
  config: 'Generator konfiguracji pluginów',
  stats: 'Statystyki serwera',
  tools: 'Narzędzia i strefa premium',
  aichat: 'Asystent AI serwera',
  projects: 'Moje projekty',
  history: 'Historia pluginów',
  downloads: 'Pobieranie plików JAR',
  profile: 'Mój profil',
  account: 'Ustawienia konta'
};

export default function UserApp({ user, config, onUserChange }) {
  const [section, setSection] = useState('generator');
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const ai = config.ai;

  const bumpRefresh = useMemo(() => () => setRefreshKey((k) => k + 1), []);

  const navigate = (id) => {
    if (id === 'generator') setActiveProjectId(null);
    setSection(id);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProject = (id) => {
    if (id == null) {
      setActiveProjectId(null);
      setSection('generator');
    } else {
      setActiveProjectId(id);
      setSection('generator');
    }
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  };

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* i tak wracamy do logowania */ }
    window.location.href = '/login';
  };

  const rankClass = String(user.rank || 'Brak').toLowerCase();
  const ActiveIcon = NAV.find((n) => n.id === section)?.icon || Sparkles;

  return (
    <div className="user-shell">
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Logo size={40} subtitle />
          <button type="button" className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Zamknij menu">
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-user">
          <div className="avatar">{user.username.slice(0, 1).toUpperCase()}</div>
          <div className="sidebar-user-info">
            <strong>{user.username}</strong>
            <div className="sidebar-badges">
              <span className={`role-badge role-${user.role}`}>{user.role === 'admin' ? <ShieldCheck size={12} /> : null}{ROLE_LABELS[user.role]}</span>
              <span className={`rank-badge rank-${rankClass}`}><Crown size={11} />{user.rank || 'Brak'}</span>
            </div>
          </div>
        </div>

        <div className="sidebar-label">Menu aplikacji</div>
        <nav className="sidebar-nav" aria-label="Menu główne">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${section === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id)}
              aria-current={section === item.id ? 'page' : undefined}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
              {section === item.id && <i className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        {user.role === 'admin' && (
          <a href="/admin" className="sidebar-admin-link">
            <ShieldCheck size={18} />
            <span>Panel administratora</span>
          </a>
        )}
        <button type="button" className="sidebar-logout" onClick={logout}>
          <LogOut size={18} />
          <span>Wyloguj się</span>
        </button>
        <div className="sidebar-foot">CytrusCode Plugin AI · v1.0</div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn topbar-menu" onClick={() => setSidebarOpen(true)} aria-label="Otwórz menu">
              <Menu size={21} />
            </button>
            <div className="topbar-title">
              <ActiveIcon size={17} />
              <span>{TITLES[section]}</span>
            </div>
          </div>
          <div className="topbar-right">
            <span className={`topbar-ai ${ai.configured ? 'ok' : 'bad'}`} title={ai.configured ? `Model: ${ai.model} (${ai.provider})` : ai.reason || 'Brak konfiguracji AI'}>
              <i /> {ai.configured ? <>AI aktywne <b>{ai.model}</b></> : 'AI nieskonfigurowane'}
            </span>
            <button type="button" className="topbar-user" onClick={() => navigate('profile')} title="Mój profil">
              <span className="avatar avatar-sm">{user.username.slice(0, 1).toUpperCase()}</span>
              <span className="topbar-username">{user.username}</span>
            </button>
          </div>
        </header>

        <main className="content">
          {section === 'generator' && (
            <Generator
              user={user}
              config={config}
              activeProjectId={activeProjectId}
              setActiveProjectId={setActiveProjectId}
              onProjectChanged={bumpRefresh}
            />
          )}
          {section === 'serverbuilder' && <ServerBuilder config={config} />}
          {section === 'aipack' && <AIPackBuilder config={config} />}
          {section === 'botcreator' && <BotCreator config={config} />}
          {section === 'events' && <EventsPage />}
          {section === 'shop' && <ShopPage />}
          {section === 'quests' && <QuestsPage />}
          {section === 'config' && <ConfigPage />}
          {section === 'stats' && <StatsPage />}
          {section === 'tools' && <Tools user={user} />}
          {section === 'aichat' && <AIChat config={config} />}
          {section === 'projects' && (
            <Projects
              refreshKey={refreshKey}
              onOpenProject={openProject}
              onNewProject={() => openProject(null)}
              onChanged={bumpRefresh}
            />
          )}
          {section === 'history' && <History refreshKey={refreshKey} onOpenProject={openProject} />}
          {section === 'downloads' && <Downloads refreshKey={refreshKey} onOpenProject={openProject} />}
          {section === 'profile' && <Profile user={user} onUserChange={onUserChange} />}
          {section === 'account' && <Account user={user} />}

          <footer className="app-footer">
            <span>{config.app.footerText || 'CytrusCode Plugin AI © 2026'}</span>
            <span className="footer-sep">·</span>
            <span>Projekty i pliki są prywatne dla właściciela konta.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
