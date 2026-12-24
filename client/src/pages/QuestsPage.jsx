import { useState } from 'react';
import { Target, Download, Copy } from 'lucide-react';
import { useToast } from '../components/Toast.jsx';

export default function QuestsPage() {
  const toast = useToast();
  const [name, setName] = useState('PierwszyKrok');
  const [type, setType] = useState('mine');
  const [target, setTarget] = useState('stone');
  const [amount, setAmount] = useState('64');
  const [reward, setReward] = useState('give %player% diamond 1');
  const safe = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'Quest';
  const yaml = `quests:\n  ${safe}:\n    type: ${type}\n    target: ${target}\n    amount: ${Number(amount) || 1}\n    reward: "${reward.replace(/"/g, '\\"')}"\n    message: "&aUkonczono quest ${safe}!"\n`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div className="section-page">
      <div className="section-head"><div><div className="eyebrow"><Target size={14} /> Kreator questów</div><h1>Questy na serwerze</h1><p>Definicja questu: typ, cel, ilość, nagroda. Eksport do YAML (plugin questów, np. Quests, BeautyQuests).</p></div></div>
      <div className="card" style={{ padding: 20 }}>
        <div className="tool-grid-2">
          <label className="field"><span className="label">Nazwa questa</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span className="label">Typ</span><select className="select" value={type} onChange={(e) => setType(e.target.value)}><option value="mine">Kopanie</option><option value="kill">Zabijanie</option><option value="craft">Crafting</option><option value="fish">Łowienie</option><option value="playtime">Czas gry</option></select></label>
          <label className="field"><span className="label">Cel (np. stone, zombie)</span><input className="input" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className="field"><span className="label">Ilość</span><input className="input" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        </div>
        <label className="field"><span className="label">Nagroda (komenda)</span><input className="input" value={reward} onChange={(e) => setReward(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const b = new Blob([yaml], { type: 'text/yaml' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${safe}.yml`; a.click(); URL.revokeObjectURL(u); }}><Download size={14} /> Pobierz YAML</button>
        </div>
        <pre className="tool-pre" style={{ marginTop: 14 }}>{yaml}</pre>
      </div>
    </div>
  );
}
