import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Server, PackagePlus, Boxes, Puzzle, Shield, Download, FileArchive, Loader2,
  AlertTriangle, CheckCircle2, Check, Trash2, FileText, Eye, SlidersHorizontal, Palette
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
import { formatBytes, formatDate } from '../utils.js';

const DIFFICULTIES = [
  { id: 'peaceful', label: 'Pokojowy (peaceful)' },
  { id: 'easy', label: 'Łatwy (easy)' },
  { id: 'normal', label: 'Normalny (normal)' },
  { id: 'hard', label: 'Trudny (hard)' }
];

const MC_COLORS = {
  '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa', '4': '#aa0000', '5': '#aa00aa',
  '6': '#ffaa00', '7': '#aaaaaa', '8': '#555555', '9': '#5555ff', 'a': '#ff55ff', 'b': '#55ffff',
  'c': '#ff5555', 'd': '#ff55ff', 'e': '#ffff55', 'f': '#ffffff'
};

function renderMotdLine(line) {
  const parts = [];
  let color = '#aaaaaa';
  let bold = false;
  let italic = false;
  let underline = false;
  let buffer = '';
  let key = 0;
  const flush = () => {
    if (!buffer) return;
    parts.push(
      <span
        key={key++}
        style={{
          color,
          fontWeight: bold ? 800 : 500,
          fontStyle: italic ? 'italic' : 'normal',
          textDecoration: underline ? 'underline' : 'none'
        }}
      >
        {buffer}
      </span>
    );
    buffer = '';
  };
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '&' && i + 1 < line.length) {
      if (line[i + 1] === '#' && /^[0-9a-fA-F]{6}$/.test(line.slice(i + 2, i + 8))) {
        flush();
        color = `#${line.slice(i + 2, i + 8)}`;
        i += 7;
        continue;
      }
      const code = line[i + 1].toLowerCase();
      if (MC_COLORS[code]) { flush(); color = MC_COLORS[code]; bold = false; italic = false; underline = false; i += 1; continue; }
      if (code === 'l') { flush(); bold = true; i += 1; continue; }
      if (code === 'o') { flush(); italic = true; i += 1; continue; }
      if (code === 'n') { flush(); underline = true; i += 1; continue; }
      if (code === 'r') { flush(); color = '#aaaaaa'; bold = false; italic = false; underline = false; i += 1; continue; }
    }
    buffer += ch;
  }
  flush();
  return parts;
}

function MotdPreview({ text }) {
  const lines = String(text || '').split('\n').slice(0, 2);
  return (
    <div className="motd-box" aria-label="Podgląd MOTD">
      {lines.map((line, idx) => (
        <div className="motd-line" key={idx}>{line ? renderMotdLine(line) : '\u00a0'}</div>
      ))}
    </div>
  );
}

function makeDefaults(catalog, config) {
  const firstMode = catalog.modes[0];
  return {
    name: 'CytrusPack',
    serverType: config?.defaults?.serverType || 'Paper',
    mcVersion: config?.defaults?.mcVersion || '1.21.4',
    mode: firstMode?.id || 'survival',
    motd: catalog.defaultMotd || '&6&lCytrus&r &fSerwer\n&7Zbuduj swoja przygode z CytrusCode',
    maxPlayers: 20,
    port: 25565,
    difficulty: 'normal',
    onlineMode: true,
    memoryMb: 2048,
    optimize: true,
    aikarFlags: true,
    ranks: { enabled: true, vip: '&6[VIP]', svip: '&d[SVIP]', pro: '&c[PRO]' },
    plugins: firstMode ? [...firstMode.plugins] : [],
    projectIds: []
  };
}

