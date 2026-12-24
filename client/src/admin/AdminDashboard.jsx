import { useCallback, useEffect, useState } from 'react';
import {
  Users, ShieldCheck, FolderKanban, History as HistoryIcon, Hammer, HardDrive, ListVideo,
  Database, Loader2, AlertTriangle, RefreshCw, ArrowRight, Bot, Wrench, CheckCircle2, XCircle,
  ScrollText
} from 'lucide-react';
import { api } from '../api.js';
import { formatBytes, formatDate, formatDuration, statusLabel, MODE_LABELS } from '../utils.js';

function StatCard({ icon: Icon, label, value, sub, tone = 'purple' }) {
  return (
    <div className={`card stat-card admin-stat tone-${tone}`}>
      <span className={`stat-icon tone-${tone}`}><Icon size={19} /></span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}

export default function AdminDashboard({ refreshKey, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/admin/stats');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); load(); }, [load, refreshKey, tick]);

  if (loading && !data) return <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie statystyk…</p></div>;
  if (error && !data) {
    return (
      <div className="card card-pad empty-panel">
        <AlertTriangle size={32} />
        <h3>Nie udało się wczytać statystyk</h3>
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
      </div>
    );
  }

  const t = data.totals;
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.total));
  const { system } = data;

  return (
    <div className="section-page">
      <div className="section-head section-head-row">
        <div>
          <div className="eyebrow"><ShieldCheck size={14} /> Panel administratora</div>
          <h1>Dashboard i statystyki</h1>
          <p>Stan aplikacji, użytkowników, generowania AI i kompilacji Maven w jednym miejscu.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setTick((x) => x + 1)} disabled={loading}>
          {loading ? <span className="spinner spinner-sm" /> : <RefreshCw size={16} />} Odśwież dane
        </button>
      </div>

      {!system.toolchain.ready && (
        <div className="banner banner-error">
          <AlertTriangle size={20} />
          <div>
            <strong>Narzędzia kompilacji nie są gotowe</strong>
            <span>Java: {system.toolchain.javaFound ? 'OK' : 'BRAK'} · Maven: {system.toolchain.mavenFound ? 'OK' : 'BRAK'}. Skonfiguruj JAVA_HOME i MAVEN_BIN na serwerze.</span>
          </div>
        </div>
      )}

      <div className="admin-stat-grid">
        <StatCard icon={Users} label="Użytkownicy" value={t.users} sub={`aktywni: ${t.activeUsers} · zablokowani: ${t.blockedUsers}`} tone="purple" />
        <StatCard icon={ShieldCheck} label="Administratorzy" value={t.admins} sub="konta z pełnym dostępem" tone="orange" />
        <StatCard icon={FolderKanban} label="Projekty" value={t.projects} sub={`gotowe: ${t.readyProjects}`} tone="purple" />
        <StatCard icon={HistoryIcon} label="Generowania AI" value={t.generations} sub={`udane: ${t.generationsSuccess} · błędy: ${t.generationsFailed}`} tone="orange" />
        <StatCard icon={Hammer} label="Udane kompilacje" value={t.buildsSuccess} sub={`nieudane: ${t.buildsFailed}`} tone="green" />
        <StatCard icon={HardDrive} label="Pliki JAR" value={formatBytes(t.jarsBytes)} sub={`artefakty razem: ${formatBytes(t.artifactsBytes)}`} tone="purple" />
        <StatCard icon={ListVideo} label="Kolejka zadań" value={t.activeJobs} sub="zadania w kolejce lub w toku" tone="orange" />
        <StatCard icon={Database} label="Baza SQLite" value={formatBytes(t.dbBytes)} sub="trwały zapis danych" tone="green" />
      </div>

      <div className="admin-dash-grid">
        <section className="card card-pad chart-card">
          <div className="card-title-row card-title-between">
            <div>
              <h2>Generowania z ostatnich 7 dni</h2>
              <p>Liczba zleceń AI według statusu.</p>
            </div>
            <div className="chart-legend">
              <span><i className="lg success" /> Udane</span>
              <span><i className="lg failed" /> Błędy</span>
              <span><i className="lg pending" /> W toku</span>
            </div>
          </div>
          <div className="bar-chart" role="img" aria-label="Wykres generowań z ostatnich 7 dni">
            {data.byDay.map((d) => {
              const pending = Math.max(0, d.total - d.success - d.failed);
              return (
                <div className="bar-col" key={d.date} title={`${d.label}: ${d.total} łącznie, ${d.success} udanych, ${d.failed} błędów`}>
                  <span className="bar-value">{d.total}</span>
                  <div className="bar-track">
                    <div className="bar-seg pending" style={{ height: `${(pending / maxDay) * 100}%` }} />
                    <div className="bar-seg failed" style={{ height: `${(d.failed / maxDay) * 100}%` }} />
                    <div className="bar-seg success" style={{ height: `${(d.success / maxDay) * 100}%` }} />
                  </div>
                  <span className="bar-label">{d.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card card-pad system-card">
          <div className="card-title-row">
            <div className="icon-badge icon-badge-orange"><Bot size={19} /></div>
            <div>
              <h2>Status systemu</h2>
              <p>AI, kompilacja i obsługiwane wersje.</p>
            </div>
          </div>
          <div className="system-list">
            <div>
              <span><Bot size={15} /> Model AI</span>
              {system.aiConfigured
                ? <strong className="ok-text"><CheckCircle2 size={14} /> {system.aiProvider} · {system.aiModel}</strong>
                : <strong className="bad-text"><XCircle size={14} /> nieskonfigurowane</strong>}
            </div>
            <div>
              <span><Wrench size={15} /> Java (JDK 21)</span>
              {system.toolchain.javaFound ? <strong className="ok-text"><CheckCircle2 size={14} /> dostępna</strong> : <strong className="bad-text"><XCircle size={14} /> brak</strong>}
            </div>
            <div>
              <span><Hammer size={15} /> Maven</span>
              {system.toolchain.mavenFound ? <strong className="ok-text"><CheckCircle2 size={14} /> dostępny</strong> : <strong className="bad-text"><XCircle size={14} /> brak</strong>}
            </div>
            <div>
              <span><FolderKanban size={15} /> Wersje Minecraft</span>
              <strong>{system.versions.min} – {system.versions.max} <small>({system.versions.count} wersji)</small></strong>
            </div>
            <div>
              <span><ShieldCheck size={15} /> Serwery</span>
              <strong>{system.serverTypes.join(' · ')}</strong>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => onNavigate('settings-ai')}>
            <Bot size={16} /> {system.aiConfigured ? 'Zarządzaj ustawieniami AI' : 'Skonfiguruj AI teraz'} <ArrowRight size={15} />
          </button>
        </section>
      </div>

      <div className="two-col admin-recent-grid">
        <section className="card card-pad">
          <div className="card-title-row card-title-between">
            <div className="card-title-inline">
              <div className="icon-badge icon-badge-purple"><HistoryIcon size={18} /></div>
              <div>
                <h2>Ostatnie generowania</h2>
                <p>Najnowsze zlecenia użytkowników.</p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('generations')}>Wszystkie <ArrowRight size={14} /></button>
          </div>
          {data.recentGenerations.length === 0 ? (
            <p className="muted">Brak generowań. Gdy użytkownicy zaczną tworzyć pluginy, pojawią się tutaj.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table compact">
                <thead><tr><th>Projekt</th><th>Użytkownik</th><th>Tryb</th><th>Status</th><th>Czas</th></tr></thead>
                <tbody>
                  {data.recentGenerations.map((g) => (
                    <tr key={g.id}>
                      <td><strong>{g.projectName}</strong><br /><span className="mono muted small">{g.artifactName}.jar</span></td>
                      <td>{g.username}</td>
                      <td><span className={`mode-chip mode-${g.mode}`}>{MODE_LABELS[g.mode] || g.mode}</span></td>
                      <td><span className={`status-pill status-${g.status === 'success' ? 'success' : g.status === 'failed' ? 'failed' : 'running'}`}><i />{statusLabel(g.status)}</span></td>
                      <td>{formatDuration(g.durationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card card-pad">
          <div className="card-title-row card-title-between">
            <div className="card-title-inline">
              <div className="icon-badge"><ScrollText size={18} /></div>
              <div>
                <h2>Ostatnia aktywność</h2>
                <p>Logi zdarzeń z całej aplikacji.</p>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('logs')}>Wszystkie logi <ArrowRight size={14} /></button>
          </div>
          {data.recentLogs.length === 0 ? (
            <p className="muted">Brak zapisanych zdarzeń.</p>
          ) : (
            <ul className="activity-list compact">
              {data.recentLogs.map((l) => (
                <li key={l.id}>
                  <span className="activity-dot" />
                  <div>
                    <strong>{l.actor_username || 'system'} <span className="muted">· {l.action}</span></strong>
                    <p>{l.details || '—'}</p>
                    <span className="activity-time">{formatDate(l.created_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
