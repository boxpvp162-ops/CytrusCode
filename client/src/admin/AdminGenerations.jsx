import { useCallback, useEffect, useState } from 'react';
import { History as HistoryIcon, Search, RefreshCw, Loader2, AlertTriangle, ChevronDown, ChevronUp, Download } from 'lucide-react';
import { api } from '../api.js';
import { formatBytes, formatDate, formatDuration, MODE_LABELS, statusLabel } from '../utils.js';

export default function AdminGenerations({ refreshKey }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState({ search: '', status: '' });
  const [expanded, setExpanded] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams({ limit: '300' });
      if (query.search.trim()) params.set('search', query.search.trim());
      if (query.status) params.set('status', query.status);
      const res = await api(`/admin/generations?${params.toString()}`);
      setItems(res.generations);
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
          <div className="eyebrow"><HistoryIcon size={14} /> Pełny rejestr AI</div>
          <h1>Historia generowania pluginów</h1>
          <p>Wszystkie zlecenia ze wszystkich kont: opisy, polecenia edycji, wyniki AI, błędy i rozmiary plików JAR.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)} disabled={loading}>
          {loading ? <span className="spinner spinner-sm" /> : <RefreshCw size={16} />} Odśwież
        </button>
      </div>

      <div className="filter-bar card card-pad filter-card">
        <div className="input-icon filter-search">
          <Search size={17} />
          <input
            className="input" type="search" placeholder="Szukaj po użytkowniku, projekcie lub treści polecenia…"
            value={query.search} onChange={(e) => setQuery({ ...query, search: e.target.value })}
          />
        </div>
        <select className="select filter-select" value={query.status} onChange={(e) => setQuery({ ...query, status: e.target.value })} aria-label="Filtruj po statusie">
          <option value="">Wszystkie statusy</option>
          <option value="success">Gotowe</option>
          <option value="failed">Błędy</option>
          <option value="running">W trakcie</option>
          <option value="queued">W kolejce</option>
        </select>
        {(query.search || query.status) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery({ search: '', status: '' })}>Wyczyść filtry</button>
        )}
        <span className="filter-count">Znaleziono: <strong>{items.length}</strong></span>
      </div>

      {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}

      <div className="card table-card">
        {loading ? (
          <div className="loading-panel"><Loader2 size={26} className="spin" /><p>Wczytywanie historii…</p></div>
        ) : items.length === 0 ? (
          <div className="empty-panel">
            <HistoryIcon size={32} />
            <h3>Brak generowań</h3>
            <p>Nie znaleziono zleceń pasujących do filtrów.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table generations-table">
              <thead>
                <tr>
                  <th>#</th><th>Data</th><th>Użytkownik</th><th>Projekt</th><th>Tryb</th><th>Cel</th>
                  <th>Status</th><th>Czas</th><th>Wersja / JAR</th><th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((g) => (
                  <FragmentRow key={g.id} g={g} expanded={expanded === g.id} onToggle={() => setExpanded((cur) => (cur === g.id ? null : g.id))} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function FragmentRow({ g, expanded, onToggle }) {
  return (
    <>
      <tr className={expanded ? 'row-expanded' : ''}>
        <td className="muted">{g.id}</td>
        <td className="nowrap">{formatDate(g.createdAt, false)}<br /><span className="muted small">{new Date(g.createdAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</span></td>
        <td><strong>{g.username}</strong></td>
        <td><strong>{g.projectName}</strong><br /><span className="mono muted small">{g.artifactName}.jar</span></td>
        <td><span className={`mode-chip mode-${g.mode}`}>{MODE_LABELS[g.mode] || g.mode}</span></td>
        <td className="nowrap">{g.serverType} {g.mcVersion}</td>
        <td><span className={`status-pill status-${g.status === 'success' ? 'success' : g.status === 'failed' ? 'failed' : 'running'}`}><i />{statusLabel(g.status)}</span></td>
        <td className="nowrap">{formatDuration(g.durationMs)}</td>
        <td className="nowrap">
          {g.versionNo ? `v${g.versionNo}` : '—'}
          {g.jarSize ? <><br /><span className="muted small"><Download size={11} /> {formatBytes(g.jarSize)}</span></> : null}
        </td>
        <td>
          <button type="button" className="icon-btn" onClick={onToggle} aria-label={expanded ? 'Zwiń szczegóły' : 'Pokaż szczegóły'} title={expanded ? 'Zwiń szczegóły' : 'Pokaż szczegóły'}>
            {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="detail-row">
          <td colSpan={10}>
            <div className="generation-details">
              <div>
                <span className="detail-label">Polecenie użytkownika</span>
                <p>{g.prompt}</p>
              </div>
              {g.summary && (
                <div>
                  <span className="detail-label">Podsumowanie AI</span>
                  <p>{g.summary}</p>
                </div>
              )}
              {g.error && (
                <div>
                  <span className="detail-label">Błąd</span>
                  <p className="bad-text">{g.error}</p>
                </div>
              )}
              <div className="generation-details-meta">
                <span>ID projektu: <strong>{g.projectId}</strong></span>
                <span>ID kompilacji: <strong>{g.buildId || '—'}</strong></span>
                <span>Start: <strong>{formatDate(g.createdAt)}</strong></span>
                <span>Koniec: <strong>{formatDate(g.finishedAt)}</strong></span>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
