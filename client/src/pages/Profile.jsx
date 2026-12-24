import { useCallback, useEffect, useState } from 'react';
import {
  UserRound, Mail, Save, Loader2, AlertTriangle, ShieldCheck, Crown, FolderKanban,
  PackageCheck, HardDrive, History as HistoryIcon, CalendarDays, Clock, AtSign
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { formatBytes, formatDate, ROLE_LABELS } from '../utils.js';

const ACTION_LABELS = {
  'auth.register': 'Rejestracja konta',
  'auth.login': 'Logowanie',
  'auth.logout': 'Wylogowanie',
  'auth.login_failed': 'Nieudane logowanie',
  'account.profile_update': 'Zmiana danych profilu',
  'account.password_change': 'Zmiana hasła',
  'account.logout_others': 'Wylogowanie innych sesji',
  'account.delete': 'Usunięcie konta',
  'plugin.generate_requested': 'Zlecenie generowania',
  'plugin.edit_requested': 'Zlecenie edycji',
  'plugin.fix_requested': 'Zlecenie naprawy',
  'plugin.build_success': 'Kompilacja zakończona sukcesem',
  'plugin.generation_failed': 'Nieudane generowanie',
  'plugin.project_deleted': 'Usunięcie projektu'
};

export default function Profile({ user, onUserChange }) {
  const toast = useToast();
  const [overview, setOverview] = useState(null);
  const [form, setForm] = useState({ username: user.username, email: user.email });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/account');
      setOverview(res);
      setForm({ username: res.user.username, email: res.user.email });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.username.trim() || !form.email.trim()) { setFormError('Nazwa użytkownika i e-mail są wymagane.'); return; }
    setSaving(true);
    try {
      const res = await api('/account/profile', { method: 'PATCH', body: { username: form.username.trim(), email: form.email.trim() } });
      onUserChange(res.user);
      toast.push(res.message || 'Dane profilu zostały zapisane.');
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie profilu…</p></div>;
  if (error) {
    return (
      <div className="card card-pad empty-panel">
        <AlertTriangle size={32} />
        <h3>Nie udało się wczytać profilu</h3>
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { setLoading(true); load(); }}>Spróbuj ponownie</button>
      </div>
    );
  }

  const u = overview?.user || user;
  const stats = overview?.stats || {};
  const activity = overview?.activity || [];

  return (
    <div className="section-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><UserRound size={14} /> Twoje konto</div>
          <h1>Mój profil</h1>
          <p>Podsumowanie konta, statystyki projektów i ostatnia aktywność.</p>
        </div>
      </div>

      <div className="profile-hero card">
        <div className="profile-avatar">{u.username.slice(0, 1).toUpperCase()}</div>
        <div className="profile-info">
          <div className="profile-name-row">
            <h2>{u.username}</h2>
            <span className={`role-badge role-${u.role}`}>{u.role === 'admin' ? <ShieldCheck size={14} /> : <UserRound size={14} />} {ROLE_LABELS[u.role]}</span>
            <span className={`rank-badge rank-${String(u.rank || 'Brak').toLowerCase()}`}><Crown size={13} /> {u.rank || 'Brak'}</span>
          </div>
          <p><Mail size={15} /> {u.email}</p>
          <p className="muted"><CalendarDays size={15} /> Konto utworzone: {formatDate(u.createdAt)} · Ostatnie logowanie: {formatDate(u.lastLoginAt)}</p>
        </div>
        {u.role === 'admin' && <a className="btn btn-secondary" href="/admin"><ShieldCheck size={16} /> Panel administratora</a>}
      </div>

      <div className="stat-grid stat-grid-5">
        <div className="card stat-card"><span className="stat-icon"><FolderKanban size={19} /></span><div><span>Projekty</span><strong>{stats.projects ?? 0}</strong></div></div>
        <div className="card stat-card"><span className="stat-icon"><PackageCheck size={19} /></span><div><span>Gotowe projekty</span><strong>{stats.readyProjects ?? 0}</strong></div></div>
        <div className="card stat-card"><span className="stat-icon"><HistoryIcon size={19} /></span><div><span>Operacje AI</span><strong>{stats.generations ?? 0}</strong></div></div>
        <div className="card stat-card"><span className="stat-icon"><PackageCheck size={19} /></span><div><span>Udane kompilacje</span><strong>{stats.successfulBuilds ?? 0}</strong></div></div>
        <div className="card stat-card"><span className="stat-icon"><HardDrive size={19} /></span><div><span>Rozmiar JAR</span><strong>{formatBytes(stats.jarBytes ?? 0)}</strong></div></div>
      </div>

      <div className="two-col">
        <form className="card card-pad" onSubmit={save}>
          <div className="card-title-row">
            <div className="icon-badge icon-badge-purple"><AtSign size={19} /></div>
            <div>
              <h2>Dane profilu</h2>
              <p>Zmień nazwę użytkownika lub adres e-mail. Login służy też do logowania.</p>
            </div>
          </div>
          {formError && <div className="error-box" role="alert"><AlertTriangle size={16} /><span>{formError}</span></div>}
          <label className="field">
            <span className="label">Nazwa użytkownika</span>
            <div className="input-icon">
              <UserRound size={17} />
              <input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} maxLength={24} disabled={saving} autoComplete="username" />
            </div>
            <span className="hint">3-24 znaki: litery, cyfry oraz . _ -</span>
          </label>
          <label className="field">
            <span className="label">Adres e-mail</span>
            <div className="input-icon">
              <Mail size={17} />
              <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} maxLength={254} disabled={saving} autoComplete="email" />
            </div>
          </label>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner spinner-sm" /> : <Save size={16} />}
            {saving ? 'Zapisywanie…' : 'Zapisz zmiany'}
          </button>
        </form>

        <div className="card card-pad">
          <div className="card-title-row">
            <div className="icon-badge"><Clock size={19} /></div>
            <div>
              <h2>Ostatnia aktywność</h2>
              <p>Twoje ostatnie działania w aplikacji.</p>
            </div>
          </div>
          {activity.length === 0 ? (
            <p className="muted">Brak zapisanej aktywności.</p>
          ) : (
            <ul className="activity-list">
              {activity.map((a) => (
                <li key={a.id}>
                  <span className="activity-dot" />
                  <div>
                    <strong>{ACTION_LABELS[a.action] || a.action}</strong>
                    <p>{a.details || '—'}</p>
                    <span className="activity-time">{formatDate(a.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
