import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileArchive, Loader2, AlertTriangle, PackageCheck, HardDrive, Layers, FolderOpen } from 'lucide-react';
import { api } from '../api.js';
import { formatBytes, formatDate, formatDuration, jarDownloadName, shortSha } from '../utils.js';

export default function Downloads({ refreshKey, onOpenProject }) {
  const [builds, setBuilds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/builds');
      setBuilds(res.builds);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); load(); }, [load, refreshKey, tick]);

  const ready = useMemo(() => builds.filter((b) => b.status === 'success'), [builds]);
  const totals = useMemo(() => ({
    jars: ready.length,
    jarBytes: ready.reduce((n, b) => n + (b.jarSize || 0), 0),
    zipBytes: ready.reduce((n, b) => n + (b.zipSize || 0), 0),
    projects: new Set(ready.map((b) => b.projectId)).size
  }), [ready]);

  return (
    <div className="section-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><Download size={14} /> Gotowe do pobrania</div>
          <h1>Pobieranie plików JAR</h1>
          <p>Każda udana kompilacja zostawia prawdziwy plik <strong>.jar</strong> oraz archiwum źródeł <strong>.zip</strong>. Pliki są prywatne — widzisz tylko swoje.</p>
        </div>
      </div>

      {!loading && !error && ready.length > 0 && (
        <div className="stat-grid stat-grid-4">
          <div className="card stat-card"><span className="stat-icon"><PackageCheck size={19} /></span><div><span>Plików JAR</span><strong>{totals.jars}</strong></div></div>
          <div className="card stat-card"><span className="stat-icon"><Layers size={19} /></span><div><span>Projekty z JAR</span><strong>{totals.projects}</strong></div></div>
          <div className="card stat-card"><span className="stat-icon"><HardDrive size={19} /></span><div><span>Rozmiar JAR</span><strong>{formatBytes(totals.jarBytes)}</strong></div></div>
          <div className="card stat-card"><span className="stat-icon"><FileArchive size={19} /></span><div><span>Rozmiar źródeł ZIP</span><strong>{formatBytes(totals.zipBytes)}</strong></div></div>
        </div>
      )}

      {loading ? (
        <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie plików…</p></div>
      ) : error ? (
        <div className="card card-pad empty-panel">
          <AlertTriangle size={32} />
          <h3>Nie udało się wczytać plików</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
        </div>
      ) : ready.length === 0 ? (
        <div className="card card-pad empty-panel">
          <div className="empty-icon"><Download size={34} /></div>
          <h3>Brak gotowych plików JAR</h3>
          <p>Gdy pierwszy plugin zostanie poprawnie skompilowany, znajdziesz tutaj plik .JAR i źródła .ZIP.</p>
          {builds.length > 0 && <p className="muted">Masz nieudane kompilacje ({builds.length}). Otwórz projekt i użyj „Napraw błędy pluginu”.</p>}
          <button type="button" className="btn btn-primary" onClick={() => onOpenProject(null)}>Przejdź do generatora</button>
        </div>
      ) : (
        <div className="download-list">
          {ready.map((b) => {
            const fileName = jarDownloadName(b.artifactName, b.versionNo);
            return (
              <article className="card download-card" key={b.id}>
                <div className="download-icon"><PackageCheck size={26} /></div>
                <div className="download-main">
                  <div className="download-title">
                    <h3>{fileName}</h3>
                    <span className="status-pill status-success"><i />Gotowy</span>
                  </div>
                  <div className="download-meta">
                    <span>Projekt: <button type="button" className="link-btn" onClick={() => onOpenProject(b.projectId)}>{b.projectName}</button></span>
                    <button type="button" className="link-btn" onClick={() => onOpenProject(b.projectId)}><FolderOpen size={13} /> Otwórz</button>
                    <span>{b.serverType} {b.mcVersion}</span>
                    <span>Wersja v{b.versionNo}</span>
                    <span>{formatDate(b.createdAt)}</span>
                    <span>Kompilacja {formatDuration(b.durationMs)}</span>
                  </div>
                  <div className="download-specs">
                    <span>JAR: <strong>{formatBytes(b.jarSize)}</strong></span>
                    <span>Źródła ZIP: <strong>{formatBytes(b.zipSize)}</strong></span>
                    <span title={b.jarSha256 || ''}>SHA-256: <code>{shortSha(b.jarSha256)}</code></span>
                  </div>
                </div>
                <div className="download-actions">
                  <a className="btn btn-primary" href={b.jarUrl}><Download size={17} /> Pobierz .JAR</a>
                  <a className="btn btn-secondary" href={b.sourceUrl}><FileArchive size={17} /> Pobierz źródła ZIP</a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
