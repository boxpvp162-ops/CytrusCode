import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles, ArrowLeft, Download, FileArchive, Boxes, Coffee, FileCode2, Send,
  Hammer, PackageCheck, AlertTriangle, AlertCircle, CheckCircle2, Loader2, Wand2,
  MessageSquareText, TerminalSquare, LockKeyhole, Server, ShieldAlert, Wrench, Clock, Lightbulb
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import CodeViewer from '../components/CodeViewer.jsx';
import { formatBytes, formatDate, formatDuration, jarDownloadName, statusLabel, MODE_LABELS } from '../utils.js';

const EXAMPLES = [
  {
    title: 'Logowanie i rejestracja',
    text: 'Zrób plugin na logowanie i rejestrację z komendami /register i /login, zapisywaniem kont oraz konfiguracją wiadomości'
  },
  {
    title: 'GUI /menu',
    text: 'Stwórz plugin z GUI otwieranym komendą /menu. Menu ma przyciski Sklep, Spawn, Pomoc i Zamknij. Wygląd menu ma być konfigurowalny w gui.yml, a kliknięcia mają wykonywać opisane akcje.'
  },
  {
    title: 'Rangi VIP i SVIP',
    text: 'Zrób plugin z rangami VIP i SVIP, komendą /rank do nadawania rangi, kolorowym prefiksem na czacie i zapisem rang w pliku danych. Dodaj uprawnienia dla administratora.'
  },
  {
    title: 'Spawn',
    text: 'Stwórz plugin z komendami /setspawn i /spawn, zapisem lokalizacji spawnu do pliku, teleportacją z efektami i uprawnieniami cytruscode.spawn.set oraz cytruscode.spawn.use.'
  }
];

const QUICK_EDITS = [
  'Dodaj komendę /spawn',
  'Zmień wiadomości na kolorowe',
  'Dodaj system rang VIP i SVIP',
  'Dodaj GUI otwierane komendą /menu',
  'Dodaj konfigurację wiadomości w messages.yml'
];

const EDIT_EXAMPLES = new Set(QUICK_EDITS);

function BuildBadge({ status }) {
  const cls = status === 'success' || status === 'ready' ? 'success' : status === 'failed' ? 'failed' : status === 'active' ? 'active' : 'running';
  return <span className={`status-pill status-${cls}`}><i />{statusLabel(status)}</span>;
}

