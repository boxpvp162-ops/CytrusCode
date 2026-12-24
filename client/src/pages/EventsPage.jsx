import { useState } from 'react';
import { Calendar, Download, Copy, Check } from 'lucide-react';
import { useToast } from '../components/Toast.jsx';

export default function EventsPage() {
  const toast = useToast();
  const [name, setName] = useState('EventWeekend');
  const [schedule, setSchedule] = useState('0 18 * * 5');
  const [commands, setCommands] = useState('say Event weekendowy startuje!\ngive @a diamond 5\nbroadcast &6&lZapraszamy!');
  const [repeat, setRepeat] = useState('weekly');
  const safe = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'Event';
  const lines = commands.split('\n').map((s) => s.trim()).filter(Boolean);
  const yaml = `events:\n  ${safe}:\n    schedule: "${schedule}"\n    repeat: ${repeat}\n    commands:\n${lines.map((c) => `      - "${c.replace(/"/g, '\\"')}"`).join('\n')}\n`;
  const mc = `# ${safe} — uruchom przez plugin (np. Skript/EssentialsX)\n# Cron: ${schedule} (${repeat})\n${lines.join('\n')}\n`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Nie udało się skopiować.', 'error')); };
  return (
    <div className="section-page">
      <div className="section-head"><div><div className="eyebrow"><Calendar size={14} /> Kreator eventów</div><h1>Wydarzenia na serwerze</h1><p>Zaplanuj eventy z komendami i harmonogramem. Eksport do YAML (plugin eventów) lub .mcfunction.</p></div></div>
      <div className="card" style={{ padding: 20 }}>
        <div className="tool-grid-2">
          <label className="field"><span className="label">Nazwa eventu</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span className="label">Powtarzanie</span><select className="select" value={repeat} onChange={(e) => setRepeat(e.target.value)}><option value="once">Jednorazowo</option><option value="daily">Codziennie</option><option value="weekly">Co tydzień</option><option value="monthly">Co miesiąc</option></select></label>
          <label className="field"><span className="label">Harmonogram (cron)</span><input className="input" value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="0 18 * * 5" /></label>
        </div>
        <label className="field"><span className="label">Komendy (jedna na linijkę)</span><textarea className="textarea textarea-lg" rows={6} value={commands} onChange={(e) => setCommands(e.target.value)} spellCheck={false} /></label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(mc)}><Copy size={14} /> Kopiuj .mcfunction</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const b = new Blob([yaml], { type: 'text/yaml' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${safe}.yml`; a.click(); URL.revokeObjectURL(u); }}><Download size={14} /> Pobierz YAML</button>
        </div>
        <pre className="tool-pre" style={{ marginTop: 14 }}>{yaml}</pre>
      </div>
    </div>
  );
}
