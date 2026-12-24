import { useState } from 'react';
import { ShoppingCart, Download, Copy } from 'lucide-react';
import { useToast } from '../components/Toast.jsx';

export default function ShopPage() {
  const toast = useToast();
  const [shopName, setShopName] = useState('sklep');
  const [currency, setCurrency] = useState('coins');
  const [items, setItems] = useState('diamond, 100, 5\niron_ingot, 20, 10\ngolden_apple, 500, 1');
  const list = items.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [mat, price, amt] = l.split(',').map((s) => s.trim());
    return { mat: mat || 'stone', price: Number(price) || 0, amt: Number(amt) || 1 };
  });
  const yaml = `shops:\n  ${shopName}:\n    currency: ${currency}\n    items:\n${list.map((it) => `      - material: ${it.mat.toUpperCase()}\n        price: ${it.price}\n        amount: ${it.amt}`).join('\n')}\n`;
  const cmds = list.map((it) => `/shop add ${shopName} ${it.mat} ${it.price} ${it.amt}`).join('\n');
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div className="section-page">
      <div className="section-head"><div><div className="eyebrow"><ShoppingCart size={14} /> Kreator sklepu</div><h1>Sklep na serwerze</h1><p>Lista przedmiotów z cenami → YAML sklepu (np. ShopGUIPlus) i komendy.</p></div></div>
      <div className="card" style={{ padding: 20 }}>
        <div className="tool-grid-2">
          <label className="field"><span className="label">Nazwa sklepu</span><input className="input" value={shopName} onChange={(e) => setShopName(e.target.value)} /></label>
          <label className="field"><span className="label">Waluta</span><select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}><option value="coins">coins</option><option value="vault">vault</option><option value="xp">xp</option></select></label>
        </div>
        <label className="field"><span className="label">Przedmioty: materiał, cena, ilość (jedna linia)</span><textarea className="textarea textarea-lg" rows={6} value={items} onChange={(e) => setItems(e.target.value)} spellCheck={false} /></label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(cmds)}><Copy size={14} /> Kopiuj komendy</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const b = new Blob([yaml], { type: 'text/yaml' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${shopName}.yml`; a.click(); URL.revokeObjectURL(u); }}><Download size={14} /> Pobierz YAML</button>
        </div>
        <pre className="tool-pre" style={{ marginTop: 14 }}>{yaml}</pre>
      </div>
    </div>
  );
}
