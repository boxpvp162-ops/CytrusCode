import { useState } from 'react';
import { Bot, Download, Loader2, Sparkles, FileText, Check, AlertTriangle } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

export default function BotCreator({ config }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const generate = async () => {
    if (description.trim().length < 10) {
      toast.push('Opisz bota dokładniej (co najmniej 10 znaków).', 'error');
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const body = { description: description.trim() };
      if (name.trim()) body.name = name.trim();
      const data = await api('/bot-creator/generate', { method: 'POST', body });
      setResult(data);
      toast.push('Bot Discord wygenerowany przez AI.', 'success');
    } catch (e) {
      toast.push(e.message || 'Błąd generowania bota.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="builder-shell">
      <div className="builder-head">
        <h2><Bot size={20} /> Kreator bota Discord (AI)</h2>
        <p>Opisz bota, a AI wygeneruje kompletny projekt Node.js (discord.js) z komendami, eventami i README. Pobierzesz go jako ZIP.</p>
      </div>

      <div className="builder-grid">
        <div className="builder-col">
          <label className="field">
            <span className="label">Nazwa bota (opcjonalnie)</span>
            <input className="input" type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="CytrusBot" />
          </label>
          <label className="field">
            <span className="label">Opis bota</span>
            <textarea
              className="textarea textarea-lg"
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Np. Bot Discord dla serwera Minecraft: komenda /status pokazuje liczbę graczy online, /regulamin wysyła regulamin, /ticket tworzy ticket na serwerze. Bot ma też wysyłać ogłoszenia na kanał."
              maxLength={3000}
            />
          </label>

          <button type="button" className="btn btn-primary" onClick={generate} disabled={loading}>
            {loading ? <><Loader2 size={16} className="spin" /> Generowanie…</> : <><Sparkles size={16} /> Generuj bota</>}
          </button>
        </div>

        <div className="builder-col">
          {result && (
            <div className="builder-result">
              <div className="builder-result-head">
                <Bot size={20} />
                <div>
                  <strong>{result.name}</strong>
                  <small>{result.description}</small>
                </div>
              </div>

              <div className="builder-stats">
                <div className="tool-stat"><span>Pliki</span><strong>{result.files?.length || 0}</strong></div>
              </div>

              {result.files?.length > 0 && (
                <details className="builder-files" open>
                  <summary>Pliki w projekcie ({result.files.length})</summary>
                  <ul>
                    {result.files.map((f) => <li key={f}><FileText size={13} /> {f}</li>)}
                  </ul>
                </details>
              )}

              <p className="tool-hint">Projekt Node.js z discord.js v14. Kroki: rozpakuj ZIP, ustaw DISCORD_TOKEN i CLIENT_ID w pliku .env (skopiuj z .env.example), uruchom <code>npm install</code> i <code>node index.js</code>. Zarejestruj komendy slash przez skrypt deploy-commands (opis w README.md).</p>

              {result.downloadUrl && (
                <a href={result.downloadUrl} className="btn btn-primary" download>
                  <Download size={16} /> Pobierz projekt ZIP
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