function GeneratorForm({ config, onCreate, busy, error, isAdmin }) {
  const [description, setDescription] = useState('');
  const [serverType, setServerType] = useState(config.defaults.serverType);
  const [mcVersion, setMcVersion] = useState(config.defaults.mcVersion);
  const textareaRef = useRef(null);
  const ai = config.ai;
  const toolchain = config.toolchain;
  const blocked = !ai.configured || !toolchain.ready;

  const applyExample = (text) => {
    setDescription(text);
    textareaRef.current?.focus();
    textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const submit = (e) => {
    e.preventDefault();
    onCreate({ description, serverType, mcVersion });
  };

  return (
    <>
      <div className="section-head">
        <div>
          <div className="eyebrow"><Sparkles size={14} /> Generator AI + Maven</div>
          <h1>Opisz plugin. Odbierz gotowy <span className="grad-text">.JAR</span>.</h1>
          <p>Napisz po polsku, co ma robić plugin. AI utworzy kod Java i pliki konfiguracyjne, a Maven skompiluje prawdziwy plik JAR.</p>
        </div>
      </div>

      {!ai.configured && (
        <div className="banner banner-warn">
          <LockKeyhole size={22} />
          <div>
            <strong>Generowanie AI nie jest skonfigurowane</strong>
            <span>
              {ai.reason || 'Brak klucza API lub modelu.'} Ta aplikacja nie udaje AI — do tworzenia kodu potrzebny jest zewnętrzny model.
              {isAdmin ? ' Otwórz panel administratora i przejdź do „Ustawienia AI”.' : ' Poproś administratora o skonfigurowanie klucza API w panelu /admin → Ustawienia AI.'}
            </span>
          </div>
          {isAdmin && <a className="btn btn-secondary btn-sm" href="/admin">Ustawienia AI</a>}
        </div>
      )}
      {!toolchain.ready && (
        <div className="banner banner-error">
          <ShieldAlert size={22} />
          <div>
            <strong>Kompilacja JAR jest niedostępna na serwerze</strong>
            <span>Nie znaleziono Javy (JDK 21) lub Mavena. Zainstaluj narzędzia i ustaw JAVA_HOME oraz MAVEN_BIN. Szczegóły w README.</span>
          </div>
        </div>
      )}

      <div className="generator-layout">
        <form className="card card-pad form-card" onSubmit={submit}>
          <div className="form-card-head">
            <div className="icon-badge icon-badge-purple"><Wand2 size={21} /></div>
            <div>
              <h2>Opisz swój plugin</h2>
              <p>Im dokładniej opiszesz funkcje, komendy i wiadomości, tym lepszy będzie efekt.</p>
            </div>
          </div>

          <label className="field">
            <span className="label">Opis pluginu po polsku</span>
            <textarea
              ref={textareaRef}
              className="textarea textarea-lg"
              rows={6}
              maxLength={5000}
              placeholder="Np. Zrób plugin na logowanie i rejestrację z komendami /register i /login, zapisywaniem kont oraz konfiguracją wiadomości…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={busy}
            />
            <span className="hint hint-row"><span>Uwzględnij komendy, uprawnienia, GUI, zapis danych i konfigurację wiadomości.</span><span>{description.length}/5000</span></span>
          </label>

          <div className="field-row field-row-targets">
            <div className="field">
              <span className="label"><Server size={14} /> Serwer docelowy</span>
              <div className="segmented" role="group" aria-label="Serwer docelowy">
                {config.options.serverTypes.map((s) => (
                  <button key={s} type="button" className={serverType === s ? 'active' : ''} onClick={() => setServerType(s)} disabled={busy} aria-pressed={serverType === s}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span className="label">Wersja Minecraft</span>
              <select className="select" value={mcVersion} onChange={(e) => setMcVersion(e.target.value)} disabled={busy}>
                {config.options.mcVersions.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <span className="hint">Obsługiwane: 1.16.5 – 1.21.11</span>
            </label>
          </div>

          {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || blocked || description.trim().length < 10}>
            {busy ? <span className="spinner spinner-sm" /> : <Sparkles size={19} />}
            {busy ? 'Tworzenie zadania…' : 'Generuj plugin'}
          </button>
          {description.trim().length > 0 && description.trim().length < 10 && <p className="hint center">Opis musi mieć co najmniej 10 znaków.</p>}
          {blocked && <p className="hint center">Przycisk będzie aktywny, gdy AI i narzędzia Java/Maven będą gotowe.</p>}
        </form>

        <aside className="generator-side">
          <div className="card card-pad side-card">
            <h3><Lightbulb size={17} /> Jak to działa?</h3>
            <ol className="steps-list">
              <li><span>1</span><div><strong>Opisujesz plugin</strong><p>Po polsku, zwykłymi słowami.</p></div></li>
              <li><span>2</span><div><strong>AI tworzy projekt</strong><p>plugin.yml, config, wiadomości i klasy Java.</p></div></li>
              <li><span>3</span><div><strong>Maven kompiluje</strong><p>Prawdziwe zależności Paper/Purpur/Spigot, bez atrap.</p></div></li>
              <li><span>4</span><div><strong>Pobierasz JAR</strong><p>Gotowy do wrzucenia w folder /plugins.</p></div></li>
            </ol>
          </div>

          <div className="card card-pad side-card">
            <h3><Boxes size={17} /> Status środowiska</h3>
            <div className="status-list">
              <div><span>Model AI</span>{ai.configured ? <span className="status-inline ok"><CheckCircle2 size={14} /> {ai.model}</span> : <span className="status-inline bad"><AlertCircle size={14} /> brak konfiguracji</span>}</div>
              <div><span>Java (JDK 21)</span>{toolchain.javaFound ? <span className="status-inline ok"><CheckCircle2 size={14} /> gotowa</span> : <span className="status-inline bad"><AlertCircle size={14} /> brak</span>}</div>
              <div><span>Maven</span>{toolchain.mavenFound ? <span className="status-inline ok"><CheckCircle2 size={14} /> gotowy</span> : <span className="status-inline bad"><AlertCircle size={14} /> brak</span>}</div>
              <div><span>Wersje MC</span><span className="status-inline neutral">{config.options.mcVersions[0]} – {config.options.mcVersions[config.options.mcVersions.length - 1]}</span></div>
            </div>
          </div>
        </aside>
      </div>

      <div className="examples-block">
        <div className="block-head">
          <h2><MessageSquareText size={19} /> Przykładowe opisy</h2>
          <p>Kliknij przykład, aby wstawić go do formularza. Możesz go dowolnie zmienić.</p>
        </div>
        <div className="example-grid">
          {EXAMPLES.map((ex) => (
            <button type="button" className="example-card" key={ex.title} onClick={() => applyExample(ex.text)} disabled={busy}>
              <span className="example-title">{ex.title}</span>
              <span className="example-text">„{ex.text}”</span>
              <span className="example-use">Użyj tego opisu <Sparkles size={13} /></span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function FileTree({ files, activePath, onSelect }) {
  const javaFiles = files.filter((f) => f.path.startsWith('src/main/java/'));
  const resourceFiles = files.filter((f) => !f.path.startsWith('src/main/java/'));
  const renderGroup = (title, list) => list.length > 0 && (
    <div className="file-group">
      <div className="file-group-title">{title} <span>{list.length}</span></div>
      {list.map((f) => (
        <button key={f.path} type="button" className={`file-item ${activePath === f.path ? 'active' : ''}`} onClick={() => onSelect(f.path)} title={f.path}>
          {f.path.endsWith('.java') ? <Coffee size={15} /> : <FileCode2 size={15} />}
          <span className="file-name">{f.path.split('/').pop()}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="file-tree">
      {renderGroup('Klasy Java', javaFiles)}
      {renderGroup('Zasoby i konfiguracja', resourceFiles)}
    </div>
  );
}

function ProjectWorkspace({ detail, activeProjectId, setActiveProjectId, config, loadProject, onProjectChanged, live, setLive }) {
  const toast = useToast();
  const [instruction, setInstruction] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [activePath, setActivePath] = useState('');
  const [codeTab, setCodeTab] = useState('files');
  const composerRef = useRef(null);
  const chatEndRef = useRef(null);

  const { project, files, builds, generations, latestSuccess } = detail;
  const latestBuild = builds[0] || null;
  const active = Boolean(project.active);
  const buildById = useMemo(() => new Map(builds.map((b) => [b.id, b])), [builds]);
  const chronological = useMemo(() => [...generations].reverse(), [generations]);
  const activeFile = files.find((f) => f.path === activePath) || files[0] || null;
  const ai = config.ai;
  const toolchain = config.toolchain;
  const canEdit = !active && ai.configured && toolchain.ready && files.length > 0;
  const hasFailedLatest = latestBuild?.status === 'failed';

  useEffect(() => {
    if (files.length === 0) { setActivePath(''); return; }
    setActivePath((prev) => (files.some((f) => f.path === prev) ? prev : files[0].path));
  }, [files]);

  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.scrollIntoView({ block: 'nearest' });
  }, [generations.length, active, activeProjectId]);

  const sendInstruction = async (text) => {
    const value = String(text ?? instruction).trim();
    if (!value) { setChatError('Napisz polecenie dla AI.'); return; }
    if (value.length < 3) { setChatError('Polecenie musi mieć co najmniej 3 znaki.'); return; }
    if (!canEdit) { setChatError('Edycja jest teraz niedostępna.'); return; }
    setSending(true);
    setChatError('');
    try {
      await api(`/projects/${activeProjectId}/edit`, { method: 'POST', body: { instruction: value } });
      setInstruction('');
      setCodeTab('files');
      setLive({ active: true, queuePosition: 1, latestBuild: null });
      detail.project.active = true;
      detail.project.status = 'generating';
      detail.project.lastError = null;
      loadProject(activeProjectId, { quiet: true });
      onProjectChanged?.();
    } catch (err) {
      setChatError(err.message);
    } finally {
      setSending(false);
    }
  };

  const quickEdit = (text) => {
    setInstruction(text);
    composerRef.current?.focus();
  };

  return (
    <div className="workspace">
      <div className="card workspace-head">
        <div className="workspace-title">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveProjectId(null)}>
            <ArrowLeft size={16} /> Nowy plugin
          </button>
          <div className="project-id">
            <div className="artifact-icon"><PackageCheck size={22} /></div>
            <div>
              <div className="project-name-row">
                <h2>{project.name}</h2>
                <BuildBadge status={active ? 'generating' : project.status} />
              </div>
              <div className="project-meta">
                <span className="mono">{project.artifactName}.jar</span>
                <span className="dot-sep" />
                <span>{project.serverType} {project.mcVersion}</span>
                <span className="dot-sep" />
                <span>{files.length} plików</span>
                <span className="dot-sep" />
                <span>wersja {latestBuild?.versionNo || 1}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="workspace-actions">
          {latestSuccess ? (
            <>
              <a className="btn btn-primary" href={latestSuccess.jarUrl}>
                <Download size={17} /> Pobierz plugin .JAR
              </a>
              <a className="btn btn-secondary" href={latestSuccess.sourceUrl}>
                <FileArchive size={17} /> Pobierz źródła ZIP
              </a>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary" disabled><Download size={17} /> Pobierz plugin .JAR</button>
              <button type="button" className="btn btn-secondary" disabled><FileArchive size={17} /> Pobierz źródła ZIP</button>
            </>
          )}
        </div>
      </div>

      {active && (
        <div className="banner banner-info workspace-progress">
          <Loader2 size={20} className="spin" />
          <div>
            <strong>{live?.queuePosition > 1 ? 'Zadanie czeka w kolejce…' : 'AI pracuje nad pluginem…'}</strong>
            <span>Model generuje lub poprawia kod, a Maven kompiluje plik JAR. Wynik pojawi się tutaj automatycznie.</span>
          </div>
          <div className="indeterminate"><span /></div>
        </div>
      )}
      {!active && project.lastError && (
        <div className="error-box workspace-error">
          <AlertCircle size={18} />
          <span><strong>Ostatnia operacja nie powiodła się:</strong> {project.lastError}</span>
        </div>
      )}

      <div className="workspace-grid">
        <section className="card chat-card">
          <div className="panel-head">
            <div>
              <h3><MessageSquareText size={18} /> Rozmowa z AI</h3>
              <p>Edytuj istniejący plugin poleceniami — bez zaczynania od zera.</p>
            </div>
            <span className={`chip chip-model ${ai.configured ? 'chip-ok' : 'chip-bad'}`} title={ai.configured ? 'Model AI' : 'Brak konfiguracji AI'}>
              <Sparkles size={12} /> {ai.configured ? ai.model : 'AI offline'}
            </span>
          </div>

          <div className="chat-scroll">
            {chronological.map((g, idx) => {
              const isLast = idx === chronological.length - 1;
              const build = g.buildId ? buildById.get(g.buildId) : null;
              const pending = g.status === 'queued' || g.status === 'running';
              return (
                <div className="chat-turn" key={g.id}>
                  <div className="bubble bubble-user">
                    <span className="bubble-label">{g.mode === 'create' ? 'Twój opis pluginu' : MODE_LABELS[g.mode] || 'Polecenie'}</span>
                    <p>{g.prompt}</p>
                    {g.mode === 'create' && (
                      <div className="bubble-meta">
                        <span><Server size={12} /> {g.serverType} {g.mcVersion}</span>
                        <span><Clock size={12} /> {formatDate(g.createdAt)}</span>
                      </div>
                    )}
                  </div>

                  {!pending && (
                    <div className={`bubble bubble-ai ${g.status === 'failed' ? 'bubble-failed' : ''}`}>
                      <div className="bubble-ai-head">
                        <span className="ai-avatar"><Sparkles size={14} /></span>
                        <span className="bubble-label">CytrusCode AI</span>
                        {g.status === 'success' ? <span className="mini-status ok"><CheckCircle2 size={13} /> Gotowe</span> : <span className="mini-status bad"><AlertCircle size={13} /> Błąd</span>}
                      </div>
                      {g.summary && <p className="ai-summary">{g.summary}</p>}
                      {g.error && <p className="ai-error">{g.error}</p>}
                      <div className="bubble-result">
                        <span className="result-meta">
                          {g.status === 'success' && build
                            ? <><PackageCheck size={14} /> {jarDownloadName(build.artifactName, build.versionNo)} · {formatBytes(build.jarSize)} · {formatDuration(g.durationMs)}</>
                            : <><Clock size={14} /> {formatDuration(g.durationMs)}</>}
                        </span>
                        {g.status === 'success' && build && (
                          <span className="result-actions">
                            <a className="btn btn-primary btn-sm" href={build.jarUrl}><Download size={14} /> .JAR</a>
                            <a className="btn btn-secondary btn-sm" href={build.sourceUrl}><FileArchive size={14} /> ZIP</a>
                          </span>
                        )}
                        {g.status === 'failed' && isLast && !active && hasFailedLatest && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => sendInstruction('Napraw błędy pluginu')} disabled={sending || !canEdit}>
                            {sending ? <span className="spinner spinner-sm" /> : <Wrench size={14} />} Napraw błędy pluginu
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {(active || sending) && (
              <div className="chat-turn">
                <div className="bubble bubble-ai bubble-working">
                  <div className="bubble-ai-head">
                    <span className="ai-avatar"><Sparkles size={14} /></span>
                    <span className="bubble-label">CytrusCode AI</span>
                    <span className="mini-status run"><Loader2 size={13} className="spin" /> {live?.queuePosition > 1 ? 'W kolejce' : 'Pracuje'}</span>
                  </div>
                  <div className="work-steps">
                    <div className="work-step active"><Wand2 size={15} /><span>Generowanie i poprawki kodu przez AI</span><i className="typing"><b /><b /><b /></i></div>
                    <div className="work-step"><Hammer size={15} /><span>Kompilacja Maven i sprawdzenie JAR</span></div>
                    <div className="work-step"><PackageCheck size={15} /><span>Zapis plików do pobrania</span></div>
                  </div>
                  <div className="progress-track"><span /></div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="composer">
            {chatError && <div className="error-box error-box-sm" role="alert"><AlertTriangle size={15} /><span>{chatError}</span></div>}
            <div className="quick-edits">
              {QUICK_EDITS.map((q) => (
                <button type="button" key={q} className="quick-chip" onClick={() => quickEdit(q)} disabled={!canEdit || sending}>
                  {q}
                </button>
              ))}
              {hasFailedLatest && (
                <button type="button" className="quick-chip quick-chip-fix" onClick={() => quickEdit('Napraw błędy pluginu')} disabled={!canEdit || sending}>
                  <Wrench size={12} /> Napraw błędy pluginu
                </button>
              )}
            </div>
            <div className="composer-row">
              <textarea
                ref={composerRef}
                className="textarea composer-input"
                rows={2}
                maxLength={5000}
                placeholder={active ? 'Trwa generowanie — poczekaj na wynik…' : 'Np. Dodaj komendę /spawn, zmień wiadomości na kolorowe, dodaj GUI…'}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendInstruction(); } }}
                disabled={!canEdit || sending}
              />
              <button type="button" className="btn btn-primary composer-send" onClick={() => sendInstruction()} disabled={!canEdit || sending || instruction.trim().length < 3}>
                {sending ? <span className="spinner spinner-sm" /> : <Send size={17} />}
                {sending ? 'Wysyłam…' : 'Wyślij'}
              </button>
            </div>
            <p className="hint">
              {!ai.configured ? 'AI nie jest skonfigurowane — edycja przez rozmowę jest wyłączona.'
                : !toolchain.ready ? 'Brak Javy lub Mavena — kompilacja jest wyłączona.'
                  : files.length === 0 ? 'Projekt nie ma jeszcze plików. Poczekaj na pierwsze generowanie.'
                    : active ? 'Trwa zadanie. Polecenia będą dostępne po jego zakończeniu.'
                      : 'Ctrl + Enter wysyła polecenie. AI modyfikuje istniejące pliki i kompiluje nową wersję .JAR.'}
            </p>
          </div>
        </section>

        <section className="card code-card">
          <div className="code-panel-head">
            <div className="code-tabs">
              <button type="button" className={codeTab === 'files' ? 'active' : ''} onClick={() => setCodeTab('files')}>
                <FileCode2 size={16} /> Pliki projektu <span className="count">{files.length}</span>
              </button>
              <button type="button" className={codeTab === 'log' ? 'active' : ''} onClick={() => setCodeTab('log')}>
                <TerminalSquare size={16} /> Dziennik Maven
                {latestBuild && <span className={`log-dot ${latestBuild.status === 'success' ? 'ok' : latestBuild.status === 'failed' ? 'bad' : 'run'}`} />}
              </button>
            </div>
            {latestBuild && (
              <span className="code-version">
                v{latestBuild.versionNo} · <BuildBadge status={latestBuild.status} />
              </span>
            )}
          </div>

          {codeTab === 'files' ? (
            files.length > 0 ? (
              <div className="code-layout">
                <FileTree files={files} activePath={activeFile?.path || ''} onSelect={setActivePath} />
                <div className="code-main">
                  {activeFile ? (
                    <CodeViewer code={activeFile.content} path={activeFile.path} />
                  ) : (
                    <div className="empty-inline">Wybierz plik z listy.</div>
                  )}
                </div>
              </div>
            ) : (
              <div className="empty-panel">
                <FileCode2 size={36} />
                <h3>Jeszcze brak plików</h3>
                <p>Gdy AI zakończy generowanie, pojawią się tutaj wszystkie pliki projektu: plugin.yml, konfiguracja i klasy Java.</p>
              </div>
            )
          ) : (
            <div className="log-panel">
              <div className="log-head">
                <div>
                  <strong>Kompilacja #{latestBuild?.versionNo || '—'}</strong>
                  <span>{latestBuild ? `${statusLabel(latestBuild.status)} · ${formatDuration(latestBuild.durationMs)} · ${formatDate(latestBuild.finishedAt || latestBuild.createdAt)}` : 'Brak kompilacji'}</span>
                </div>
                {latestBuild?.jarSha256 && <span className="chip chip-xs mono" title="SHA-256 pliku JAR">SHA-256 {latestBuild.jarSha256.slice(0, 16)}…</span>}
              </div>
              {latestBuild?.error && <div className="error-box error-box-sm"><AlertCircle size={15} /><span>{latestBuild.error}</span></div>}
              <pre className="build-log">{latestBuild?.log ? latestBuild.log : (active ? 'Kompilacja jeszcze się nie zakończyła…' : 'Brak dziennika kompilacji.')}</pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function Generator({ user, config, activeProjectId, setActiveProjectId, onProjectChanged }) {
  const toast = useToast();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [live, setLive] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const loadProject = useCallback(async (id, { quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError('');
    try {
      const data = await api(`/projects/${id}`);
      setDetail(data);
    } catch (err) {
      if (err.status === 404) {
        setDetail(null);
        setActiveProjectId(null);
      } else {
        setLoadError(err.message);
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [setActiveProjectId]);

  useEffect(() => {
    setFormError('');
    setLive(null);
    if (activeProjectId) {
      loadProject(activeProjectId);
    } else {
      setDetail(null);
      setLoadError('');
      setLoading(false);
    }
  }, [activeProjectId, loadProject, reloadTick]);

  // Automatyczne odswiezanie wyniku, gdy zadanie jest w toku.
  const isActive = Boolean(activeProjectId && detail?.project?.active);
  useEffect(() => {
    if (!isActive || !activeProjectId) return undefined;
    let stopped = false;
    const tick = async () => {
      try {
        const s = await api(`/projects/${activeProjectId}/status`);
        if (stopped) return;
        setLive(s);
        if (!s.active) {
          stopped = true;
          await loadProject(activeProjectId, { quiet: true });
          onProjectChanged?.();
          if (s.project.last_error) toast.push('Zadanie zakończyło się błędem. Szczegóły znajdziesz w rozmowie i dzienniku Maven.', 'error');
          else toast.push('Gotowe! Nowa wersja pluginu została skompilowana do pliku .JAR.', 'success');
        }
      } catch {
        // Chwilowy blad sieci nie przerywa odpytywania.
      }
    };
    const timer = window.setInterval(tick, 1300);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [isActive, activeProjectId, loadProject, onProjectChanged, toast]);

  const createProject = async (payload) => {
    setFormError('');
    const desc = payload.description.trim();
    if (desc.length < 10) { setFormError('Opisz plugin dokładniej (co najmniej 10 znaków).'); return; }
    setCreating(true);
    try {
      const res = await api('/projects/generate', { method: 'POST', body: { description: desc, serverType: payload.serverType, mcVersion: payload.mcVersion } });
      onProjectChanged?.();
      setDetail(null);
      setLive({ active: true, queuePosition: res.queueSize || 1 });
      setActiveProjectId(res.projectId);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setCreating(false);
    }
  };

  if (activeProjectId) {
    if (loading && !detail) {
      return (
        <div className="loading-panel card card-pad">
          <Loader2 size={28} className="spin" />
          <h3>Ładowanie projektu…</h3>
          <p>Pobieram pliki, historię wersji i dziennik kompilacji.</p>
        </div>
      );
    }
    if (loadError && !detail) {
      return (
        <div className="card card-pad empty-panel">
          <AlertTriangle size={34} />
          <h3>Nie udało się wczytać projektu</h3>
          <p>{loadError}</p>
          <div className="row gap">
            <button type="button" className="btn btn-secondary" onClick={() => setReloadTick((t) => t + 1)}>Spróbuj ponownie</button>
            <button type="button" className="btn btn-primary" onClick={() => setActiveProjectId(null)}>Wróć do generatora</button>
          </div>
        </div>
      );
    }
    if (detail) {
      return (
        <ProjectWorkspace
          detail={detail}
          activeProjectId={activeProjectId}
          setActiveProjectId={setActiveProjectId}
          config={config}
          loadProject={loadProject}
          onProjectChanged={onProjectChanged}
          live={live}
          setLive={setLive}
        />
      );
    }
  }

  return <GeneratorForm config={config} onCreate={createProject} busy={creating} error={formError} isAdmin={user?.role === 'admin'} />;
}
