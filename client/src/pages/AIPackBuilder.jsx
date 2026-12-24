import { useState } from 'react';
import { Sparkles, Download, Loader2, Package, AlertTriangle, Check } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

const SERVER_TYPES = ['Paper', 'Purpur', 'Spigot'];
const MC_VERSIONS = ['1.16.5','1.17.1','1.18.2','1.19.4','1.20.1','1.20.4','1.20.6','1.21.1','1.21.4','1.21.8','1.21.11'];

export default function AIPackBuilder({ config }) {
  const toast = useToast();
  const [description, setDescription] = useState('');
  const [serverType, setServerType] = useState('');
  const [mcVersion, setMcVersion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const generate = async () => {
    if (description.trim().length < 10) {
      toast.push('Opisz serwer dokładniej (co najmniej 10 znaków).', 'error');
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const body = { description: description.trim() };
      if (serverType) body.serverType = serverType;
      if (mcVersion) body.mcVersion = mcVersion;
      const data = await api('/server-builder/ai-build', { method: 'POST', body });
      setResult(data);
      toast.push('Paczka serwera wygenerowana przez AI.', 'success');
    } catch (e) {
      toast.push(e.message || 'Błąd generowania paczki.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="builder-shell">
      <div className="builder-head">
        <h2><Sparkles size={20} /> Generator paczki serwera z opisu (AI) <span className="coming-soon">coming soon</span></h2>
        <p>Opisz serwer, a AI dobierze pluginy, rangi, MOTD i ustawienia, a następnie zbuduje paczkę ZIP.</p>
      </div>

      <div className="builder-grid">
        <div className="builder-col">
          <label className="field">
            <span className="label">Opis serwera</span>
            <textarea
              className="textarea textarea-lg"
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Np. Serwer survival z ekonomią, ochroną terenu, rangami VIP/SVIP i eventami. Chcę pluginy LuckPerms, EssentialsX, Vault, WorldGuard, PlaceholderAPI. Serwer dla 100 graczy, optymalizacja włączona."
              maxLength={3000}
            />
          </label>

          <div className="builder-row">
            <label className="field">
              <span className="label">Silnik (opcjonalnie)</span>
              <select className="select" value={serverType} onChange={(e) => setServerType(e.target.value)}>
                <option value="">AI wybierze</option>
                {SERVER_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="label">Wersja MC (opcjonalnie)</span>
              <select className="select" value={mcVersion} onChange={(e) => setMcVersion(e.target.value)}>
                <option value="">AI wybierze</option>
                {MC_VERSIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          </div>

          <button type="button" className="btn btn-primary" onClick={generate} disabled={loading}>
            {loading ? <><Loader2 size={16} className="spin" /> Generowanie…</> : <><Sparkles size={16} /> Generuj paczkę</>}
          </button>
        </div>

        <div className="builder-col">
          {result && (
            <div className="builder-result">
              <div className="builder-result-head">
                <Package size={20} />
                <div>
                  <strong>{result.options?.name}</strong>
                  <small>{result.options?.serverType} {result.options?.mcVersion} · {result.options?.mode}</small>
                </div>
              </div>

              <div className="builder-stats">
                <div className="tool-stat"><span>Pliki</span><strong>{result.summary?.filesCount}</strong></div>
                <div className="tool-stat"><span>Rozmiar</span><strong>{Math.round((result.pack?.zipSize || 0) / 1024)} KB</strong></div>
                <div className="tool-stat"><span>Pluginy</span><strong>{result.options?.plugins?.length || 0}</strong></div>
              </div>

              {result.warnings?.length > 0 && (
                <div className="builder-warnings">
                  {result.warnings.map((w, i) => (
                    <div key={i} className="banner banner-info banner-sm"><AlertTriangle size={15} /><span>{w}</span></div>
                  ))}
                </div>
              )}

              <div className="builder-plugins">
                <strong>Pluginy:</strong> {(result.options?.plugins || []).join(', ') || 'brak'}
              </div>

              {result.files?.length > 0 && (
                <details className="builder-files">
                  <summary>Pliki w paczce ({result.files.length})</summary>
                  <ul>
                    {result.files.map((f) => <li key={f}>{f}</li>)}
                  </ul>
                </details>
              )}

              <p className="tool-hint">Paczka zawiera server.jar (silnik + wersja MC) i pluginy w folderze plugins/. Pliki konfiguracyjne (server.properties, start.sh itd.) są w głównym katalogu. Pluginy, których nie udało się pobrać, są wymienione w plugins/PLUGINS.txt.</p>

              {result.pack?.downloadUrl && (
                <a href={result.pack.downloadUrl} className="btn btn-primary" download>
                  <Download size={16} /> Pobierz paczkę ZIP
                </a>
              )}

              <p className="tool-hint"><Check size={13} /> AI model: {result.aiModel}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
