import { useCallback, useEffect, useState } from 'react';
import {
  BrainCircuit, SlidersHorizontal, Settings2, Loader2, AlertTriangle, Save, PlugZap,
  CheckCircle2, XCircle, KeyRound, Globe, Cpu, Thermometer, Hash, Info, ExternalLink,
  Users, Database, ShieldCheck, Sparkles
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

const SECTION_META = {
  ai: {
    eyebrow: 'Zewnętrzny model językowy', title: 'Ustawienia AI', icon: BrainCircuit,
    desc: 'Skonfiguruj dostawcę i klucz API. Bez poprawnego klucza generowanie i edycja przez AI są wyłączone — aplikacja wyraźnie to pokazuje i nie udaje AI.'
  },
  generator: {
    eyebrow: 'Kompilacja i limity', title: 'Ustawienia generatora', icon: SlidersHorizontal,
    desc: 'Domyślny cel nowych pluginów, liczba automatycznych napraw przez AI, czas kompilacji Maven oraz limity rozmiaru projektu.'
  },
  app: {
    eyebrow: 'Wygląd i dostępność', title: 'Ustawienia całej aplikacji', icon: Settings2,
    desc: 'Nazwa, hasło, stopka, e-mail wsparcia oraz możliwość rejestracji nowych kont. Zmiany działają od razu w całej aplikacji.'
  }
};

const AI_PRESETS = [
  { label: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
  { label: 'OpenRouter', provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { label: 'Anthropic', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-3-5-sonnet-latest' },
  { label: 'Ollama (lokalnie)', provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder:14b' }
];

const MODEL_SUGGESTIONS = ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4o', 'openai/gpt-4o-mini', 'anthropic/claude-3-5-sonnet', 'claude-3-5-sonnet-latest', 'claude-sonnet-4-20250514', 'qwen2.5-coder:14b'];

function makeForm(section, data) {
  if (section === 'ai') {
    const a = data.ai || {};
    return {
      provider: a.provider || 'openai', baseUrl: a.baseUrl || 'https://api.openai.com/v1', model: a.model || '',
      temperature: a.temperature ?? 0.2, maxTokens: a.maxTokens ?? 12000, apiKey: '', clearKey: false
    };
  }
  if (section === 'generator') {
    const g = data.generator || {};
    return {
      defaultServer: g.defaultServer || 'Paper', defaultVersion: g.defaultVersion || '1.21.4',
      maxFixAttempts: g.maxFixAttempts ?? 2, compileTimeout: g.compileTimeout ?? 240,
      maxFiles: g.maxFiles ?? 80, maxTotalKb: g.maxTotalKb ?? 512
    };
  }
  const a = data.app || {};
  return {
    name: a.name || '', tagline: a.tagline || '', supportEmail: a.supportEmail || '',
    footerText: a.footerText || '', registrationEnabled: Boolean(a.registrationEnabled)
  };
}

const SIGN = (form) => JSON.stringify(form);

export default function AdminSettings({ section, refreshConfig }) {
  const meta = SECTION_META[section];
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [baseline, setBaseline] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    setFormError('');
    setTestResult(null);
    try {
      const res = await api('/admin/settings');
      setSettings(res);
      const next = makeForm(section, res);
      setForm(next);
      setBaseline(SIGN(next));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => { load(); }, [load, tick]);

  if (loading && !form) {
    return <div className="loading-panel card card-pad"><Loader2 size={26} className="spin" /><p>Wczytywanie ustawień…</p></div>;
  }
  if (error && !form) {
    return (
      <div className="card card-pad empty-panel">
        <AlertTriangle size={32} />
        <h3>Nie udało się wczytać ustawień</h3>
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setTick((t) => t + 1)}>Spróbuj ponownie</button>
      </div>
    );
  }

  const dirty = form ? SIGN(form) !== baseline : false;
  const update = (patch) => { setForm((prev) => ({ ...prev, ...patch })); setFormError(''); setTestResult(null); };

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (section === 'ai') {
        const body = {
          provider: form.provider, baseUrl: form.baseUrl.trim(), model: form.model.trim(),
          temperature: Number(form.temperature), maxTokens: Number(form.maxTokens), clearKey: Boolean(form.clearKey)
        };
        if (form.apiKey.trim()) body.apiKey = form.apiKey.trim();
        const res = await api('/admin/settings/ai', { method: 'PUT', body });
        setSettings((prev) => ({ ...prev, ai: res.ai }));
        const next = makeForm('ai', { ai: res.ai });
        setForm(next);
        setBaseline(SIGN(next));
        toast.push(res.message || 'Ustawienia AI zapisane.');
      } else if (section === 'generator') {
        const body = {
          defaultServer: form.defaultServer, defaultVersion: form.defaultVersion,
          maxFixAttempts: Number(form.maxFixAttempts), compileTimeout: Number(form.compileTimeout),
          maxFiles: Number(form.maxFiles), maxTotalKb: Number(form.maxTotalKb)
        };
        const res = await api('/admin/settings/generator', { method: 'PUT', body });
        setSettings((prev) => ({ ...prev, generator: res.generator }));
        const next = makeForm('generator', { generator: res.generator });
        setForm(next);
        setBaseline(SIGN(next));
        toast.push(res.message || 'Ustawienia generatora zapisane.');
      } else {
        const body = {
          name: form.name.trim(), tagline: form.tagline.trim(), supportEmail: form.supportEmail.trim(),
          footerText: form.footerText.trim(), registrationEnabled: Boolean(form.registrationEnabled)
        };
        const res = await api('/admin/settings/app', { method: 'PUT', body });
        setSettings((prev) => ({ ...prev, app: res.app }));
        const next = makeForm('app', { app: res.app });
        setForm(next);
        setBaseline(SIGN(next));
        await refreshConfig?.();
        toast.push(res.message || 'Ustawienia aplikacji zapisane.');
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTestBusy(true);
    setTestResult(null);
    try {
      const res = await api('/admin/settings/ai/test', { method: 'POST' });
      setTestResult({ ok: true, message: res.message, detail: `Model ${res.model} odpowiedział: „${res.reply}”` });
      toast.push('Połączenie z AI działa.');
    } catch (err) {
      setTestResult({ ok: false, message: err.message });
    } finally {
      setTestBusy(false);
    }
  };

  const aiSaved = settings?.ai;
  const applyPreset = (p) => {
    update({ provider: p.provider, baseUrl: p.baseUrl, model: p.model, clearKey: false, apiKey: form.apiKey });
  };

  return (
    <div className="section-page">
      <div className="section-head section-head-row">
        <div>
          <div className="eyebrow"><meta.icon size={14} /> {meta.eyebrow}</div>
          <h1>{meta.title}</h1>
          <p>{meta.desc}</p>
        </div>
        {dirty && <span className="dirty-pill"><i /> Niezapisane zmiany</span>}
      </div>

      {section === 'ai' && aiSaved && (
        <div className={`banner ${aiSaved.configured ? 'banner-success' : 'banner-warn'}`}>
          {aiSaved.configured ? <CheckCircle2 size={21} /> : <KeyRound size={21} />}
          <div>
            <strong>{aiSaved.configured ? 'Generowanie AI jest aktywne' : 'Generowanie AI jest wyłączone'}</strong>
            <span>
              {aiSaved.configured
                ? `Dostawca: ${aiSaved.provider === 'anthropic' ? 'Anthropic' : 'OpenAI-compatible'} · model: ${aiSaved.model}. Użytkownicy mogą generować i edytować pluginy.`
                : 'Użytkownicy widzą wyraźny komunikat o braku konfiguracji. Konta, panel, baza, kompilacja i pobieranie działają niezależnie. Dodaj klucz API i model, aby włączyć AI.'}
            </span>
          </div>
        </div>
      )}

      <form className="card card-pad settings-card" onSubmit={save}>
        {formError && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{formError}</span></div>}

        {section === 'ai' && (
          <>
            <div className="settings-section-title">
              <div className="icon-badge icon-badge-purple"><BrainCircuit size={19} /></div>
              <div>
                <h2>Połączenie z modelem</h2>
                <p>Obsługiwani są dostawcy zgodni z OpenAI Chat Completions oraz Anthropic Messages API.</p>
              </div>
            </div>

            <div className="settings-presets">
              <span> Szybkie presety:</span>
              {AI_PRESETS.map((p) => (
                <button type="button" key={p.label} className="quick-chip" onClick={() => applyPreset(p)}>{p.label}</button>
              ))}
            </div>

            <div className="form-grid">
              <label className="field">
                <span className="label">Dostawca AI</span>
                <select className="select" value={form.provider} onChange={(e) => update({ provider: e.target.value })} disabled={saving}>
                  <option value="openai">OpenAI i API zgodne z OpenAI (OpenRouter, Groq, DeepSeek, Ollama…)</option>
                  <option value="anthropic">Anthropic (Messages API)</option>
                </select>
                <span className="hint">Presety ustawiają dostawcę, adres API i przykładowy model. Model możesz wpisać własny.</span>
              </label>
              <label className="field">
                <span className="label"><Globe size={14} /> Adres API (Base URL)</span>
                <input className="input mono" value={form.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" disabled={saving} spellCheck={false} />
                <span className="hint">Dla OpenAI-compatible backend dopisuje <code>/chat/completions</code>. Dla Anthropic: <code>/v1/messages</code>.</span>
              </label>
              <label className="field">
                <span className="label"><Cpu size={14} /> Model</span>
                <input className="input mono" list="ai-model-list" value={form.model} onChange={(e) => update({ model: e.target.value })} placeholder="np. gpt-4.1-mini" disabled={saving} spellCheck={false} />
                <datalist id="ai-model-list">{MODEL_SUGGESTIONS.map((m) => <option key={m} value={m} />)}</datalist>
                <span className="hint">Dokładna nazwa modelu zależy od dostawcy. Model musi dobrze generować kod Java i duże odpowiedzi JSON.</span>
              </label>
              <label className="field">
                <span className="label"><KeyRound size={14} /> Klucz API</span>
                <input
                  className="input" type="password" autoComplete="new-password" value={form.apiKey}
                  onChange={(e) => update({ apiKey: e.target.value, clearKey: false })}
                  placeholder={aiSaved?.hasKey ? `Zapisany: ${aiSaved.keyMasked || 'klucz nieczytelny'} — wpisz nowy, aby zmienić` : 'Wklej klucz API dostawcy'}
                  disabled={saving} spellCheck={false}
                />
                <div className="key-line">
                  {aiSaved?.hasKey
                    ? <span className={`key-state ${aiSaved.keyUnreadable ? 'warn' : 'ok'}`}>{aiSaved.keyUnreadable ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />} {aiSaved.keyUnreadable ? 'Zapisany klucz jest nieczytelny (zmieniono APP_SECRET?). Wpisz klucz ponownie.' : `Klucz zapisany w bazie (zaszyfrowany): ${aiSaved.keyMasked}`}</span>
                    : <span className="key-state warn"><AlertTriangle size={14} /> Brak zapisanego klucza API</span>}
                </div>
                {aiSaved?.hasKey && (
                  <label className="checkbox-row checkbox-danger">
                    <input type="checkbox" checked={form.clearKey} disabled={saving || form.apiKey.trim().length > 0} onChange={(e) => update({ clearKey: e.target.checked })} />
                    <span>Usuń zapisany klucz API przy zapisie (wyłączy AI)</span>
                  </label>
                )}
                <span className="hint">Klucz jest szyfrowany AES-256-GCM i nigdy nie jest odsyłany do przeglądarki. Pozostaw pole puste, aby zachować obecny klucz.</span>
              </label>
              <label className="field">
                <span className="label"><Thermometer size={14} /> Temperatura: {Number(form.temperature).toFixed(2)}</span>
                <input className="range" type="range" min="0" max="1.5" step="0.05" value={Number(form.temperature)} onChange={(e) => update({ temperature: Number(e.target.value) })} disabled={saving} />
                <span className="hint">Niższa wartość (0–0.3) daje bardziej przewidywalny kod. Zakres: 0–1.5.</span>
              </label>
              <label className="field">
                <span className="label"><Hash size={14} /> Maksymalna liczba tokenów odpowiedzi</span>
                <input className="input" type="number" min="256" max="32000" step="256" value={form.maxTokens} onChange={(e) => update({ maxTokens: e.target.value })} disabled={saving} />
                <span className="hint">Zakres 256–32000. Dla dużych pluginów zalecane 8000–16000. Zbyt mała wartość może uciąć JSON.</span>
              </label>
            </div>

            {form.clearKey && <div className="banner banner-error banner-sm"><AlertTriangle size={17} /><div><strong>Klucz API zostanie usunięty po zapisie.</strong><span>Generowanie AI zostanie wyłączone do czasu podania nowego klucza.</span></div></div>}
            {dirty && <div className="banner banner-info banner-sm"><Info size={17} /><div><strong>Masz niezapisane zmiany.</strong><span>Najpierw zapisz ustawienia, a potem przetestuj połączenie — test używa zapisanej konfiguracji.</span></div></div>}
            {testResult && (
              <div className={`banner ${testResult.ok ? 'banner-success' : 'banner-error'} banner-sm`} role="status">
                {testResult.ok ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                <div><strong>{testResult.ok ? 'Test połączenia zakończony sukcesem' : 'Test połączenia nie powiódł się'}</strong><span>{testResult.message}{testResult.detail ? ` ${testResult.detail}` : ''}</span></div>
              </div>
            )}

            <div className="settings-actions">
              <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
                {saving ? <span className="spinner spinner-sm" /> : <Save size={16} />}
                {saving ? 'Zapisywanie…' : 'Zapisz ustawienia AI'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={testConnection} disabled={testBusy || saving || dirty || !aiSaved?.configured} title={dirty ? 'Najpierw zapisz zmiany' : !aiSaved?.configured ? 'Najpierw skonfiguruj AI' : 'Wyślij krótkie zapytanie testowe do modelu'}>
                {testBusy ? <span className="spinner spinner-sm" /> : <PlugZap size={16} />}
                {testBusy ? 'Testowanie…' : 'Testuj połączenie'}
              </button>
              {!aiSaved?.configured && !dirty && <span className="hint">Test będzie dostępny po zapisaniu klucza i modelu.</span>}
            </div>

            <div className="info-callout">
              <h3><Info size={17} /> Czego potrzeba, aby generowanie działało?</h3>
              <ul>
                <li><strong>Klucz API</strong> z konta dostawcy modelu (np. OpenAI, OpenRouter, Anthropic) lub lokalny serwer zgodny z OpenAI (np. Ollama).</li>
                <li><strong>Nazwa modelu</strong>, który obsługuje rozmowy i generowanie kodu (np. <code>gpt-4.1-mini</code>, <code>openai/gpt-4o-mini</code>, <code>claude-3-5-sonnet-latest</code>).</li>
                <li><strong>Dostęp serwera do internetu</strong> (lub do lokalnego modelu) oraz do repozytoriów Maven przy kompilacji.</li>
                <li><strong>Konto z limitem</strong> wystarczającym na odpowiedzi o długości kilkunastu tysięcy tokenów.</li>
              </ul>
              <p>Bez tych elementów aplikacja nadal działa: konta, role, projekty, historia, panel admina, konfiguracja i kompilator są sprawne, ale przycisk generowania jest zablokowany z jasnym komunikatem. Aplikacja nie używa udawanego AI.</p>
            </div>
          </>
        )}

        {section === 'generator' && (
          <>
            <div className="settings-section-title">
              <div className="icon-badge icon-badge-orange"><SlidersHorizontal size={19} /></div>
              <div>
                <h2>Domyślne wartości i limity</h2>
                <p>Te ustawienia są używane przez formularz generatora oraz backend przy każdym zadaniu.</p>
              </div>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="label">Domyślny serwer nowych pluginów</span>
                <select className="select" value={form.defaultServer} onChange={(e) => update({ defaultServer: e.target.value })} disabled={saving}>
                  {(settings?.options?.serverTypes || ['Paper', 'Purpur', 'Spigot']).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <span className="hint">Użytkownik może zmienić serwer w formularzu. Backend dobiera paper-api, purpur-api lub spigot-api.</span>
              </label>
              <label className="field">
                <span className="label">Domyślna wersja Minecraft</span>
                <select className="select" value={form.defaultVersion} onChange={(e) => update({ defaultVersion: e.target.value })} disabled={saving}>
                  {(settings?.options?.mcVersions || []).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <span className="hint">Zakres 1.16.5 – 1.21.11. Dla każdej wersji dobierana jest odpowiednia wersja Javy i API.</span>
              </label>
              <label className="field">
                <span className="label">Automatyczne naprawy błędów przez AI</span>
                <input className="input" type="number" min="0" max="4" step="1" value={form.maxFixAttempts} onChange={(e) => update({ maxFixAttempts: e.target.value })} disabled={saving} />
                <span className="hint">0–4. Po błędzie kompilacji backend wysyła błędy Maven do AI i ponawia kompilację. 0 wyłącza automatyczną naprawę.</span>
              </label>
              <label className="field">
                <span className="label">Limit czasu kompilacji (sekundy)</span>
                <input className="input" type="number" min="60" max="600" step="10" value={form.compileTimeout} onChange={(e) => update({ compileTimeout: e.target.value })} disabled={saving} />
                <span className="hint">60–600 s. Pierwsza kompilacja pobiera zależności Maven, więc może trwać dłużej.</span>
              </label>
              <label className="field">
                <span className="label">Maksymalna liczba plików w projekcie</span>
                <input className="input" type="number" min="10" max="200" step="1" value={form.maxFiles} onChange={(e) => update({ maxFiles: e.target.value })} disabled={saving} />
                <span className="hint">10–200 plików. Limit jest sprawdzany po odpowiedzi AI.</span>
              </label>
              <label className="field">
                <span className="label">Maksymalny łączny rozmiar projektu (KB)</span>
                <input className="input" type="number" min="16" max="2048" step="16" value={form.maxTotalKb} onChange={(e) => update({ maxTotalKb: e.target.value })} disabled={saving} />
                <span className="hint">16–2048 KB. Chroni bazę i model przed zbyt dużymi projektami.</span>
              </label>
            </div>
            <div className="settings-actions">
              <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
                {saving ? <span className="spinner spinner-sm" /> : <Save size={16} />}
                {saving ? 'Zapisywanie…' : 'Zapisz ustawienia generatora'}
              </button>
            </div>
            <div className="info-callout">
              <h3><Info size={17} /> Jak działa kompilacja?</h3>
              <p>Backend tworzy izolowany katalog roboczy, generuje <code>pom.xml</code> z zależnością API dla wybranego serwera i wersji, a następnie uruchamia <code>mvn -B -DskipTests package</code>. Kod użytkownika nie jest uruchamiany. Po sukcesie sprawdzany jest JAR (obecność <code>plugin.yml</code> i klas) i zapisywany w prywatnym katalogu artefaktów.</p>
            </div>
          </>
        )}

        {section === 'app' && (
          <>
            <div className="settings-section-title">
              <div className="icon-badge icon-badge-purple"><Settings2 size={19} /></div>
              <div>
                <h2>Tożsamość i dostępność</h2>
                <p>Zmiany w nazwie, haśle i stopce są widoczne na stronie logowania i w aplikacji użytkownika.</p>
              </div>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="label">Nazwa aplikacji</span>
                <input className="input" value={form.name} onChange={(e) => update({ name: e.target.value })} maxLength={60} disabled={saving} />
                <span className="hint">2–60 znaków.</span>
              </label>
              <label className="field">
                <span className="label">E-mail wsparcia (opcjonalnie)</span>
                <input className="input" type="email" value={form.supportEmail} onChange={(e) => update({ supportEmail: e.target.value })} maxLength={254} placeholder="np. pomoc@twojadomena.pl" disabled={saving} />
                <span className="hint">Wyświetlany w stopce, gdy użytkownik potrzebuje kontaktu z administratorem.</span>
              </label>
              <label className="field field-full">
                <span className="label">Hasło aplikacji (tagline)</span>
                <input className="input" value={form.tagline} onChange={(e) => update({ tagline: e.target.value })} maxLength={180} disabled={saving} />
                <span className="hint">Krótki opis wyświetlany na stronie logowania. Maks. 180 znaków.</span>
              </label>
              <label className="field field-full">
                <span className="label">Tekst stopki</span>
                <input className="input" value={form.footerText} onChange={(e) => update({ footerText: e.target.value })} maxLength={200} disabled={saving} />
              </label>
            </div>

            <div className="toggle-card">
              <div className="toggle-icon"><Users size={20} /></div>
              <div className="toggle-copy">
                <strong>Rejestracja nowych kont</strong>
                <p>Gdy wyłączysz rejestrację, nowi użytkownicy nie założą konta. Logowanie istniejących kont nadal działa. Administrator zawsze może nadać rolę i utworzyć konto przez zmianę danych istniejącego użytkownika.</p>
              </div>
              <button
                type="button" role="switch" aria-checked={form.registrationEnabled} aria-label="Rejestracja nowych kont"
                className={`switch ${form.registrationEnabled ? 'on' : ''}`}
                onClick={() => update({ registrationEnabled: !form.registrationEnabled })} disabled={saving}
              ><span /></button>
            </div>

            <div className="app-preview">
              <span className="detail-label">Podgląd</span>
              <div className="app-preview-bar">
                <div><strong>{form.name || 'CytrusCode Plugin AI'}</strong><span>{form.tagline || 'Brak hasła aplikacji'}</span></div>
                <span className={`status-pill ${form.registrationEnabled ? 'status-success' : 'status-failed'}`}><i />{form.registrationEnabled ? 'Rejestracja włączona' : 'Rejestracja wyłączona'}</span>
              </div>
              <small>{form.footerText || 'Brak tekstu stopki'}{form.supportEmail ? ` · Wsparcie: ${form.supportEmail}` : ''}</small>
            </div>

            <div className="settings-actions">
              <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
                {saving ? <span className="spinner spinner-sm" /> : <Save size={16} />}
                {saving ? 'Zapisywanie…' : 'Zapisz ustawienia aplikacji'}
              </button>
            </div>
          </>
        )}
      </form>

      {section === 'ai' && (
        <div className="two-col settings-help-grid">
          <div className="card card-pad">
            <div className="card-title-row">
              <div className="icon-badge"><ShieldCheck size={19} /></div>
              <div><h2>Bezpieczeństwo klucza</h2><p>Jak chronimy dane dostępowe?</p></div>
            </div>
            <ul className="check-list">
              <li><CheckCircle2 size={15} /> Klucz API jest szyfrowany algorytmem AES-256-GCM kluczem pochodzącym z <code>APP_SECRET</code> (lub pliku <code>data/.app_secret</code>).</li>
              <li><CheckCircle2 size={15} /> API nigdy nie zwraca klucza — pokazuje tylko zamaskowany podgląd.</li>
              <li><CheckCircle2 size={15} /> Klucz nie trafia do logów aktywności ani do plików projektów.</li>
              <li><CheckCircle2 size={15} /> W trybie produkcyjnym ustaw własny, długi <code>APP_SECRET</code> i nie udostępniaj katalogu <code>data/</code>.</li>
            </ul>
          </div>
          <div className="card card-pad">
            <div className="card-title-row">
              <div className="icon-badge icon-badge-orange"><Database size={19} /></div>
              <div><h2>Gdzie ustawić klucz?</h2><p>Panel admina → Ustawienia AI</p></div>
            </div>
            <p className="muted">Klucz API możesz uzyskać w panelu wybranego dostawcy modelu. Po zapisaniu ustawień użyj przycisku „Testuj połączenie”, a potem wróć do generatora i opisz pierwszy plugin.</p>
            <a className="btn btn-secondary btn-block" href="/" target="_blank" rel="noreferrer"><Sparkles size={16} /> Otwórz generator pluginów <ExternalLink size={14} /></a>
          </div>
        </div>
      )}
    </div>
  );
}
