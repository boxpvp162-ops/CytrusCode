import { useCallback, useEffect, useMemo, useState } from 'react';
import { History as HistoryIcon, Loader2, AlertTriangle, FolderOpen, CheckCircle2, AlertCircle, Loader, Wrench, MessageSquareText, Sparkles } from 'lucide-react';
import { api } from '../api.js';
import { formatDate, formatDuration, MODE_LABELS, statusLabel } from '../utils.js';

const FILTERS = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'success', label: 'Gotowe' },
  { id: 'failed', label: 'Błędy' },
  { id: 'pending', label: 'W trakcie' }
];

function ModeIcon({ mode }) {
  if (mode === 'create') return <Sparkles size={14} />;
  if (mode === 'fix') return <Wrench size={14} />;
  return <MessageSquareText size={14} />;
}

function ResultIcon({ status }) {
  if (status === 'success') return <CheckCircle2 size={17} />;
  if (status === 'failed') return <AlertCircle size={17} />;
  return <Loader size={17} className="spin" />;
}

export default function History({ refreshKey, onOpenProject }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/generations');
      setItems(res.generations);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); load(); }, [load, refreshKey, tick]);

  const counts = useMemo(() => ({
    all: items.length,
    success: items.filter((i) => i.status === 'success').length,
    failed: items.filter((i) => i.status === 'failed').length,
    pending: items.filter((i) => i.status === 'queued' || i.status === 'running').length
  }), [items]);

  const visible = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'pending') return items.filter((i) => i.status === 'queued' || i.status === 'running');
    return items.filter((i) => i.status === filter);
  }, [items, filter]);

  return (
    <div className="section-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><HistoryIcon size={14} /> Pełna historia konta</div>
          <h1>Historia pluginów</h1>
          <p>Każde generowanie, edycja przez rozmowę i automatyczna naprawa. Kliknij wpis, aby otworzyć projekt i jego pliki.</p>
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-tabs">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={filter === f.id ? 'active' : ''} onClick={() => setFilter(f.id)}>
              {f.label} <span>{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTick((t) => t + 1)}>Odśwież</button>
      </div>

      {loading ? (
        <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie historii…</p></div>
      ) : error ? (
        <div className="card card-pad empty-panel">
          <AlertTriangle size={32} />
          <h3>Nie udało się wczytać historii</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="card card-pad empty-panel">
          <HistoryIcon size={34} />
          <h3>{items.length === 0 ? 'Historia jest jeszcze pusta' : 'Brak wpisów dla wybranego filtra'}</h3>
          <p>{items.length === 0 ? 'Pierwsze generowanie pojawi się tutaj automatycznie.' : 'Zmień filtr, aby zobaczyć inne operacje.'}</p>
        </div>
      ) : (
        <div className="history-list">
          {visible.map((g) => (
            <article className={`card history-item history-${g.status}`} key={g.id}>
              <div className="history-rail"><span className="history-dot"><ResultIcon status={g.status} /></span></div>
              <div className="history-main">
                <div className="history-top">
                  <div className="history-title">
                    <span className={`mode-chip mode-${g.mode}`}><ModeIcon mode={g.mode} /> {MODE_LABELS[g.mode] || g.mode}</span>
                    <h3>{g.projectName}</h3>
                    <span className="mono muted">{g.artifactName}.jar</span>
                  </div>
                  <span className={`status-pill status-${g.status === 'success' ? 'success' : g.status === 'failed' ? 'failed' : 'running'}`}><i />{statusLabel(g.status)}</span>
                </div>
                <div className="history-prompt">
                  <span>Polecenie:</span>
                  <p>{g.prompt}</p>
                </div>
                {g.summary && <p className="history-summary">{g.summary}</p>}
                {g.error && <div className="project-error"><AlertTriangle size={14} /><span>{g.error}</span></div>}
                <div className="history-foot">
                  <div className="history-meta">
                    <span>{formatDate(g.createdAt)}</span>
                    <span>{g.serverType} {g.mcVersion}</span>
                    <span>{formatDuration(g.durationMs)}</span>
                    <span>#{g.id}</span>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenProject(g.projectId)}>
                    <FolderOpen size={15} /> Otwórz projekt
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
