import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search, RefreshCw, Loader2, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { formatDate } from '../utils.js';

function actionTone(action = '') {
  if (action.startsWith('admin')) return 'orange';
  if (action.startsWith('auth')) return action.includes('failed') ? 'red' : 'purple';
  if (action.startsWith('plugin.build_success')) return 'green';
  if (action.includes('failed')) return 'red';
  if (action.startsWith('account')) return 'blue';
  return 'gray';
}

export default function AdminLogs({ refreshKey }) {
  const [logs, setLogs] = useState([]);
  const [actions, setActions] = useState([]);
  const [query, setQuery] = useState({ search: '', action: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams({ limit: '300' });
      if (query.search.trim()) params.set('search', query.search.trim());
      if (query.action) params.set('action', query.action);
      const res = await api(`/admin/logs?${params.toString()}`);
      setLogs(res.logs);
      setActions(res.actions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => { if (!cancelled) load(); }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [load, refreshKey, tick]);

  return (
    <div className="section-page">
      <div className="section-head section-head-row">
        <div>
          <div className="eyebrow"><ScrollText size={14} /> Audyt zdarzeń</div>
          <h1>Logi aktywności</h1>
          <p>Logowania, zmiany kont, działania administratorów, generowania i kompilacje. Najnowsze zdarzenia są na górze.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)} disabled={loading}>
          {loading ? <span className="spinner spinner-sm" /> : <RefreshCw size={16} />} Odśwież
        </button>
      </div>

      <div className="filter-bar card card-pad filter-card">
        <div className="input-icon filter-search">
          <Search size={17} />
          <input
            className="input" type="search" placeholder="Szukaj po użytkowniku, akcji, szczegółach lub IP…"
            value={query.search} onChange={(e) => setQuery({ ...query, search: e.target.value })}
          />
        </div>
        <select className="select filter-select" value={query.action} onChange={(e) => setQuery({ ...query, action: e.target.value })} aria-label="Filtruj po akcji">
          <option value="">Wszystkie akcje</option>
          {actions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {(query.search || query.action) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery({ search: '', action: '' })}>Wyczyść filtry</button>
        )}
        <span className="filter-count">Znaleziono: <strong>{logs.length}</strong></span>
      </div>

      {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}

      <div className="card table-card">
        {loading ? (
          <div className="loading-panel"><Loader2 size={26} className="spin" /><p>Wczytywanie logów…</p></div>
        ) : logs.length === 0 ? (
          <div className="empty-panel">
            <ScrollText size={32} />
            <h3>Brak logów</h3>
            <p>Nie znaleziono zdarzeń pasujących do filtrów.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>#</th><th>Data i czas</th><th>Użytkownik</th><th>Akcja</th><th>Szczegóły</th><th>IP</th></tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="muted">{l.id}</td>
                    <td className="nowrap">{formatDate(l.createdAt)}</td>
                    <td><strong>{l.username || <span className="muted">system / gość</span>}</strong></td>
                    <td><span className={`action-badge tone-${actionTone(l.action)}`}>{l.action}</span></td>
                    <td className="details-cell">{l.details || '—'}</td>
                    <td className="mono muted nowrap">{l.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
