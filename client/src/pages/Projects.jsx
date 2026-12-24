import { useCallback, useEffect, useState } from 'react';
import {
  FolderKanban, Plus, Download, FileArchive, Trash2, Loader2, AlertTriangle,
  FolderOpen, Boxes, FileCode2, Clock
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
import { formatBytes, formatDate, jarDownloadName, statusLabel } from '../utils.js';

export function StatusPill({ status }) {
  const cls = status === 'success' || status === 'ready' ? 'success' : status === 'failed' ? 'failed' : status === 'active' ? 'active' : 'running';
  return <span className={`status-pill status-${cls}`}><i />{statusLabel(status)}</span>;
}

export default function Projects({ refreshKey, onOpenProject, onNewProject, onChanged }) {
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api('/projects');
      setProjects(res.projects);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); load(); }, [load, refreshKey, tick]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api(`/projects/${deleteTarget.id}`, { method: 'DELETE' });
      toast.push(res.message || 'Projekt usunięty.');
      setDeleteTarget(null);
      onChanged?.();
      setTick((t) => t + 1);
    } catch (err) {
      toast.push(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="section-page">
      <div className="section-head section-head-row">
        <div>
          <div className="eyebrow"><FolderKanban size={14} /> Twoja biblioteka</div>
          <h1>Moje projekty</h1>
          <p>Wszystkie pluginy utworzone na Twoim koncie. Otwórz projekt, edytuj go przez rozmowę lub pobierz gotowe pliki.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onNewProject}><Plus size={17} /> Nowy plugin</button>
      </div>

      {loading ? (
        <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie projektów…</p></div>
      ) : error ? (
        <div className="card card-pad empty-panel">
          <AlertTriangle size={32} />
          <h3>Nie udało się wczytać projektów</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
        </div>
      ) : projects.length === 0 ? (
        <div className="card card-pad empty-panel">
          <div className="empty-icon"><FolderOpen size={34} /></div>
          <h3>Nie masz jeszcze żadnych pluginów</h3>
          <p>Opisz pierwszy plugin po polsku. AI napisze kod, a Maven skompiluje prawdziwy plik .JAR.</p>
          <button type="button" className="btn btn-primary" onClick={onNewProject}><Plus size={17} /> Wygeneruj pierwszy plugin</button>
        </div>
      ) : (
        <>
          <div className="summary-strip">
            <span><FolderKanban size={15} /> Projektów: <strong>{projects.length}</strong></span>
            <span><Boxes size={15} /> Gotowych: <strong>{projects.filter((p) => p.latestSuccess).length}</strong></span>
            <span><FileCode2 size={15} /> Plików łącznie: <strong>{projects.reduce((n, p) => n + p.filesCount, 0)}</strong></span>
          </div>
          <div className="project-grid">
            {projects.map((p) => (
              <article className="card project-card" key={p.id}>
                <div className="project-card-head">
                  <div className="artifact-icon"><FileCode2 size={20} /></div>
                  <div className="project-card-title">
                    <h3>{p.name}</h3>
                    <span className="mono">{p.artifactName}.jar</span>
                  </div>
                  <StatusPill status={p.active ? 'generating' : p.status} />
                </div>
                <p className="project-desc">{p.description}</p>
                {p.lastError && !p.active && (
                  <div className="project-error"><AlertTriangle size={14} /><span>{p.lastError}</span></div>
                )}
                <div className="project-facts">
                  <div><span>Cel</span><strong>{p.serverType} {p.mcVersion}</strong></div>
                  <div><span>Pliki</span><strong>{p.filesCount}</strong></div>
                  <div><span>Wersje</span><strong>{p.buildsCount}</strong></div>
                  <div><span>Aktualizacja</span><strong>{formatDate(p.updatedAt)}</strong></div>
                </div>
                {p.latestSuccess && (
                  <div className="project-jar">
                    <span><Download size={14} /> {jarDownloadName(p.latestSuccess.artifactName, p.latestSuccess.versionNo)} · {formatBytes(p.latestSuccess.jarSize)}</span>
                  </div>
                )}
                <div className="project-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenProject(p.id)}>
                    <FolderOpen size={15} /> Otwórz projekt
                  </button>
                  {p.latestSuccess && (
                    <>
                      <a className="btn btn-secondary btn-sm" href={p.latestSuccess.jarUrl}><Download size={15} /> .JAR</a>
                      <a className="btn btn-ghost btn-sm" href={p.latestSuccess.sourceUrl} title="Pobierz źródła ZIP"><FileArchive size={15} /></a>
                    </>
                  )}
                  <button
                    type="button" className="btn btn-ghost btn-sm btn-danger-ghost project-delete" title="Usuń projekt"
                    onClick={() => setDeleteTarget(p)} disabled={p.active}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {deleteTarget && (
        <ConfirmModal
          title={`Usunąć projekt „${deleteTarget.name}”?`}
          danger
          busy={deleting}
          confirmLabel="Usuń projekt i pliki"
          onClose={() => { if (!deleting) setDeleteTarget(null); }}
          onConfirm={confirmDelete}
        >
          <p>Projekt, wszystkie wersje, pliki źródłowe oraz pliki <strong>.jar</strong> i <strong>.zip</strong> zostaną trwale usunięte.</p>
          <p className="muted"><Clock size={14} /> Tej operacji nie można cofnąć.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