export default function ServerBuilder({ config }) {
  const toast = useToast();
  const [catalog, setCatalog] = useState(null);
  const [packs, setPacks] = useState([]);
  const [opt, setOpt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tick, setTick] = useState(0);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [activePath, setActivePath] = useState('');
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState('');
  const [built, setBuilt] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const firstPreview = useRef(true);

  const loadAll = useCallback(async () => {
    setLoadError('');
    try {
      const [cat, packList] = await Promise.all([api('/server-builder/catalog'), api('/server-packs')]);
      setCatalog(cat);
      setPacks(packList.packs);
      setOpt((prev) => prev || makeDefaults(cat, config));
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [config]);

  useEffect(() => { setLoading(true); loadAll(); }, [loadAll, tick]);

  // Podglad plikow paczki (odswiezany po kazdej zmianie ustawien).
  useEffect(() => {
    if (!opt) return undefined;
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api('/server-builder/preview', { method: 'POST', body: opt });
        if (cancelled) return;
        setPreview(res);
        setPreviewError('');
        setActivePath((prev) => (res.files.some((f) => f.path === prev) ? prev : (res.files.find((f) => !f.binary)?.path || res.files[0]?.path || '')));
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err.message);
          if (firstPreview.current) toast.push(err.message, 'error');
        }
      } finally {
        if (!cancelled) { setPreviewLoading(false); firstPreview.current = false; }
      }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [opt, toast]);

  const set = (key, value) => setOpt((prev) => ({ ...prev, [key]: value }));
  const setRank = (key, value) => setOpt((prev) => ({ ...prev, ranks: { ...prev.ranks, [key]: value } }));

  const chooseMode = (modeId) => {
    const mode = catalog.modes.find((m) => m.id === modeId);
    setOpt((prev) => ({ ...prev, mode: modeId, plugins: mode ? [...mode.plugins] : prev.plugins }));
  };

  const togglePlugin = (id) => setOpt((prev) => ({
    ...prev,
    plugins: prev.plugins.includes(id) ? prev.plugins.filter((p) => p !== id) : [...prev.plugins, id]
  }));

  const toggleProject = (id) => setOpt((prev) => ({
    ...prev,
    projectIds: prev.projectIds.includes(id) ? prev.projectIds.filter((p) => p !== id) : [...prev.projectIds, id]
  }));

  const activeFile = useMemo(() => preview?.files?.find((f) => f.path === activePath) || null, [preview, activePath]);
  const modeLabel = useCallback((id) => catalog?.modes?.find((m) => m.id === id)?.label || id, [catalog]);

  const build = async () => {
    if (!opt || building) return;
    setBuilding(true);
    setBuildError('');
    setBuilt(null);
    try {
      const res = await api('/server-builder/build', { method: 'POST', body: opt });
      setBuilt(res.pack);
      toast.push(res.message || 'Paczka serwera jest gotowa do pobrania.', 'success');
      const list = await api('/server-packs');
      setPacks(list.packs);
    } catch (err) {
      setBuildError(err.message);
      toast.push(err.message, 'error');
    } finally {
      setBuilding(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api(`/server-packs/${deleteTarget.id}`, { method: 'DELETE' });
      toast.push(res.message || 'Paczka usunięta.');
      if (built?.id === deleteTarget.id) setBuilt(null);
      setDeleteTarget(null);
      const list = await api('/server-packs');
      setPacks(list.packs);
    } catch (err) {
      toast.push(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="section-page">
        <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie kreatora serwera…</p></div>
      </div>
    );
  }

  if (loadError || !catalog || !opt) {
    return (
      <div className="section-page">
        <div className="card card-pad empty-panel">
          <AlertTriangle size={32} />
          <h3>Nie udało się wczytać kreatora serwera</h3>
          <p>{loadError || 'Brak danych kreatora.'}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
        </div>
      </div>
    );
  }

  const blocked = previewError && !preview;

  return (
    <div className="section-page builder-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><Server size={14} /> Kreator paczki serwera</div>
          <h1>Zbuduj gotowy serwer. Pobierz <span className="grad-text">.ZIP</span>.</h1>
          <p>Wybierz silnik, wersję, tryb, optymalizację, rangi i pluginy. Aplikacja przygotuje konfigurację, skrypty startowe i paczkę gotową do wrzucenia na serwer.</p>
        </div>
      </div>

      <div className="builder-layout">
        <form className="builder-form" onSubmit={(e) => { e.preventDefault(); build(); }}>
          <section className="card card-pad builder-card">
            <div className="form-card-head">
              <div className="icon-badge icon-badge-orange"><Boxes size={21} /></div>
              <div>
                <h2>Podstawy serwera</h2>
                <p>Nazwa paczki, silnik, wersja Minecraft i tryb rozgrywki.</p>
              </div>
            </div>

            <label className="field">
              <span className="label">Nazwa paczki</span>
              <input className="input" type="text" maxLength={40} value={opt.name} onChange={(e) => set('name', e.target.value)} placeholder="Np. CytrusPack" />
            </label>

            <div className="field-row field-row-targets">
              <div className="field">
                <span className="label"><Server size={14} /> Serwer docelowy</span>
                <div className="segmented" role="group" aria-label="Serwer docelowy">
                  {config.options.serverTypes.map((s) => (
                    <button key={s} type="button" className={opt.serverType === s ? 'active' : ''} onClick={() => set('serverType', s)} aria-pressed={opt.serverType === s}>{s}</button>
                  ))}
                </div>
              </div>
              <label className="field">
                <span className="label">Wersja Minecraft</span>
                <select className="select" value={opt.mcVersion} onChange={(e) => set('mcVersion', e.target.value)}>
                  {config.options.mcVersions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <span className="hint">Obsługiwane: 1.16.5 – 1.21.11</span>
              </label>
            </div>

            <div className="field">
              <span className="label">Tryb serwera</span>
              <div className="mode-grid" role="group" aria-label="Tryb serwera">
                {catalog.modes.map((m) => (
                  <button key={m.id} type="button" className={`mode-card ${opt.mode === m.id ? 'active' : ''}`} onClick={() => chooseMode(m.id)} aria-pressed={opt.mode === m.id}>
                    <strong>{m.label}</strong>
                    <span>{m.description}</span>
                  </button>
                ))}
              </div>
              <span className="hint">Zmiana trybu ustawia też sugerowane pluginy. Możesz je potem dowolnie zmienić.</span>
            </div>

            <label className="field">
              <span className="label"><Palette size={14} /> MOTD serwera (dwie linie)</span>
              <textarea
                className="textarea"
                rows={2}
                maxLength={120}
                value={opt.motd}
                onChange={(e) => set('motd', e.target.value)}
                placeholder="&6&lCytrus&r &fSerwer"
              />
              <span className="hint">Kody kolorów: <code>&amp;6</code>, <code>&amp;l</code> (pogrubienie), <code>&amp;r</code> (reset), HEX: <code>&amp;#FF7A1A</code>. Nowa linia = druga linia MOTD.</span>
              <MotdPreview text={opt.motd} />
            </label>
          </section>

          <section className="card card-pad builder-card">
            <div className="form-card-head">
              <div className="icon-badge icon-badge-orange"><SlidersHorizontal size={21} /></div>
              <div>
                <h2>Ustawienia i optymalizacja</h2>
                <p>Sloty, port, trudność, pamięć RAM i wydajność serwera.</p>
              </div>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="label">Maksymalna liczba graczy</span>
                <input className="input" type="number" min={1} max={500} value={opt.maxPlayers} onChange={(e) => set('maxPlayers', Number(e.target.value) || 20)} />
              </label>
              <label className="field">
                <span className="label">Port serwera</span>
                <input className="input" type="number" min={1} max={65535} value={opt.port} onChange={(e) => set('port', Number(e.target.value) || 25565)} />
              </label>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="label">Trudność</span>
                <select className="select" value={opt.difficulty} onChange={(e) => set('difficulty', e.target.value)}>
                  {DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="label">Pamięć RAM (MB)</span>
                <input className="input" type="number" min={512} max={65536} step={256} value={opt.memoryMb} onChange={(e) => set('memoryMb', Number(e.target.value) || 2048)} />
                <span className="hint">Trafia do skryptów startowych jako <code>-Xms</code> i <code>-Xmx</code>.</span>
              </label>
            </div>

            <div className="check-grid">
              <label className={`check-card ${opt.onlineMode ? 'checked' : ''}`}>
                <input type="checkbox" checked={opt.onlineMode} onChange={(e) => set('onlineMode', e.target.checked)} />
                <span className="check-mark"><Check size={12} /></span>
                <span className="check-copy">
                  <strong>Tylko oryginalne konta (online-mode)</strong>
                  <small>Gracze z pirackimi klientami nie wejdą na serwer. Wyłącz, jeśli chcesz otwarty serwer.</small>
                </span>
              </label>
              <label className={`check-card ${opt.optimize ? 'checked' : ''}`}>
                <input type="checkbox" checked={opt.optimize} onChange={(e) => set('optimize', e.target.checked)} />
                <span className="check-mark"><Check size={12} /></span>
                <span className="check-copy">
                  <strong>Optymalizacja wydajności</strong>
                  <small>Widoczność 6, symulacja 4, mniej mobów, szybsze scalanie przedmiotów i łagodniejszy chunk-gc.</small>
                </span>
              </label>
              <label className={`check-card ${opt.aikarFlags ? 'checked' : ''}`}>
                <input type="checkbox" checked={opt.aikarFlags} onChange={(e) => set('aikarFlags', e.target.checked)} />
                <span className="check-mark"><Check size={12} /></span>
                <span className="check-copy">
                  <strong>Flagi startowe Aikar</strong>
                  <small>Gotowe flagi JVM dla serwerów Minecraft w <code>start.sh</code> i <code>start.bat</code>. Polecane dla Paper i Purpur.</small>
                </span>
              </label>
            </div>
          </section>

          <section className="card card-pad builder-card">
            <div className="form-card-head">
              <div className="icon-badge icon-badge-orange"><Shield size={21} /></div>
              <div>
                <h2>System rang</h2>
                <p>Prefixy VIP, SVIP i PRO: plik dla TAB oraz komendy LuckPerms.</p>
              </div>
            </div>

            <div className="check-grid">
              <label className={`check-card ${opt.ranks.enabled ? 'checked' : ''}`}>
                <input type="checkbox" checked={opt.ranks.enabled} onChange={(e) => setRank('enabled', e.target.checked)} />
                <span className="check-mark"><Check size={12} /></span>
                <span className="check-copy">
                  <strong>Dodaj rangi do paczki</strong>
                  <small>Powstanie plik <code>ranks/luckperms-prefixes.txt</code>, a przy wybranym pluginie TAB także <code>plugins/TAB/groups.yml</code>.</small>
                </span>
              </label>
            </div>

            {opt.ranks.enabled && (
              <div className="rank-grid" style={{ marginTop: 12 }}>
                {catalog.ranks.map((key) => (
                  <label className="field" key={key}>
                    <span className="label">{key.toUpperCase()}</span>
                    <input className="input" type="text" maxLength={24} value={opt.ranks[key] || ''} onChange={(e) => setRank(key, e.target.value)} placeholder={`&6[${key.toUpperCase()}]`} />
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="card card-pad builder-card">
            <div className="form-card-head">
              <div className="icon-badge icon-badge-orange"><Puzzle size={21} /></div>
              <div>
                <h2>Menedżer pluginów</h2>
                <p>Wybierz pluginy z katalogu. W paczce znajdziesz listę z linkami do pobrania.</p>
              </div>
            </div>

            <div className="plugin-grid">
              {catalog.plugins.map((p) => {
                const checked = opt.plugins.includes(p.id);
                return (
                  <label className={`plugin-card ${checked ? 'checked' : ''}`} key={p.id}>
                    <input type="checkbox" checked={checked} onChange={() => togglePlugin(p.id)} />
                    <span className="check-mark"><Check size={11} /></span>
                    <span className="plugin-info">
                      <strong>{p.name}</strong>
                      <small>{p.description}</small>
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="builder-subhead">Twoje pluginy z CytrusCode</div>
            {catalog.builds.length === 0 ? (
              <p className="hint">Nie masz jeszcze zbudowanych pluginów. Gdy wygenerujesz plugin w generatorze, jego plik .JAR będzie można dołączyć tutaj do paczki.</p>
            ) : (
              <div className="check-grid">
                {catalog.builds.map((b) => {
                  const checked = opt.projectIds.includes(b.projectId);
                  return (
                    <label className={`check-card ${checked ? 'checked' : ''}`} key={b.projectId}>
                      <input type="checkbox" checked={checked} onChange={() => toggleProject(b.projectId)} />
                      <span className="check-mark"><Check size={12} /></span>
                      <span className="check-copy">
                        <strong>{b.projectName} <span className="mono">({b.artifactName}.jar)</span></strong>
                        <small>Zbudowany dla {b.serverType} {b.mcVersion} · {formatBytes(b.jarSize)} · wersja v{b.versionNo}. Plik trafi do folderu plugins/ paczki.</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </section>

          {buildError && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{buildError}</span></div>}
          {built && (
            <div className="banner banner-success builder-built">
              <CheckCircle2 size={22} />
              <div>
                <strong>Paczka „{built.fileName}.zip” jest gotowa</strong>
                <span>{built.fileCount} plików · {formatBytes(built.zipSize)}. Pobierz ją i wrzuć na serwer.</span>
              </div>
              <a className="btn btn-primary" href={built.downloadUrl}><Download size={17} /> Pobierz .ZIP</a>
            </div>
          )}

          <div className="builder-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={building || !opt.name.trim() || Boolean(blocked)}>
              {building ? <span className="spinner spinner-sm" /> : <PackagePlus size={19} />}
              {building ? 'Budowanie paczki…' : 'Zbuduj paczkę .ZIP'}
            </button>
            <span className="hint">Paczka zapisze się na Twoim koncie — możesz ją pobrać ponownie w każdej chwili.</span>
          </div>
        </form>

        <aside className="builder-side">
          <div className="card preview-card">
            <div className="panel-head">
              <div>
                <h3><Eye size={18} /> Podgląd paczki</h3>
                <p>{preview ? `${preview.summary.filesCount} plików · ${formatBytes(preview.summary.totalBytes)}` : 'Generowanie podglądu…'}</p>
              </div>
              {previewLoading
                ? <Loader2 size={17} className="spin" />
                : preview ? <span className="chip chip-ok"><CheckCircle2 size={12} /> aktualny</span> : null}
            </div>

            {previewError && !preview && (
              <div className="error-box error-box-sm" style={{ margin: 12 }} role="alert"><AlertTriangle size={15} /><span>{previewError}</span></div>
            )}
            {preview?.warnings?.length > 0 && (
              <div className="preview-warnings">
                {preview.warnings.map((w, i) => (
                  <div className="preview-warning" key={i}><AlertTriangle size={14} /><span>{w}</span></div>
                ))}
              </div>
            )}
            {preview ? (
              <>
                <div className="preview-files">
                  {preview.files.map((f) => (
                    <button
                      type="button"
                      key={f.path}
                      className={`preview-file ${activePath === f.path ? 'active' : ''}`}
                      onClick={() => setActivePath(f.path)}
                      title={`${f.path} · ${formatBytes(f.size)}`}
                    >
                      {f.binary ? <FileArchive size={12} /> : <FileText size={12} />}
                      {f.path}
                    </button>
                  ))}
                </div>
                <pre className="preview-code">
                  {activeFile ? (activeFile.binary ? 'Plik binarny (.jar) zostanie dołączony do paczki.' : activeFile.content) : 'Wybierz plik z listy.'}
                </pre>
              </>
            ) : (
              <div className="preview-empty">{previewError ? 'Popraw ustawienia, aby zobaczyć podgląd.' : 'Generowanie podglądu…'}</div>
            )}
          </div>
        </aside>
      </div>

      <section className="packs-block">
        <div className="block-head">
          <h2><FileArchive size={19} /> Twoje paczki serwera</h2>
          <p>Każda zbudowana paczka zostaje na koncie. Pobierz ją ponownie w dowolnym momencie.</p>
        </div>
        {packs.length === 0 ? (
          <div className="card card-pad empty-panel">
            <div className="empty-icon"><FileArchive size={34} /></div>
            <h3>Nie masz jeszcze żadnej paczki</h3>
            <p>Ustaw opcje po lewej i kliknij „Zbuduj paczkę .ZIP”. Paczka pojawi się tutaj z przyciskiem pobierania.</p>
          </div>
        ) : (
          <div className="download-list">
            {packs.map((p) => (
              <article className="card download-card" key={p.id}>
                <div className="download-icon"><FileArchive size={26} /></div>
                <div className="download-main">
                  <div className="download-title">
                    <h3>{p.fileName}.zip</h3>
                    <span className="status-pill status-success"><i />Gotowa</span>
                  </div>
                  <div className="download-meta">
                    <span>{p.serverType} {p.mcVersion}</span>
                    <span>Tryb: {modeLabel(p.mode)}</span>
                    <span>{p.fileCount} plików</span>
                    <span>{formatDate(p.createdAt)}</span>
                  </div>
                  <div className="download-specs">
                    <span>Rozmiar ZIP: <strong>{formatBytes(p.zipSize)}</strong></span>
                  </div>
                </div>
                <div className="download-actions">
                  <a className="btn btn-primary" href={p.downloadUrl}><Download size={17} /> Pobierz .ZIP</a>
                  <button type="button" className="btn btn-ghost btn-danger-ghost" title="Usuń paczkę" onClick={() => setDeleteTarget(p)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {deleteTarget && (
        <ConfirmModal
          title={`Usunąć paczkę „${deleteTarget.name}”?`}
          danger
          busy={deleting}
          confirmLabel="Usuń paczkę"
          onClose={() => { if (!deleting) setDeleteTarget(null); }}
          onConfirm={confirmDelete}
        >
          <p>Plik <strong>{deleteTarget.fileName}.zip</strong> zostanie trwale usunięty z serwera.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
