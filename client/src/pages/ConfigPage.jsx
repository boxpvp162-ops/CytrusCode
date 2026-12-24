import { useState } from 'react';
import { FileCog, Download, Copy } from 'lucide-react';
import { useToast } from '../components/Toast.jsx';

export default function ConfigPage() {
  const toast = useToast();
  const [plugin, setPlugin] = useState('EssentialsX');
  const [lines, setLines] = useState('debug: false\nlocale: pl\nstarting-balance: 100\nmax-homes: 3');
  const yaml = `# Konfiguracja ${plugin}\n${lines}\n`;
  const json = `{\n  "plugin": "${plugin}",\n${lines.split('\n').map((l) => { const [k, ...v] = l.split(':'); return `  "${(k||'').trim()}": "${(v.join(':')||'').trim()}"`; }).join(',\n')}\n}\n`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div className="section-page">
      <div className="section-head"><div><div className="eyebrow"><FileCog size={14} /> Generator konfiguracji</div><h1>Konfiguracja pluginów</h1><p>Szybko zbuduj plik konfiguracyjny (YAML/JSON) dla dowolnego pluginu.</p></div></div>
      <div className="card" style={{ padding: 20 }}>
        <label className="field"><span className="label">Nazwa pluginu</span><input className="input" value={plugin} onChange={(e) => setPlugin(e.target.value)} /></label>
        <label className="field"><span className="label">Klucze: wartość (jedna linia: klucz: wartość)</span><textarea className="textarea textarea-lg" rows={8} value={lines} onChange={(e) => setLines(e.target.value)} spellCheck={false} /></label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(json)}><Copy size={14} /> Kopiuj JSON</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const b = new Blob([yaml], { type: 'text/yaml' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = 'config.yml'; a.click(); URL.revokeObjectURL(u); }}><Download size={14} /> Pobierz YAML</button>
        </div>
        <pre className="tool-pre" style={{ marginTop: 14 }}>{yaml}</pre>
      </div>
    </div>
  );
}
