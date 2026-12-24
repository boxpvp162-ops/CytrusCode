import { useState } from 'react';
import { BarChart3, Activity } from 'lucide-react';

export default function StatsPage() {
  const [players, setPlayers] = useState('120');
  const [tps, setTps] = useState('19.5');
  const [mem, setMem] = useState('4096');
  const [used, setUsed] = useState('2800');
  const [chunks, setChunks] = useState('4200');
  const p = Number(players) || 0;
  const t = Number(tps) || 0;
  const m = Number(mem) || 1;
  const u = Number(used) || 0;
  const c = Number(chunks) || 0;
  const memPct = Math.min(100, (u / m) * 100);
  const health = t >= 19.5 ? 'Doskonały' : t >= 18 ? 'Dobry' : t >= 15 ? 'Średni' : 'Zły';
  const color = t >= 19.5 ? '#6ee7b7' : t >= 18 ? '#fde68a' : t >= 15 ? '#fdba74' : '#fda4af';
  return (
    <div className="section-page">
      <div className="section-head"><div><div className="eyebrow"><BarChart3 size={14} /> Dashboard statystyk</div><h1>Statystyki serwera</h1><p>Wpisz aktualne wartości z serwera, aby zobaczyć stan i rekomendacje.</p></div></div>
      <div className="card" style={{ padding: 20 }}>
        <div className="tool-grid-3">
          <label className="field"><span className="label">Gracze online</span><input className="input" type="number" value={players} onChange={(e) => setPlayers(e.target.value)} /></label>
          <label className="field"><span className="label">TPS</span><input className="input" type="number" step={0.1} value={tps} onChange={(e) => setTps(e.target.value)} /></label>
          <label className="field"><span className="label">RAM przydzielony (MB)</span><input className="input" type="number" value={mem} onChange={(e) => setMem(e.target.value)} /></label>
          <label className="field"><span className="label">RAM używany (MB)</span><input className="input" type="number" value={used} onChange={(e) => setUsed(e.target.value)} /></label>
          <label className="field"><span className="label">Załadowane chunki</span><input className="input" type="number" value={chunks} onChange={(e) => setChunks(e.target.value)} /></label>
        </div>
        <div className="tools-stats" style={{ marginTop: 16 }}>
          <div className="tool-stat"><span>Stan serwera</span><strong style={{ color }}>{health}</strong></div>
          <div className="tool-stat"><span>Użycie RAM</span><strong>{memPct.toFixed(1)}%</strong></div>
          <div className="tool-stat"><span>Gracze / chunk</span><strong>{c ? (p / c).toFixed(3) : '0'}</strong></div>
        </div>
        <div className="bar-track" style={{ marginTop: 14, height: 14 }}>
          <span className="bar-seg success" style={{ width: `${Math.max(2, memPct)}%`, background: memPct > 85 ? '#fda4af' : '#6ee7b7' }} />
        </div>
        <p className="tool-hint" style={{ marginTop: 12 }}><Activity size={13} /> Rekomendacja: utrzymuj TPS ≥ 19.5 i użycie RAM poniżej 85%. Jeśli RAM > 85%, zwiększ -Xmx lub zmniejsz view-distance.</p>
      </div>
    </div>
  );
}
