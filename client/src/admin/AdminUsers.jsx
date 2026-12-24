import { useCallback, useEffect, useState } from 'react';
import {
  Users, UserCog, Crown, Ban, ShieldCheck, Search, RefreshCw, Loader2, AlertTriangle,
  Pencil, KeyRound, Unlock, Lock, UserPlus, UserMinus, Trash2
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { Modal, ConfirmModal } from '../components/Modal.jsx';
import { formatDate, ROLE_LABELS } from '../utils.js';

const RANKS = ['Brak', 'VIP', 'SVIP', 'PRO'];

const MODES = {
  'users-list': {
    title: 'Lista użytkowników', eyebrow: 'Konta w aplikacji', icon: Users,
    desc: 'Podgląd wszystkich kont: dane, rola, ranga, status, liczba projektów i daty logowania. Tabela jest tylko do odczytu.',
    empty: 'Brak użytkowników spełniających kryteria.'
  },
  'users-manage': {
    title: 'Zarządzanie użytkownikami', eyebrow: 'Edycja kont', icon: UserCog,
    desc: 'Zmień nazwę użytkownika, adres e-mail lub zresetuj hasło. Reset hasła wylogowuje wszystkie sesje użytkownika.',
    empty: 'Brak użytkowników spełniających kryteria.'
  },
  ranks: {
    title: 'Nadawanie i odbieranie rang', eyebrow: 'Rangi kont', icon: Crown,
    desc: 'Nadawaj rangi Brak, VIP, SVIP lub PRO. Rangi są zapisywane w bazie i widoczne na profilu oraz przy nazwie użytkownika.',
    empty: 'Brak użytkowników.'
  },
  blocks: {
    title: 'Blokowanie i odblokowywanie kont', eyebrow: 'Bezpieczeństwo kont', icon: Ban,
    desc: 'Zablokowane konto nie może się zalogować, a jego aktywne sesje są unieważniane. Nie możesz zablokować własnego konta.',
    empty: 'Brak kont spełniających kryteria.'
  },
  admins: {
    title: 'Zarządzanie administratorami', eyebrow: 'Uprawnienia', icon: ShieldCheck,
    desc: 'Nadawaj i odbieraj rolę administratora. Chroniony jest ostatni aktywny administrator oraz Twoje własne uprawnienia.',
    empty: 'Brak użytkowników spełniających kryteria.'
  }
};

function RankBadge({ rank }) {
  return <span className={`rank-badge rank-${String(rank || 'Brak').toLowerCase()}`}><Crown size={12} />{rank || 'Brak'}</span>;
}

function UserStatus({ status }) {
  return <span className={`status-pill status-${status === 'active' ? 'success' : 'failed'}`}><i />{status === 'active' ? 'Aktywne' : 'Zablokowane'}</span>;
}

export default function AdminUsers({ mode, currentAdmin, onChanged, onSelfChange }) {
  const cfg = MODES[mode] || MODES['users-list'];
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState({ search: '', role: '', status: '', rank: '' });
  const [reload, setReload] = useState(0);
  const [busyId, setBusyId] = useState(null);

  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({ username: '', email: '', newPassword: '' });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirm, setConfirm] = useState(null);
  const [confirmError, setConfirmError] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    setQuery({ search: '', role: '', status: '', rank: '' });
    setConfirm(null);
    setEditUser(null);
    setError('');
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (query.search.trim()) params.set('search', query.search.trim());
        if (mode === 'users-list' || mode === 'users-manage') {
          if (query.role) params.set('role', query.role);
          if (mode === 'users-list' && query.status) params.set('status', query.status);
          if (mode === 'users-list' && query.rank) params.set('rank', query.rank);
        }
        if (mode === 'blocks' && query.status) params.set('status', query.status);
        const res = await api(`/admin/users?${params.toString()}`);
        if (!cancelled) setUsers(res.users);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [mode, query, reload]);

  const patchUser = useCallback(async (id, payload) => {
    const res = await api(`/admin/users/${id}`, { method: 'PATCH', body: payload });
    if (id === currentAdmin.id) await onSelfChange?.();
    onChanged?.();
    setReload((r) => r + 1);
    return res;
  }, [currentAdmin.id, onChanged, onSelfChange]);

  const applyRank = async (u, rank) => {
    if (busyId || u.rank === rank) return;
    setBusyId(u.id);
    try {
      const res = await patchUser(u.id, { rank });
      toast.push(res.message || `Zapisano rangę: ${rank}.`);
    } catch (err) {
      toast.push(err.message, 'error');
      setReload((r) => r + 1);
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (u) => {
    setEditUser(u);
    setEditForm({ username: u.username, email: u.email, newPassword: '' });
    setEditError('');
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setEditError('');
    if (!editForm.username.trim() || !editForm.email.trim()) { setEditError('Nazwa użytkownika i e-mail są wymagane.'); return; }
    setSavingEdit(true);
    try {
      const payload = { username: editForm.username.trim(), email: editForm.email.trim() };
      if (editForm.newPassword) payload.newPassword = editForm.newPassword;
      const res = await patchUser(editUser.id, payload);
      toast.push(res.message || 'Zapisano zmiany.');
      setEditUser(null);
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const openBlockConfirm = (u) => {
    const blocking = u.status !== 'blocked';
    setConfirmError('');
    setConfirm({
      kind: 'block', user: u,
      title: blocking ? `Zablokować konto „${u.username}”?` : `Odblokować konto „${u.username}”?`,
      text: blocking
        ? 'Konto zostanie natychmiast zablokowane. Aktywne sesje zostaną unieważnione, a użytkownik nie będzie mógł się zalogować.'
        : 'Konto odzyska możliwość logowania. Użytkownik będzie musiał zalogować się ponownie.',
      confirmLabel: blocking ? 'Zablokuj konto' : 'Odblokuj konto',
      danger: blocking,
      payload: { status: blocking ? 'blocked' : 'active' }
    });
  };

  const openAdminConfirm = (u) => {
    const promoting = u.role !== 'admin';
    setConfirmError('');
    setConfirm({
      kind: 'role', user: u,
      title: promoting ? `Nadać uprawnienia administratora „${u.username}”?` : `Odebrać uprawnienia administratora „${u.username}”?`,
      text: promoting
        ? 'Użytkownik otrzyma pełny dostęp do panelu /admin, wszystkich użytkowników, ustawień AI i generatora.'
        : 'Użytkownik straci dostęp do panelu administratora. Jego projekty pozostaną na koncie.',
      confirmLabel: promoting ? 'Nadaj uprawnienia administratora' : 'Odbierz uprawnienia administratora',
      danger: !promoting,
      payload: { role: promoting ? 'admin' : 'user' }
    });
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmError('');
    setConfirmBusy(true);
    try {
      const res = await patchUser(confirm.user.id, confirm.payload);
      toast.push(res.message || 'Zapisano zmianę.');
      setConfirm(null);
    } catch (err) {
      setConfirmError(err.message);
    } finally {
      setConfirmBusy(false);
    }
  };

  const hasFilters = Boolean(query.search || query.role || query.status || query.rank);
  const clearFilters = () => setQuery({ search: '', role: '', status: '', rank: '' });
  const selfLabel = (u) => (u.id === currentAdmin.id ? <span className="chip chip-xs chip-self">Ty</span> : null);

  const renderTable = () => {
    if (mode === 'users-list') {
      return (
        <table className="data-table">
          <thead>
            <tr><th>ID</th><th>Użytkownik</th><th>E-mail</th><th>Rola</th><th>Ranga</th><th>Status</th><th>Projekty</th><th>Rejestracja</th><th>Ostatnie logowanie</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="muted">#{u.id}</td>
                <td><strong>{u.username}</strong> {selfLabel(u)}</td>
                <td>{u.email}</td>
                <td><span className={`role-badge role-${u.role}`}>{ROLE_LABELS[u.role]}</span></td>
                <td><RankBadge rank={u.rank} /></td>
                <td><UserStatus status={u.status} /></td>
                <td>{u.projectsCount} <span className="muted small">/ {u.buildsCount} kompilacji</span></td>
                <td className="nowrap">{formatDate(u.createdAt, false)}</td>
                <td className="nowrap">{u.lastLoginAt ? formatDate(u.lastLoginAt) : <span className="muted">nigdy</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    if (mode === 'users-manage') {
      return (
        <table className="data-table">
          <thead>
            <tr><th>ID</th><th>Użytkownik</th><th>E-mail</th><th>Rola</th><th>Ranga</th><th>Status</th><th>Akcje</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="muted">#{u.id}</td>
                <td><strong>{u.username}</strong> {selfLabel(u)}</td>
                <td>{u.email}</td>
                <td><span className={`role-badge role-${u.role}`}>{ROLE_LABELS[u.role]}</span></td>
                <td><RankBadge rank={u.rank} /></td>
                <td><UserStatus status={u.status} /></td>
                <td>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(u)}>
                    <Pencil size={14} /> Edytuj dane
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    if (mode === 'ranks') {
      return (
        <table className="data-table">
          <thead>
            <tr><th>Użytkownik</th><th>E-mail</th><th>Rola</th><th>Obecna ranga</th><th>Nadaj rangę</th><th>Akcje</th></tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const busy = busyId === u.id;
              return (
                <tr key={u.id}>
                  <td><strong>{u.username}</strong> {selfLabel(u)}</td>
                  <td>{u.email}</td>
                  <td><span className={`role-badge role-${u.role}`}>{ROLE_LABELS[u.role]}</span></td>
                  <td><RankBadge rank={u.rank} /></td>
                  <td>
                    <select
                      className="select select-sm rank-select" value={u.rank} disabled={busy}
                      onChange={(e) => applyRank(u, e.target.value)} aria-label={`Ranga dla ${u.username}`}
                    >
                      {RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyRank(u, 'Brak')} disabled={busy || u.rank === 'Brak'}>
                      {busy ? <span className="spinner spinner-sm" /> : <UserMinus size={14} />} Odbierz rangę
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    }
    if (mode === 'blocks') {
      return (
        <table className="data-table">
          <thead>
            <tr><th>ID</th><th>Użytkownik</th><th>E-mail</th><th>Rola</th><th>Status</th><th>Akcja</th></tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const blocked = u.status === 'blocked';
              const isSelf = u.id === currentAdmin.id;
              return (
                <tr key={u.id}>
                  <td className="muted">#{u.id}</td>
                  <td><strong>{u.username}</strong> {selfLabel(u)}</td>
                  <td>{u.email}</td>
                  <td><span className={`role-badge role-${u.role}`}>{ROLE_LABELS[u.role]}</span></td>
                  <td><UserStatus status={u.status} /></td>
                  <td>
                    <button
                      type="button" className={`btn btn-sm ${blocked ? 'btn-success' : 'btn-danger'}`}
                      onClick={() => openBlockConfirm(u)} disabled={isSelf && !blocked}
                      title={isSelf && !blocked ? 'Nie możesz zablokować własnego konta.' : undefined}
                    >
                      {blocked ? <Unlock size={14} /> : <Lock size={14} />}
                      {blocked ? 'Odblokuj konto' : 'Zablokuj konto'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    }
    return (
      <table className="data-table">
        <thead>
          <tr><th>ID</th><th>Użytkownik</th><th>E-mail</th><th>Rola</th><th>Status</th><th>Akcja</th></tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const isAdmin = u.role === 'admin';
            const isSelf = u.id === currentAdmin.id;
            return (
              <tr key={u.id}>
                <td className="muted">#{u.id}</td>
                <td><strong>{u.username}</strong> {selfLabel(u)}</td>
                <td>{u.email}</td>
                <td><span className={`role-badge role-${u.role}`}>{isAdmin ? <ShieldCheck size={12} /> : null} {ROLE_LABELS[u.role]}</span></td>
                <td><UserStatus status={u.status} /></td>
                <td>
                  <button
                    type="button" className={`btn btn-sm ${isAdmin ? 'btn-danger' : 'btn-primary'}`}
                    onClick={() => openAdminConfirm(u)} disabled={isSelf && isAdmin}
                    title={isSelf && isAdmin ? 'Nie możesz odebrać uprawnień samemu sobie.' : undefined}
                  >
                    {isAdmin ? <UserMinus size={14} /> : <UserPlus size={14} />}
                    {isAdmin ? 'Odbierz admina' : 'Nadaj admina'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  return (
    <div className="section-page">
      <div className="section-head section-head-row">
        <div>
          <div className="eyebrow"><cfg.icon size={14} /> {cfg.eyebrow}</div>
          <h1>{cfg.title}</h1>
          <p>{cfg.desc}</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setReload((r) => r + 1)} disabled={loading}>
          {loading ? <span className="spinner spinner-sm" /> : <RefreshCw size={16} />} Odśwież
        </button>
      </div>

      <div className="filter-bar card card-pad filter-card">
        <div className="input-icon filter-search">
          <Search size={17} />
          <input
            className="input" type="search" placeholder="Szukaj po nazwie użytkownika lub e-mailu…"
            value={query.search} onChange={(e) => setQuery({ ...query, search: e.target.value })}
          />
        </div>
        {mode === 'users-list' && (
          <>
            <select className="select filter-select-sm" value={query.role} onChange={(e) => setQuery({ ...query, role: e.target.value })} aria-label="Filtruj po roli">
              <option value="">Wszystkie role</option><option value="user">Użytkownik</option><option value="admin">Administrator</option>
            </select>
            <select className="select filter-select-sm" value={query.rank} onChange={(e) => setQuery({ ...query, rank: e.target.value })} aria-label="Filtruj po randze">
              <option value="">Wszystkie rangi</option>{RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select className="select filter-select-sm" value={query.status} onChange={(e) => setQuery({ ...query, status: e.target.value })} aria-label="Filtruj po statusie">
              <option value="">Każdy status</option><option value="active">Aktywne</option><option value="blocked">Zablokowane</option>
            </select>
          </>
        )}
        {mode === 'users-manage' && (
          <select className="select filter-select-sm" value={query.role} onChange={(e) => setQuery({ ...query, role: e.target.value })} aria-label="Filtruj po roli">
            <option value="">Wszystkie role</option><option value="user">Użytkownik</option><option value="admin">Administrator</option>
          </select>
        )}
        {mode === 'blocks' && (
          <div className="filter-tabs filter-tabs-sm">
            {[{ id: '', label: 'Wszyscy' }, { id: 'active', label: 'Aktywni' }, { id: 'blocked', label: 'Zablokowani' }].map((f) => (
              <button key={f.id} type="button" className={query.status === f.id ? 'active' : ''} onClick={() => setQuery({ ...query, status: f.id })}>{f.label}</button>
            ))}
          </div>
        )}
        {hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Wyczyść filtry</button>}
        <span className="filter-count">Konta: <strong>{users.length}</strong></span>
      </div>

      {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}

      <div className="card table-card">
        {loading ? (
          <div className="loading-panel"><Loader2 size={26} className="spin" /><p>Wczytywanie użytkowników…</p></div>
        ) : users.length === 0 ? (
          <div className="empty-panel">
            <cfg.icon size={32} />
            <h3>Brak wyników</h3>
            <p>{cfg.empty}</p>
            {hasFilters && <button type="button" className="btn btn-secondary" onClick={clearFilters}>Wyczyść filtry</button>}
          </div>
        ) : (
          <div className="table-wrap">{renderTable()}</div>
        )}
      </div>

      {mode === 'ranks' && (
        <p className="hint hint-block"><Crown size={14} /> Wybierz rangę z listy, aby od razu ją nadać. Przycisk „Odbierz rangę” ustawia rangę Brak. Każda zmiana trafia do logów aktywności.</p>
      )}
      {mode === 'admins' && (
        <p className="hint hint-block"><ShieldCheck size={14} /> Ostatni aktywny administrator nie może zostać zdegradowany ani zablokowany. Własne uprawnienia możesz odebrać tylko wtedy, gdy istnieje inny aktywny administrator.</p>
      )}

      {editUser && (
        <Modal
          title={`Edytuj konto: ${editUser.username}`}
          subtitle={`ID #${editUser.id} · ${ROLE_LABELS[editUser.role]} · ranga ${editUser.rank || 'Brak'}`}
          onClose={() => { if (!savingEdit) setEditUser(null); }}
          width={520}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditUser(null)} disabled={savingEdit}>Anuluj</button>
              <button type="submit" form="admin-edit-user-form" className="btn btn-primary" disabled={savingEdit}>
                {savingEdit ? <span className="spinner spinner-sm" /> : <Pencil size={16} />} {savingEdit ? 'Zapisywanie…' : 'Zapisz zmiany'}
              </button>
            </>
          )}
        >
          <form id="admin-edit-user-form" className="form-stack" onSubmit={saveEdit}>
            {editError && <div className="error-box" role="alert"><AlertTriangle size={16} /><span>{editError}</span></div>}
            <label className="field">
              <span className="label">Nazwa użytkownika</span>
              <div className="input-icon">
                <Users size={17} />
                <input className="input" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} maxLength={24} disabled={savingEdit} autoComplete="off" />
              </div>
              <span className="hint">3-24 znaki: litery, cyfry oraz . _ -</span>
            </label>
            <label className="field">
              <span className="label">Adres e-mail</span>
              <div className="input-icon">
                <KeyRound size={17} />
                <input className="input" type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} maxLength={254} disabled={savingEdit} autoComplete="off" />
              </div>
            </label>
            <label className="field">
              <span className="label">Nowe hasło (opcjonalnie)</span>
              <div className="input-icon">
                <Lock size={17} />
                <input className="input" type="password" value={editForm.newPassword} onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })} maxLength={72} disabled={savingEdit} autoComplete="new-password" placeholder="Zostaw puste, aby nie zmieniać hasła" />
              </div>
              <span className="hint">Min. 8 znaków, litera i cyfra. Reset hasła wylogowuje sesje użytkownika.</span>
            </label>
          </form>
        </Modal>
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          danger={confirm.danger}
          busy={confirmBusy}
          confirmLabel={confirm.confirmLabel}
          onClose={() => { if (!confirmBusy) { setConfirm(null); setConfirmError(''); } }}
          onConfirm={runConfirm}
        >
          <p>{confirm.text}</p>
          {confirm.kind === 'role' && confirm.payload.role === 'admin' && (
            <p className="muted"><ShieldCheck size={14} /> Administrator widzi wszystkich użytkowników, logi, historię generowań i ustawia klucz API AI.</p>
          )}
          {confirmError && <div className="error-box" role="alert"><AlertTriangle size={16} /><span>{confirmError}</span></div>}
        </ConfirmModal>
      )}
    </div>
  );
}
