import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Palette, Type, MessageSquareText, Wand2, LayoutGrid, Flag, AlertTriangle,
  Lock, Crown, Copy, Download, Check, Brush, Image as ImageIcon, Crop, Volume2,
  BarChart3, TerminalSquare, Sparkles, Trash2, Shield, ListChecks, Trophy, Layers, Activity, MapPin, Gift
} from 'lucide-react';
import { useToast } from '../components/Toast.jsx';

const PREMIUM_RANKS = new Set(['VIP', 'SVIP', 'PRO']);
function hasPremium(user) {
  return user?.role === 'admin' || PREMIUM_RANKS.has(String(user?.rank || '').toUpperCase());
}

/* ---------- wspolne pomocniki ---------- */

const MC_COLORS = {
  '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa', '4': '#aa0000', '5': '#aa00aa',
  '6': '#ffaa00', '7': '#aaaaaa', '8': '#555555', '9': '#5555ff', 'a': '#ff55ff', 'b': '#55ffff',
  'c': '#ff5555', 'd': '#ff55ff', 'e': '#ffff55', 'f': '#ffffff'
};

function mcSpans(line, keyBase = 'm') {
  const out = [];
  let color = '#aaaaaa';
  let bold = false;
  let italic = false;
  let underline = false;
  let buf = '';
  let k = 0;
  const flush = () => {
    if (!buf) return;
    out.push(
      <span key={`${keyBase}-${k++}`} style={{ color, fontWeight: bold ? 800 : 500, fontStyle: italic ? 'italic' : 'normal', textDecoration: underline ? 'underline' : 'none' }}>
        {buf}
      </span>
    );
    buf = '';
  };
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '&' && i + 1 < line.length) {
      if (line[i + 1] === '#' && /^[0-9a-fA-F]{6}$/.test(line.slice(i + 2, i + 8))) {
        flush(); color = `#${line.slice(i + 2, i + 8)}`; i += 7; continue;
      }
      const code = line[i + 1].toLowerCase();
      if (MC_COLORS[code]) { flush(); color = MC_COLORS[code]; bold = false; italic = false; underline = false; i += 1; continue; }
      if (code === 'l') { flush(); bold = true; i += 1; continue; }
      if (code === 'o') { flush(); italic = true; i += 1; continue; }
      if (code === 'n') { flush(); underline = true; i += 1; continue; }
      if (code === 'r') { flush(); color = '#aaaaaa'; bold = false; italic = false; underline = false; i += 1; continue; }
    }
    buf += ch;
  }
  flush();
  return out;
}

function toSection(text) {
  return String(text || '')
    .replace(/&#([0-9a-fA-F]{6})/g, (_, hex) => `§x${hex.toLowerCase().split('').map((c) => `§${c}`).join('')}`)
    .replace(/&([0-9a-fk-orA-FK-OR])/g, (_, c) => `§${c.toLowerCase()}`);
}

function motdProp(text) {
  return toSection(text)
    .split('\n')
    .slice(0, 2)
    .map((l) => l.replace(/\\/g, '\\\\').replace(/§/g, '\\u00A7'))
    .join('\\n');
}

function hexToRgb(hex) {
  const h = String(hex || '#000000').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return [parseInt(full.slice(0, 2), 16) || 0, parseInt(full.slice(2, 4), 16) || 0, parseInt(full.slice(4, 6), 16) || 0];
}
function rgbToHex(r, g, b) {
  const f = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0').toUpperCase();
  return `#${f(r)}${f(g)}${f(b)}`;
}
function lerpHex(a, b, t) {
  const A = hexToRgb(a); const B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
function hslToHex(h, s, l) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const color = l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color);
  };
  return rgbToHex(f(0), f(8), f(4));
}
function mcHex(hex) {
  return `&x${String(hex).replace('#', '').split('').map((c) => `&${c}`).join('')}`;
}
function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function downloadText(name, text, mime = 'text/plain;charset=utf-8') {
  downloadBlob(name, new Blob([text], { type: mime }));
}
async function copyText(text, toast) {
  try { await navigator.clipboard.writeText(text); toast.push('Skopiowano do schowka.', 'success'); }
  catch { toast.push('Nie udało się skopiować. Zaznacz tekst i skopiuj ręcznie.', 'error'); }
}

function ColorField({ label, value, onChange }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <span className="color-input">
        <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#ff7a1a'} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input className="input input-color-hex" type="text" maxLength={7} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      </span>
    </label>
  );
}

function OutputBox({ label, value, onCopy, rows }) {
  return (
    <div className="tool-output">
      <div className="tool-output-head">
        <span>{label}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCopy}><Copy size={13} /> Kopiuj</button>
      </div>
      <pre className="tool-pre" style={rows ? { maxHeight: rows } : undefined}>{value}</pre>
    </div>
  );
}

/* ================== DARMOWE ================== */

function HexTool() {
  const toast = useToast();
  const [text, setText] = useState('CytrusCode');
  const [c1, setC1] = useState('#FF7A1A');
  const [c2, setC2] = useState('#A78BFA');
  const [grad, setGrad] = useState(true);
  const chars = [...text];
  const legacy = chars.map((ch, i) => {
    if (ch === ' ') return ch;
    const color = grad ? lerpHex(c1, c2, chars.length > 1 ? i / (chars.length - 1) : 0) : c1;
    return `${mcHex(color)}${ch}`;
  }).join('') + '&r';
  const section = legacy.replace(/&/g, '§');
  const mini = grad ? `<gradient:${c1}:${c2}>${text}</gradient>` : `<${c1}>${text}`;
  const classic = `&6&l${text}`;
  const previewStyle = grad
    ? { backgroundImage: `linear-gradient(90deg, ${c1}, ${c2})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }
    : { color: c1 };

  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Tekst</span>
          <input className="input" type="text" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="field">
          <span className="label">Podgląd</span>
          <div className="tool-preview-box" style={{ alignItems: 'center' }}>
            <span style={{ ...previewStyle, fontSize: 26, fontWeight: 800, fontFamily: 'var(--font)' }}>{text || ' '}</span>
          </div>
        </div>
      </div>
      <div className="tool-grid-3">
        <ColorField label="Kolor 1" value={c1} onChange={setC1} />
        <ColorField label="Kolor 2 (koniec gradientu)" value={c2} onChange={setC2} />
        <label className={`check-card ${grad ? 'checked' : ''}`} style={{ marginTop: 22 }}>
          <input type="checkbox" checked={grad} onChange={(e) => setGrad(e.target.checked)} />
          <span className="check-mark"><Check size={12} /></span>
          <span className="check-copy"><strong>Gradient</strong><small>Wyłącz, aby użyć jednego koloru.</small></span>
        </label>
      </div>
      <OutputBox label="Kod & — HEX (legacy, działa od 1.16)" value={legacy} onCopy={() => copyText(legacy, toast)} />
      <OutputBox label="Kod § — do pluginów i konfiguracji" value={section} onCopy={() => copyText(section, toast)} />
      <OutputBox label="MiniMessage (Paper / Adventure)" value={mini} onCopy={() => copyText(mini, toast)} />
      <OutputBox label="Klasyczne kody kolorów" value={classic} onCopy={() => copyText(classic, toast)} />
    </div>
  );
}

const SMALL_CAPS = { a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ' };
function mapChars(text, fn) { return [...String(text || '')].map(fn).join(''); }
function smallCaps(t) { return mapChars(t, (c) => SMALL_CAPS[c.toLowerCase()] || c); }
function fullwidth(t) {
  return mapChars(t, (c) => {
    const code = c.charCodeAt(0);
    if (code === 32) return '\u3000';
    if (code >= 0x21 && code <= 0x7e) return String.fromCharCode(code + 0xfee0);
    return c;
  });
}
function boldSerif(t) {
  return mapChars(t, (c) => {
    const code = c.codePointAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d400 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d41a + code - 97);
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ce + code - 48);
    return c;
  });
}
function circled(t) {
  return mapChars(t, (c) => {
    const code = c.codePointAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x24b6 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x24d0 + code - 97);
    if (code === 48) return '⓪';
    if (code >= 49 && code <= 57) return String.fromCodePoint(0x2460 + code - 49);
    return c;
  });
}

function KapitalikTool() {
  const toast = useToast();
  const [text, setText] = useState('CytrusCode');
  const variants = [
    { name: 'Małe kapitaliki', value: smallCaps(text) },
    { name: 'Pogrubione serif', value: boldSerif(text) },
    { name: 'Pełna szerokość', value: fullwidth(text) },
    { name: 'Kółka', value: circled(text) }
  ];
  return (
    <div>
      <label className="field">
        <span className="label">Tekst do przerobienia</span>
        <input className="input" type="text" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="style-list">
        {variants.map((v) => (
          <div className="style-row" key={v.name}>
            <span className="style-name">{v.name}</span>
            <span className="style-value">{v.value || '—'}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyText(v.value, toast)}><Copy size={13} /> Kopiuj</button>
          </div>
        ))}
      </div>
      <p className="tool-hint">Te znaki działają w nickach, nazwach rang, MOTD i wiadomościach. Niektóre czcionki mogą nie wyświetlać się w starszych wersjach gry.</p>
    </div>
  );
}

function MotdTool() {
  const toast = useToast();
  const [line1, setLine1] = useState('&6&lCytrus&r &fSerwer');
  const [line2, setLine2] = useState('&7Zapraszamy! &a&nsklep.twojserwer.pl');
  const motd = `${line1}\n${line2}`;
  const propLine = `motd=${motdProp(motd)}`;
  const plain = toSection(motd);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Linia 1</span>
          <input className="input" type="text" maxLength={60} value={line1} onChange={(e) => setLine1(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Linia 2</span>
          <input className="input" type="text" maxLength={60} value={line2} onChange={(e) => setLine2(e.target.value)} />
        </label>
      </div>
      <span className="hint">Kody: <code>&amp;6</code>, <code>&amp;l</code>, <code>&amp;r</code>, HEX: <code>&amp;#FF7A1A</code>.</span>
      <div className="tool-preview-box">
        <div className="line">{mcSpans(line1, 'l1')}</div>
        <div className="line">{mcSpans(line2, 'l2')}</div>
      </div>
      <OutputBox label="Linia do server.properties" value={propLine} onCopy={() => copyText(propLine, toast)} />
      <OutputBox label="Kod § (do pluginów)" value={plain} onCopy={() => copyText(plain, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('motd.txt', `${propLine}\n`)}><Download size={14} /> Pobierz motd.txt</button>
      </div>
    </div>
  );
}

function PrefixyTool() {
  const toast = useToast();
  const [rank, setRank] = useState('vip');
  const [prefix, setPrefix] = useState('&6[VIP]');
  const [suffix, setSuffix] = useState('');
  const [nick, setNick] = useState('Gracz');
  const [message, setMessage] = useState('Cześć wszystkim!');
  const safeRank = rank.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'vip';
  const chatLine = `${prefix} ${nick} &7» &f${message}`;
  const tabLine = `${prefix}${suffix} ${nick}`;
  const groups = `${safeRank}:\n  tabprefix: "${prefix}"\n  tagprefix: "${prefix}"${suffix ? `\n  tabsuffix: "${suffix}"` : ''}\n`;
  const lp = `/lp creategroup ${safeRank}\n/lp group ${safeRank} meta setprefix "${prefix}"\n/lp group ${safeRank} setweight 10\n# Przypisz rangę graczowi: /lp user <nick> parent add ${safeRank}`;
  const usable = prefix.includes('&') || prefix.includes('§');
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Nazwa rangi (bez spacji)</span>
          <input className="input" type="text" maxLength={20} value={rank} onChange={(e) => setRank(e.target.value)} placeholder="vip" />
        </label>
        <label className="field">
          <span className="label">Prefix (z kodami kolorów)</span>
          <input className="input" type="text" maxLength={40} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="&6[VIP]" />
        </label>
        <label className="field">
          <span className="label">Suffix (opcjonalnie)</span>
          <input className="input" type="text" maxLength={40} value={suffix} onChange={(e) => setSuffix(e.target.value)} placeholder="&7★" />
        </label>
        <label className="field">
          <span className="label">Nick do podglądu</span>
          <input className="input" type="text" maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span className="label">Wiadomość do podglądu czatu</span>
        <input className="input" type="text" maxLength={80} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>
      <span className="hint">Podgląd czatu:</span>
      <div className="tool-preview-box">
        <div className="line">{mcSpans(chatLine, 'chat')}</div>
        <div className="line">{mcSpans(tabLine, 'tab')}</div>
      </div>
      {!usable && <p className="tool-hint">Wskazówka: dodaj kolor, np. <code>&amp;6[VIP]</code> albo HEX <code>&amp;#FF7A1A[VIP]</code>.</p>}
      <OutputBox label={`groups.yml (TAB) — grupa ${safeRank}`} value={groups} onCopy={() => copyText(groups, toast)} />
      <OutputBox label="Komendy LuckPerms (wklej na konsolę serwera)" value={lp} onCopy={() => copyText(lp, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('groups.yml', groups)}><Download size={14} /> Pobierz groups.yml</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('luckperms-prefixes.txt', `${lp}\n`)}><Download size={14} /> Pobierz komendy</button>
      </div>
    </div>
  );
}

function AnimatorTool() {
  const toast = useToast();
  const [name, setName] = useState('Tęcza');
  const [text, setText] = useState('CytrusCode');
  const [type, setType] = useState('rainbow');
  const [interval, setIntervalMs] = useState(200);
  const [frame, setFrame] = useState(0);
  const frames = useMemo(() => {
    const chars = [...text];
    const out = [];
    if (!chars.length) return ['&f'];
    if (type === 'blink') return [`&f&l${text}`, `&7${text}`];
    for (let f = 0; f < 8; f += 1) {
      if (type === 'rainbow') {
        out.push(chars.map((ch, i) => ch === ' ' ? ch : `${mcHex(hslToHex((f * 30 + i * 22) % 360, 85, 60))}${ch}`).join('') + '&r');
      } else {
        out.push(chars.map((ch, i) => {
          if (ch === ' ') return ch;
          const t = ((i + f * 2) % Math.max(1, chars.length)) / Math.max(1, chars.length - 1 || 1);
          return `${mcHex(lerpHex('#FF7A1A', '#A78BFA', Math.min(1, t)))}${ch}`;
        }).join('') + '&r');
      }
    }
    return out;
  }, [text, type]);

  useEffect(() => { setFrame(0); }, [frames]);
  useEffect(() => {
    const ms = Math.max(60, Math.min(2000, Number(interval) || 200));
    const timer = window.setInterval(() => setFrame((f) => (f + 1) % frames.length), ms);
    return () => window.clearInterval(timer);
  }, [frames, interval]);

  const safeName = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'CytrusAnim';
  const yaml = `${safeName}:\n  change-interval: ${Math.max(60, Number(interval) || 200)}\n  texts:\n${frames.map((f) => `  - "${String(f).replace(/"/g, '\\"')}"`).join('\n')}\n`;
  const current = frames[frame % frames.length] || '';
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Tekst animacji</span>
          <input className="input" type="text" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Nazwa animacji (do animations.yml)</span>
          <input className="input" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Typ animacji</span>
          <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="rainbow">Tęcza</option>
            <option value="gradient">Przesuwający się gradient</option>
            <option value="blink">Błysk / miganie</option>
          </select>
        </label>
        <label className="field">
          <span className="label">Szybkość (ms na klatkę)</span>
          <input className="input" type="number" min={60} max={2000} step={20} value={interval} onChange={(e) => setIntervalMs(Number(e.target.value) || 200)} />
        </label>
      </div>
      <span className="hint">Podgląd na żywo:</span>
      <div className="tool-preview-box" style={{ alignItems: 'center' }}>
        <div className="line" style={{ fontSize: 22 }}>{mcSpans(current, 'anim')}</div>
      </div>
      <OutputBox label={`animations.yml (TAB) — ${frames.length} klatek`} value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('animations.yml', yaml)}><Download size={14} /> Pobierz animations.yml</button>
        <span className="hint">Wklej animację do <code>plugins/TAB/animations.yml</code> i użyj w configu jako <code>%animation:{safeName}%</code>.</span>
      </div>
    </div>
  );
}

function GuiTool() {
  const toast = useToast();
  const [title, setTitle] = useState('&8Menu serwera');
  const [command, setCommand] = useState('menu');
  const [rows, setRows] = useState(3);
  const [items, setItems] = useState([{ slot: 13, material: 'DIAMOND', name: '&6Sklep', lore: '&7Kliknij, aby otworzyć sklep', command: 'shop' }]);
  const [selected, setSelected] = useState(13);
  const size = rows * 9;
  const visible = items.filter((it) => it.slot < size);
  const current = visible.find((it) => it.slot === selected) || null;

  const clickSlot = (slot) => {
    setSelected(slot);
    if (!items.some((it) => it.slot === slot)) {
      setItems((prev) => [...prev, { slot, material: 'STONE', name: '&fNowy przycisk', lore: '&7Opis przycisku', command: '' }]);
    }
  };
  const updateItem = (patch) => setItems((prev) => prev.map((it) => (it.slot === selected ? { ...it, ...patch } : it)));
  const removeItem = () => {
    setItems((prev) => prev.filter((it) => it.slot !== selected));
  };

  const yaml = useMemo(() => {
    const lines = [
      `menu_title: '${title.replace(/'/g, "''")}'`,
      `open_command: ${(command || 'menu').replace(/[^a-zA-Z0-9_-]/g, '') || 'menu'}`,
      `size: ${size}`,
      'items:'
    ];
    if (visible.length === 0) lines.push('  {}');
    visible.slice().sort((a, b) => a.slot - b.slot).forEach((it, idx) => {
      lines.push(`  'item${idx + 1}':`);
      lines.push(`    material: ${(it.material || 'STONE').toUpperCase().replace(/[^A-Z0-9_]/g, '') || 'STONE'}`);
      lines.push(`    slot: ${it.slot}`);
      lines.push(`    display_name: '${(it.name || '').replace(/'/g, "''")}'`);
      if (it.lore && it.lore.trim()) {
        lines.push('    lore:');
        for (const l of it.lore.split('\n')) lines.push(`    - '${l.replace(/'/g, "''")}'`);
      }
      if (it.command && it.command.trim()) {
        lines.push('    left_click_commands:');
        lines.push(`    - '[player] ${it.command.trim()}'`);
        lines.push("    - '[close]'");
      }
    });
    return `${lines.join('\n')}\n`;
  }, [title, command, size, visible]);

  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Tytuł menu (z kodami kolorów)</span>
          <input className="input" type="text" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Komenda otwierająca</span>
          <input className="input" type="text" maxLength={20} value={command} onChange={(e) => setCommand(e.target.value)} placeholder="menu" />
        </label>
        <label className="field">
          <span className="label">Liczba rzędów (1–6)</span>
          <select className="select" value={rows} onChange={(e) => { const r = Number(e.target.value); setRows(r); if (selected >= r * 9) setSelected(0); }}>
            {[1, 2, 3, 4, 5, 6].map((r) => <option key={r} value={r}>{r} ({r * 9} slotów)</option>)}
          </select>
        </label>
        <div className="field">
          <span className="label">Podpowiedź</span>
          <span className="hint">Kliknij slot na podglądzie, aby dodać lub wybrać przycisk. Eksport to konfiguracja do pluginu DeluxeMenus.</span>
        </div>
      </div>

      <div className="gui-title">{mcSpans(title, 'gt')}</div>
      <div className="gui-preview" style={{ gridTemplateColumns: 'repeat(9, minmax(0, 1fr))' }}>
        {Array.from({ length: size }, (_, slot) => {
          const it = items.find((x) => x.slot === slot);
          return (
            <button
              type="button"
              key={slot}
              className={`gui-cell ${it ? 'filled' : ''} ${selected === slot ? 'active' : ''}`}
              onClick={() => clickSlot(slot)}
              title={it ? `${(it.material || 'STONE')} — ${it.name || ''}` : `Pusty slot ${slot}`}
            >
              {it ? (it.name ? it.name.replace(/&[0-9a-fk-or]/gi, '').replace(/&#[0-9a-f]{6}/gi, '') || it.material : it.material) : ''}
            </button>
          );
        })}
      </div>

      {current && (
        <div className="tool-editor">
          <div className="tool-editor-head">
            <strong>Przycisk w slocie {selected}</strong>
            <button type="button" className="btn btn-ghost btn-sm btn-danger-ghost" onClick={removeItem}><Trash2 size={14} /> Usuń przycisk</button>
          </div>
          <div className="tool-grid-2">
            <label className="field">
              <span className="label">Materiał (np. DIAMOND, CHEST, PLAYER_HEAD)</span>
              <input className="input" type="text" maxLength={40} value={current.material || ''} onChange={(e) => updateItem({ material: e.target.value })} spellCheck={false} />
            </label>
            <label className="field">
              <span className="label">Nazwa przycisku (z kolorami)</span>
              <input className="input" type="text" maxLength={60} value={current.name || ''} onChange={(e) => updateItem({ name: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span className="label">Opis (lore) — każda linia to nowa linijka</span>
            <textarea className="textarea" rows={2} maxLength={300} value={current.lore || ''} onChange={(e) => updateItem({ lore: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Komenda po kliknięciu (bez /)</span>
            <input className="input" type="text" maxLength={80} value={current.command || ''} onChange={(e) => updateItem({ command: e.target.value })} placeholder="np. shop" />
          </label>
        </div>
      )}

      <OutputBox label={`DeluxeMenus — ${command || 'menu'}.yml`} value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${(command || 'menu').replace(/[^a-zA-Z0-9_-]/g, '') || 'menu'}.yml`, yaml)}><Download size={14} /> Pobierz YAML</button>
      </div>
    </div>
  );
}

const AIKAR_FLAGS = [
  '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200',
  '-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+AlwaysPreTouch',
  '-XX:G1NewSizePercent=30', '-XX:G1MaxNewSizePercent=40', '-XX:G1HeapRegionSize=8M',
  '-XX:G1ReservePercent=20', '-XX:G1HeapWastePercent=5', '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=15', '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5', '-XX:SurvivorRatio=32',
  '-XX:+PerfDisableSharedMem', '-XX:MaxTenuringThreshold=1'
];

function StartFlagTool() {
  const toast = useToast();
  const [memory, setMemory] = useState(2048);
  const [aikar, setAikar] = useState(true);
  const mem = Math.max(512, Math.min(65536, Number(memory) || 2048));
  const flags = aikar ? ` ${AIKAR_FLAGS.join(' ')}` : '';
  const sh = `#!/usr/bin/env bash\n# Zapisz jako server.jar obok tego pliku i uruchom: chmod +x start.sh && ./start.sh\njava -Xms${mem}M -Xmx${mem}M${flags} -jar server.jar --nogui\n`;
  const bat = `@echo off\r\njava -Xms${mem}M -Xmx${mem}M${flags} -jar server.jar --nogui\r\npause\r\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Pamięć RAM (MB)</span>
          <input className="input" type="number" min={512} max={65536} step={256} value={memory} onChange={(e) => setMemory(Number(e.target.value) || 2048)} />
        </label>
        <label className={`check-card ${aikar ? 'checked' : ''}`} style={{ marginTop: 22 }}>
          <input type="checkbox" checked={aikar} onChange={(e) => setAikar(e.target.checked)} />
          <span className="check-mark"><Check size={12} /></span>
          <span className="check-copy"><strong>Flagi Aikar</strong><small>Zestaw flag JVM, który zmniejsza lagi serwera Paper/Purpur/Spigot.</small></span>
        </label>
      </div>
      <OutputBox label="start.sh (Linux / hosting)" value={sh} onCopy={() => copyText(sh, toast)} />
      <OutputBox label="start.bat (Windows)" value={bat} onCopy={() => copyText(bat, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('start.sh', sh)}><Download size={14} /> Pobierz start.sh</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('start.bat', bat)}><Download size={14} /> Pobierz start.bat</button>
      </div>
    </div>
  );
}

const ERROR_RULES = [
  { re: /UnsupportedClassVersionError|compiled by a more recent version of the Java Runtime/i, title: 'Zła wersja Javy', cause: 'Serwer lub plugin działa na starszej Javie, niż wymaga.', fix: 'Użyj Javy 21 dla MC 1.20.5+ (i 1.21.x), Javy 17 dla 1.18–1.20.4. W start.sh ustaw właściwą Javę.' },
  { re: /Could not load 'plugins\/([^']+\.jar)'|InvalidPluginException/i, title: 'Plugin nie może się załadować', cause: 'Uszkodzony plik, zła wersja lub brak zależności.', fix: 'Pobierz plugin ponownie dla swojej wersji serwera i sprawdź, czy zależności (Vault, PlaceholderAPI itp.) są zainstalowane.' },
  { re: /UnknownDependencyException|Missing required dependency|NoClassDefFoundError/i, title: 'Brakująca zależność', cause: 'Plugin wymaga innego pluginu lub biblioteki, której nie ma na serwerze.', fix: 'Zainstaluj wskazany plugin (np. Vault, ProtocolLib) lub zaktualizuj wersję.' },
  { re: /Address already in use|FAILED TO BIND TO PORT|Failed to bind to port/i, title: 'Port jest zajęty', cause: 'Inny serwer lub proces używa tego samego portu.', fix: 'Zatrzymaj drugi serwer albo zmień port w server.properties.' },
  { re: /OutOfMemoryError|GC overhead limit exceeded/i, title: 'Brak pamięci (RAM)', cause: 'Serwer zużył całą pamięć Javy.', fix: 'Zwiększ -Xmx w start.sh (np. do 3–4 GB) i ogranicz ciężkie pluginy.' },
  { re: /You need to agree to the EULA|eula\.txt/i, title: 'EULA niezaakceptowana', cause: 'Brak eula=true w pliku eula.txt.', fix: 'Ustaw eula=true w eula.txt i uruchom serwer ponownie.' },
  { re: /Unsupported API version|Invalid plugin\.yml|Invalid description|incompatible with/i, title: 'Niezgodna wersja pluginu lub plugin.yml', cause: 'Plugin jest zbudowany na inną wersję Minecraft albo ma zły plugin.yml.', fix: 'Użyj wersji pluginu dla swojej wersji MC i sprawdź pole api-version w plugin.yml.' },
  { re: /NoSuchMethodError|NoSuchFieldError|AbstractMethodError/i, title: 'Niezgodna wersja pluginu', cause: 'Plugin wywołuje metodę, której nie ma w tej wersji serwera.', fix: 'Zaktualizuj plugin lub serwer do zgodnych wersji.' },
  { re: /UnknownHostException|Could not resolve|Connection refused|timed out/i, title: 'Problem z połączeniem sieciowym', cause: 'Serwer nie może połączyć się z bazą, API lub repozytorium.', fix: 'Sprawdź internet, DNS, firewall i dane dostępowe w konfiguracji pluginu.' },
  { re: /World .* may be corrupted|Chunk .* is missing|ZipException|corrupt/i, title: 'Uszkodzony świat lub plik', cause: 'Pliki świata albo pobrany plik są uszkodzone.', fix: 'Przywróć kopię zapasową świata i pobierz plik jeszcze raz.' },
  { re: /Main class .* was not found|ClassNotFoundException.*main class/i, title: 'Brak klasy głównej pluginu', cause: 'W plugin.yml jest zła nazwa main lub plik JAR jest niekompletny.', fix: 'Pobierz plugin ponownie. Jeśli to Twój plugin, popraw main w plugin.yml i przebuduj JAR.' },
  { re: /Cannot get plugin|Error occurred while enabling|Error occurred while disabling/i, title: 'Błąd w kodzie pluginu', cause: 'Plugin rzucił wyjątek podczas włączania lub wyłączania.', fix: 'Sprawdź pełny stack trace powyżej i zaktualizuj plugin. W naszym generatorze użyj „Napraw błędy pluginu”.' }
];

function ErrorAnalyzerTool() {
  const [log, setLog] = useState('');
  const matches = useMemo(() => {
    if (!log.trim()) return [];
    return ERROR_RULES.filter((r) => r.re.test(log));
  }, [log]);
  return (
    <div>
      <label className="field">
        <span className="label">Wklej błąd lub log z konsoli serwera</span>
        <textarea className="textarea textarea-lg" rows={7} value={log} onChange={(e) => setLog(e.target.value)} placeholder="Np. java.lang.UnsupportedClassVersionError: ..." spellCheck={false} />
      </label>
      {!log.trim() ? (
        <p className="tool-hint">Wklej fragment konsoli z błędem. Analiza działa od razu, bez wysyłania danych na serwer.</p>
      ) : matches.length === 0 ? (
        <div className="banner banner-info banner-sm"><AlertTriangle size={17} /><div><strong>Nie znaleziono znanego błędu</strong><span>Wklej większy fragment logu (z nazwą błędu i stack trace) albo sprawdź, czy wszystkie zależności są zainstalowane.</span></div></div>
      ) : (
        <div>
          <p className="tool-hint">Znaleziono <strong>{matches.length}</strong> {matches.length === 1 ? 'możliwą przyczynę' : 'możliwe przyczyny'}:</p>
          {matches.map((m) => (
            <div className="error-card" key={m.title}>
              <h4><AlertTriangle size={15} /> {m.title}</h4>
              <p><strong>Przyczyna:</strong> {m.cause}</p>
              <p><strong>Co zrobić:</strong> {m.fix}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ShopCalcTool() {
  const [players, setPlayers] = useState(150);
  const [conv, setConv] = useState(5);
  const [avg, setAvg] = useState(25);
  const [fee, setFee] = useState(2.9);
  const [hosting, setHosting] = useState(80);
  const [growth, setGrowth] = useState(5);
  const num = (v, min, max, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb; };
  const p = num(players, 0, 1000000, 150);
  const c = num(conv, 0, 100, 5);
  const a = num(avg, 0, 100000, 25);
  const f = num(fee, 0, 100, 2.9);
  const h = num(hosting, 0, 1000000, 80);
  const g = num(growth, -90, 100, 5);
  const buyers = p * (c / 100);
  const gross = buyers * a;
  const feeCost = gross * (f / 100);
  const net = gross - feeCost - h;
  const perBuyer = a * (1 - f / 100);
  const breakEven = perBuyer > 0 ? Math.ceil(h / perBuyer / (c / 100 || 1)) : 0;
  const months = Array.from({ length: 12 }, (_, i) => gross * Math.pow(1 + g / 100, i));
  const maxMonth = Math.max(1, ...months);
  const fmt = (n) => `${n.toLocaleString('pl-PL', { maximumFractionDigits: 0 })} zł`;

  return (
    <div>
      <div className="tool-grid-3">
        <label className="field"><span className="label">Gracze miesięcznie</span><input className="input" type="number" min={0} value={players} onChange={(e) => setPlayers(e.target.value)} /></label>
        <label className="field"><span className="label">Kupujący (% graczy)</span><input className="input" type="number" min={0} max={100} step={0.5} value={conv} onChange={(e) => setConv(e.target.value)} /></label>
        <label className="field"><span className="label">Średnia wartość zakupu (zł)</span><input className="input" type="number" min={0} step={1} value={avg} onChange={(e) => setAvg(e.target.value)} /></label>
        <label className="field"><span className="label">Prowizja płatności (%)</span><input className="input" type="number" min={0} max={100} step={0.1} value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        <label className="field"><span className="label">Koszt hostingu i utrzymania (zł/mies.)</span><input className="input" type="number" min={0} step={5} value={hosting} onChange={(e) => setHosting(e.target.value)} /></label>
        <label className="field"><span className="label">Wzrost graczy miesięcznie (%)</span><input className="input" type="number" min={-90} max={100} step={1} value={growth} onChange={(e) => setGrowth(e.target.value)} /></label>
      </div>
      <div className="tools-stats">
        <div className="tool-stat"><span>Przychód miesięczny (brutto)</span><strong>{fmt(gross)}</strong></div>
        <div className="tool-stat"><span>Po prowizji i hostingu</span><strong style={{ color: net >= 0 ? '#6ee7b7' : '#fda4af' }}>{fmt(net)}</strong></div>
        <div className="tool-stat"><span>Próg opłacalności</span><strong>{breakEven} graczy</strong></div>
      </div>
      <span className="hint" style={{ marginTop: 14 }}>Prognoza przychodu na 12 miesięcy (przy założonym wzroście graczy):</span>
      <div className="bar-chart" style={{ marginTop: 8 }}>
        {months.map((v, i) => (
          <div className="bar-col" key={i}>
            <span className="bar-value">{Math.round(v / 1000 * 10) / 10}k</span>
            <div className="bar-track"><span className="bar-seg success" style={{ height: `${Math.max(3, (v / maxMonth) * 100)}%` }} /></div>
            <span className="bar-label">{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const BOSSBAR_COLORS = { pink: '#ff69b4', blue: '#4aa3ff', red: '#e23c3c', green: '#36b34a', yellow: '#f2d43d', purple: '#a45cf0', white: '#ffffff' };

function BossbarTool() {
  const toast = useToast();
  const [barId, setBarId] = useState('cytrus:event');
  const [title, setTitle] = useState('&6&lCytrusCode &f— event za chwilę');
  const [color, setColor] = useState('yellow');
  const [style, setStyle] = useState('progress');
  const [value, setValue] = useState(75);
  const safeId = barId.trim().toLowerCase().replace(/[^a-z0-9_.:/-]/g, '') || 'cytrus:event';
  const val = Math.max(0, Math.min(100, Number(value) || 0));
  const json = JSON.stringify({ text: toSection(title) });
  const commands = [
    `/bossbar add ${safeId} ${json}`,
    `/bossbar set ${safeId} name ${json}`,
    `/bossbar set ${safeId} color ${color}`,
    `/bossbar set ${safeId} style ${style}`,
    `/bossbar set ${safeId} value ${val}`,
    `/bossbar set ${safeId} players @a`
  ].join('\n');
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Id paska (namespace:nazwa)</span><input className="input" type="text" maxLength={40} value={barId} onChange={(e) => setBarId(e.target.value)} /></label>
        <label className="field"><span className="label">Tytuł paska (z kolorami)</span><input className="input" type="text" maxLength={70} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field">
          <span className="label">Kolor</span>
          <select className="select" value={color} onChange={(e) => setColor(e.target.value)}>
            {Object.keys(BOSSBAR_COLORS).map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Styl</span>
          <select className="select" value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="progress">progress</option>
            <option value="notched_6">notched_6</option>
            <option value="notched_10">notched_10</option>
            <option value="notched_12">notched_12</option>
            <option value="notched_20">notched_20</option>
          </select>
        </label>
      </div>
      <label className="field"><span className="label">Postęp: {val}%</span><input type="range" min={0} max={100} value={val} onChange={(e) => setValue(Number(e.target.value))} style={{ width: '100%' }} /></label>
      <span className="hint">Podgląd na żywo:</span>
      <div className="bossbar-preview">
        <div className="bossbar-name">{mcSpans(title, 'bb')}</div>
        <div className="bossbar-track"><div className="bossbar-fill" style={{ width: `${val}%`, background: BOSSBAR_COLORS[color] }} /></div>
      </div>
      <OutputBox label="Komendy (wklej na konsole serwera)" value={commands} onCopy={() => copyText(commands, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('bossbar.mcfunction', `${commands.replace(/^\//gm, '')}\n`)}><Download size={14} /> Pobierz bossbar.mcfunction</button>
      </div>
    </div>
  );
}

/* ================== STREFA PREMIUM ================== */

function SkinEditorTool() {
  const toast = useToast();
  const canvasRef = useRef(null);
  const offRef = useRef(null);
  const pixelsRef = useRef(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState('#8b5cf6');
  const [eraser, setEraser] = useState(false);

  const redraw = () => {
    const canvas = canvasRef.current;
    const off = offRef.current;
    const pixels = pixelsRef.current;
    if (!canvas || !off || !pixels) return;
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, 64, 64);
    octx.putImageData(new ImageData(new Uint8ClampedArray(pixels), 64, 64), 0, 0);
    const ctx = canvas.getContext('2d');
    const S = canvas.width;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, S, S);
    const cell = S / 64;
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#14121c' : '#0d0b13';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    ctx.drawImage(off, 0, 0, 64, 64, 0, 0, S, S);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i <= 64; i += 1) {
      const p = i * cell;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i <= 64; i += 8) {
      const p = i * cell;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
    }
  };

  useEffect(() => {
    if (!offRef.current) {
      const off = document.createElement('canvas');
      off.width = 64; off.height = 64;
      offRef.current = off;
    }
    if (!pixelsRef.current) pixelsRef.current = new Uint8ClampedArray(64 * 64 * 4);
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paint = (e) => {
    const canvas = canvasRef.current;
    const pixels = pixelsRef.current;
    if (!canvas || !pixels) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 64);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 64);
    if (x < 0 || y < 0 || x >= 64 || y >= 64) return;
    const idx = (x + y * 64) * 4;
    if (eraser) {
      pixels[idx] = 0; pixels[idx + 1] = 0; pixels[idx + 2] = 0; pixels[idx + 3] = 0;
    } else {
      const [r, g, b] = hexToRgb(color);
      pixels[idx] = r; pixels[idx + 1] = g; pixels[idx + 2] = b; pixels[idx + 3] = 255;
    }
    redraw();
  };

  const clear = () => {
    if (pixelsRef.current) pixelsRef.current.fill(0);
    redraw();
  };

  const exportPng = () => {
    const pixels = pixelsRef.current;
    if (!pixels) return;
    const out = document.createElement('canvas');
    out.width = 64; out.height = 64;
    out.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), 64, 64), 0, 0);
    out.toBlob((blob) => {
      if (blob) { downloadBlob('skin.png', blob); toast.push('Pobrano skin.png (64×64).', 'success'); }
    }, 'image/png');
  };

  const palette = ['#8b5cf6', '#ff7a1a', '#f43f5e', '#f5d0b0', '#e0ac69', '#c68642', '#7c4a21', '#2b1b12', '#ffffff', '#9ca3af', '#374151', '#111827', '#22c55e', '#3b82f6', '#eab308', '#ec4899'];

  return (
    <div className="skin-wrap">
      <canvas
        ref={canvasRef}
        width={384}
        height={384}
        className="skin-canvas"
        onPointerDown={(e) => { drawingRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); paint(e); }}
        onPointerMove={(e) => { if (drawingRef.current) paint(e); }}
        onPointerUp={() => { drawingRef.current = false; }}
        onPointerCancel={() => { drawingRef.current = false; }}
      />
      <div>
        <div className="field">
          <span className="label">Kolor</span>
          <div className="palette">
            {palette.map((c) => (
              <button
                type="button"
                key={c}
                style={{ background: c }}
                className={!eraser && color.toLowerCase() === c ? 'active' : ''}
                onClick={() => { setColor(c); setEraser(false); }}
                title={c}
                aria-label={`Kolor ${c}`}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label">Własny kolor</span>
          <span className="color-input">
            <input type="color" value={color} onChange={(e) => { setColor(e.target.value); setEraser(false); }} aria-label="Własny kolor" />
            <input className="input input-color-hex" type="text" maxLength={7} value={color} onChange={(e) => { setColor(e.target.value); setEraser(false); }} />
          </span>
        </div>
        <div className="tool-row">
          <button type="button" className={`btn btn-sm ${eraser ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setEraser((v) => !v)}><Brush size={14} /> {eraser ? 'Gumka włączona' : 'Gumka'}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clear}><Flag size={14} /> Wyczyść</button>
        </div>
        <div className="tool-row">
          <button type="button" className="btn btn-primary" onClick={exportPng}><Download size={16} /> Pobierz skin.png (64×64)</button>
        </div>
        <p className="tool-hint">Rysuj myszką lub palcem po siatce 64×64. Plik <code>skin.png</code> możesz wgrać na konto Minecraft albo użyć jako teksturę w paczce. Pusta siatka na starcie = przezroczyste tło.</p>
      </div>
    </div>
  );
}

function BannerTool() {
  const toast = useToast();
  const canvasRef = useRef(null);
  const [title, setTitle] = useState('CYTRUS');
  const [subtitle, setSubtitle] = useState('Zapraszamy na serwer!');
  const [footer, setFooter] = useState('mc.twojserwer.pl');
  const [bg1, setBg1] = useState('#12081f');
  const [bg2, setBg2] = useState('#2a0f3d');
  const [accent, setAccent] = useState('#FF7A1A');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, bg1);
    g.addColorStop(1, bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = accent;
    for (let y = 0; y < H; y += 40) {
      for (let x = 0; x < W; x += 40) {
        if ((x / 40 + y / 40) % 2 === 0) ctx.fillRect(x, y, 40, 40);
      }
    }
    ctx.globalAlpha = 1;
    const rg = ctx.createRadialGradient(W * 0.5, H * 0.42, 20, W * 0.5, H * 0.42, W * 0.6);
    rg.addColorStop(0, 'rgba(255,122,26,0.2)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(22, 22, W - 44, H - 44);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const t = (title || 'SERWER').toUpperCase();
    const titleSize = Math.max(52, Math.min(150, Math.floor(((W - 150) / Math.max(4, t.length)) * 1.6)));
    ctx.font = `900 ${titleSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(t, W / 2 + 8, H * 0.41 + 8);
    ctx.fillStyle = accent;
    ctx.fillText(t, W / 2, H * 0.41);
    ctx.fillStyle = accent;
    ctx.fillRect(W / 2 - 70, H * 0.57, 140, 5);
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(titleSize * 0.3)}px "Segoe UI", sans-serif`;
    ctx.fillText(subtitle || '', W / 2, H * 0.67);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `500 ${Math.round(titleSize * 0.2)}px "Segoe UI", sans-serif`;
    ctx.fillText(footer || '', W / 2, H * 0.84);
  }, [title, subtitle, footer, bg1, bg2, accent]);

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) { downloadBlob('baner-lobby.png', blob); toast.push('Pobrano baner-lobby.png.', 'success'); }
    }, 'image/png');
  };

  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Tytuł</span><input className="input" type="text" maxLength={18} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span className="label">Podtytuł</span><input className="input" type="text" maxLength={40} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></label>
        <label className="field"><span className="label">Stopka (IP / Discord)</span><input className="input" type="text" maxLength={40} value={footer} onChange={(e) => setFooter(e.target.value)} /></label>
        <div className="tool-grid-3">
          <ColorField label="Tło 1" value={bg1} onChange={setBg1} />
          <ColorField label="Tło 2" value={bg2} onChange={setBg2} />
          <ColorField label="Akcent" value={accent} onChange={setAccent} />
        </div>
      </div>
      <canvas ref={canvasRef} width={1200} height={600} className="tool-canvas" style={{ width: '100%', marginTop: 8 }} />
      <div className="tool-row">
        <button type="button" className="btn btn-primary" onClick={exportPng}><Download size={16} /> Pobierz baner PNG (1200×600)</button>
      </div>
    </div>
  );
}

function drawServerIcon(canvas, { text, bg1, bg2, accent, rounded }) {
  const ctx = canvas.getContext('2d');
  const S = canvas.width;
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, bg1);
  g.addColorStop(1, bg2);
  ctx.fillStyle = g;
  const r = rounded ? S * 0.16 : 0;
  if (rounded && ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, r);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, S, S);
  }
  ctx.save();
  if (rounded && ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, r);
    ctx.clip();
  }
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = accent;
  const step = S / 8;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * step, y * step, step, step);
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, S * 0.06);
  if (rounded && ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9, r * 0.8);
    ctx.stroke();
  } else {
    ctx.strokeRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9);
  }
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${S * 0.44}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowOffsetY = S * 0.035;
  ctx.fillText((String(text || 'CC').toUpperCase()).slice(0, 3), S / 2, S * 0.53);
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetY = 0;
}

function ServerIconTool() {
  const toast = useToast();
  const canvasRef = useRef(null);
  const [text, setText] = useState('CC');
  const [bg1, setBg1] = useState('#7c3aed');
  const [bg2, setBg2] = useState('#ff7a1a');
  const [accent, setAccent] = useState('#FFE066');
  const [rounded, setRounded] = useState(false);

  useEffect(() => {
    if (canvasRef.current) drawServerIcon(canvasRef.current, { text, bg1, bg2, accent, rounded });
  }, [text, bg1, bg2, accent, rounded]);

  const exportPng = () => {
    const out = document.createElement('canvas');
    out.width = 64; out.height = 64;
    drawServerIcon(out, { text, bg1, bg2, accent, rounded });
    out.toBlob((blob) => {
      if (blob) { downloadBlob('server-icon.png', blob); toast.push('Pobrano server-icon.png (64×64).', 'success'); }
    }, 'image/png');
  };

  return (
    <div className="tool-grid-2">
      <div>
        <label className="field"><span className="label">Litery lub cyfry na ikonie (max 3)</span><input className="input" type="text" maxLength={3} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="tool-grid-3">
          <ColorField label="Tło 1" value={bg1} onChange={setBg1} />
          <ColorField label="Tło 2" value={bg2} onChange={setBg2} />
          <ColorField label="Akcent" value={accent} onChange={setAccent} />
        </div>
        <label className={`check-card ${rounded ? 'checked' : ''}`}>
          <input type="checkbox" checked={rounded} onChange={(e) => setRounded(e.target.checked)} />
          <span className="check-mark"><Check size={12} /></span>
          <span className="check-copy"><strong>Zaokrąglone rogi</strong><small>Wyłącz dla klasycznej kwadratowej ikony serwera.</small></span>
        </label>
        <div className="tool-row">
          <button type="button" className="btn btn-primary" onClick={exportPng}><Download size={16} /> Pobierz server-icon.png (64×64)</button>
        </div>
        <p className="tool-hint">Wrzuć plik <code>server-icon.png</code> do głównego folderu serwera i zrestartuj serwer. Ikona pojawi się na liście serwerów w Minecraft.</p>
      </div>
      <div>
        <canvas ref={canvasRef} width={320} height={320} className="tool-canvas" style={{ width: '100%', maxWidth: 320 }} />
      </div>
    </div>
  );
}

function ShrinkerTool() {
  const toast = useToast();
  const [src, setSrc] = useState('');
  const [size, setSize] = useState(16);
  const [pixelUrl, setPixelUrl] = useState('');

  useEffect(() => {
    if (!src) { setPixelUrl(''); return undefined; }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const off = document.createElement('canvas');
      off.width = size; off.height = size;
      const octx = off.getContext('2d');
      octx.imageSmoothingEnabled = false;
      const side = Math.min(img.width, img.height);
      octx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      setPixelUrl(off.toDataURL('image/png'));
    };
    img.src = src;
    return () => { cancelled = true; };
  }, [src, size]);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.push('Wybierz plik graficzny (PNG, JPG, WebP).', 'error'); return; }
    const reader = new FileReader();
    reader.onload = () => setSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  const exportPng = () => {
    if (!pixelUrl) return;
    const a = document.createElement('a');
    a.href = pixelUrl;
    a.download = `grafika-${size}x${size}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    toast.push(`Pobrano grafikę ${size}×${size}.`, 'success');
  };

  return (
    <div>
      <div className="tool-grid-2">
        <label className="field">
          <span className="label">Wybierz grafikę (PNG / JPG / WebP)</span>
          <input className="input" type="file" accept="image/*" onChange={onFile} />
        </label>
        <label className="field">
          <span className="label">Rozmiar docelowy (piksele)</span>
          <select className="select" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {[8, 16, 32, 64, 128].map((s) => <option key={s} value={s}>{s}×{s}</option>)}
          </select>
        </label>
      </div>
      {pixelUrl ? (
        <>
          <span className="hint">Podgląd (powiększony, bez rozmycia):</span>
          <div className="tool-row" style={{ alignItems: 'flex-start', gap: 18 }}>
            <img src={pixelUrl} alt="Podgląd pixel art" className="pixel-preview" />
            <div style={{ flex: 1, minWidth: 200 }}>
              <div className="timeline-list" style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: 'var(--muted)' }}>
                <span>Oryginał: <strong style={{ color: '#fff' }}>{size}×{size}</strong> px</span>
                <span>Eksport: PNG z ostrymi pikselami</span>
              </div>
              <div className="tool-row">
                <button type="button" className="btn btn-primary" onClick={exportPng}><Download size={16} /> Pobierz PNG {size}×{size}</button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <p className="tool-hint">Wybierz obrazek, aby zobaczyć podgląd pixel art i pobrać zmniejszoną wersję.</p>
      )}
    </div>
  );
}

function SoundTxtTool() {
  const toast = useToast();
  const [text, setText] = useState('cytrus.rank.up | player | custom/rank_up, custom/rank_up2\ncytrus.coin | master | custom/coin');
  const parsed = useMemo(() => {
    const obj = {};
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const [event, category, sounds] = line.split('|').map((s) => (s || '').trim());
      if (!event) continue;
      obj[event] = {
        category: category || 'master',
        sounds: (sounds || '').split(',').map((s) => s.trim()).filter(Boolean)
      };
    }
    return obj;
  }, [text]);
  const json = JSON.stringify(parsed, null, 2);
  return (
    <div>
      <label className="field">
        <span className="label">Dźwięki — każda linia: <code>event | kategoria | plik1, plik2</code></span>
        <textarea className="textarea textarea-lg" rows={5} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </label>
      <p className="tool-hint">Pliki dźwiękowe (np. <code>custom/rank_up.ogg</code>) umieść w resource packu w katalogu <code>assets/minecraft/sounds/custom/</code>. Kategorie: master, music, record, weather, block, hostile, neutral, player, ambient, voice.</p>
      <OutputBox label="sounds.json" value={json} onCopy={() => copyText(json, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('sounds.json', json, 'application/json')}><Download size={14} /> Pobierz sounds.json</button>
      </div>
    </div>
  );
}

function PermissionsTool() {
  const toast = useToast();
  const [group, setGroup] = useState('vip');
  const [world, setWorld] = useState('');
  const [perms, setPerms] = useState('essentials.fly\nessentials.tp\nessentials.heal\nessentials.feed\nessentials.gamemode');
  const [neg, setNeg] = useState('essentials.ban\nessentials.kick');
  const safeGroup = group.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'vip';
  const list = perms.split('\n').map((s) => s.trim()).filter(Boolean);
  const negList = neg.split('\n').map((s) => s.trim()).filter(Boolean);
  const w = world.trim() ? ` world=${world.trim()}` : '';
  const lines = [];
  lines.push(`# LuckPerms — uprawnienia dla grupy ${safeGroup}`);
  for (const p of list) lines.push(`/lp group ${safeGroup} permission set ${p} true${w}`);
  for (const p of negList) lines.push(`/lp group ${safeGroup} permission set ${p} false${w}`);
  const out = lines.join('\n');
  const yaml = `group: ${safeGroup}\npermissions:\n${list.map((p) => `  - ${p}`).join('\n')}${negList.length ? `\nnegate:\n${negList.map((p) => `  - ${p}`).join('\n')}` : ''}\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa grupy (rangi)</span><input className="input" type="text" maxLength={20} value={group} onChange={(e) => setGroup(e.target.value)} placeholder="vip" /></label>
        <label className="field"><span className="label">Świat (opcjonalnie, np. world)</span><input className="input" type="text" maxLength={20} value={world} onChange={(e) => setWorld(e.target.value)} placeholder="(wszystkie światy)" /></label>
      </div>
      <label className="field"><span className="label">Uprawnienia (jedno na linijkę)</span><textarea className="textarea textarea-lg" rows={6} value={perms} onChange={(e) => setPerms(e.target.value)} spellCheck={false} /></label>
      <label className="field"><span className="label">Uprawnienia zabronione (negate, jedno na linijkę)</span><textarea className="textarea" rows={3} value={neg} onChange={(e) => setNeg(e.target.value)} spellCheck={false} /></label>
      <OutputBox label="Komendy LuckPerms (wklej na konsolę serwera)" value={out} onCopy={() => copyText(out, toast)} />
      <OutputBox label="YAML grupy (do pliku grupy)" value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeGroup}-permissions.txt`, out)}><Download size={14} /> Pobierz komendy</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeGroup}.yml`, yaml)}><Download size={14} /> Pobierz YAML</button>
      </div>
    </div>
  );
}

function ScoreboardTool() {
  const toast = useToast();
  const [title, setTitle] = useState('CytrusCode');
  const [objective, setObjective] = useState('cytrus');
  const [lines, setLines] = useState('Gracze: %server_online%\nPing: %player_ping%\nRanka: %vault_rank%\nSklep: sklep.twojserwer.pl');
  const safeObj = objective.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'cytrus';
  const list = lines.split('\n').map((s) => s.trim()).filter(Boolean);
  const cmds = [];
  cmds.push(`/scoreboard objectives remove ${safeObj}`);
  cmds.push(`/scoreboard objectives add ${safeObj} dummy "${title.replace(/"/g, '\\"')}"`);
  cmds.push(`/scoreboard objectives setdisplay sidebar ${safeObj}`);
  list.forEach((l, i) => {
    const fake = `line${i + 1}`;
    cmds.push(`/scoreboard players set "${l.replace(/"/g, '\\"')}" ${safeObj} ${list.length - i}`);
  });
  const out = cmds.join('\n');
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa objective</span><input className="input" type="text" maxLength={16} value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="cytrus" /></label>
        <label className="field"><span className="label">Tytuł scoreboarda</span><input className="input" type="text" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="CytrusCode" /></label>
      </div>
      <label className="field"><span className="label">Linie (jedna na linijkę, od góry)</span><textarea className="textarea textarea-lg" rows={6} value={lines} onChange={(e) => setLines(e.target.value)} spellCheck={false} /></label>
      <p className="tool-hint">Użyj placeholderów pluginu PlaceholderAPI (np. <code>%server_online%</code>, <code>%player_ping%</code>). Wymaga pluginu PlaceholderAPI na serwerze.</p>
      <OutputBox label="Komendy (wklej na konsolę serwera)" value={out} onCopy={() => copyText(out, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('scoreboard.mcfunction', out.replace(/^\//gm, '') + '\n')}><Download size={14} /> Pobierz scoreboard.mcfunction</button>
      </div>
    </div>
  );
}

function HologramTool() {
  const toast = useToast();
  const [name, setName] = useState('info');
  const [lines, setLines] = useState('&6&lCytrusCode\n&7Zapraszamy na serwer!\n&fmc.twojserwer.pl');
  const [x, setX] = useState('0');
  const [y, setY] = useState('64');
  const [z, setZ] = useState('0');
  const [world, setWorld] = useState('world');
  const safeName = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'info';
  const list = lines.split('\n').map((s) => s.trim()).filter(Boolean);
  const cmds = [];
  cmds.push(`/hd create ${safeName}`);
  list.forEach((l) => cmds.push(`/hd addline ${safeName} ${l}`));
  cmds.push(`/hd movehere ${safeName}`);
  const out = cmds.join('\n');
  const cfg = `holograms:\n  ${safeName}:\n    location:\n      world: ${world.trim() || 'world'}\n      x: ${Number(x) || 0}\n      y: ${Number(y) || 64}\n      z: ${Number(z) || 0}\n    lines:\n${list.map((l) => `      - "${l.replace(/"/g, '\\"')}"`).join('\n')}\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa hologramu</span><input className="input" type="text" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="info" /></label>
        <label className="field"><span className="label">Świat</span><input className="input" type="text" maxLength={20} value={world} onChange={(e) => setWorld(e.target.value)} placeholder="world" /></label>
        <label className="field"><span className="label">X</span><input className="input" type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="number" value={z} onChange={(e) => setZ(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Linie hologramu (jedna na linijkę, z kodami kolorów)</span><textarea className="textarea textarea-lg" rows={5} value={lines} onChange={(e) => setLines(e.target.value)} spellCheck={false} /></label>
      <p className="tool-hint">Wymaga pluginu HolographicDisplays (lub DecentHolograms). Komendy wklej na konsolę serwera.</p>
      <OutputBox label="Komendy HolographicDisplays" value={out} onCopy={() => copyText(out, toast)} />
      <OutputBox label="YAML konfiguracji (do pliku pluginu)" value={cfg} onCopy={() => copyText(cfg, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeName}-hologram.txt`, out)}><Download size={14} /> Pobierz komendy</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeName}.yml`, cfg)}><Download size={14} /> Pobierz YAML</button>
      </div>
    </div>
  );
}

function TPSTool() {
  const mspt = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 50; };
  const [input, setInput] = useState('50');
  const m = mspt(input);
  const tps = Math.min(20, 1000 / m);
  const status = tps >= 19.5 ? 'Doskonały' : tps >= 18 ? 'Dobry' : tps >= 15 ? 'Średni' : 'Słaby (lagi)';
  const color = tps >= 19.5 ? '#6ee7b7' : tps >= 18 ? '#fde68a' : tps >= 15 ? '#fdba74' : '#fda4af';
  const pct = (tps / 20) * 100;
  return (
    <div>
      <label className="field"><span className="label">MSPT (millisekundy na tick) — z /spark mspt lub /timings</span><input className="input" type="number" min={1} max={1000} step={1} value={input} onChange={(e) => setInput(e.target.value)} /></label>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>TPS</span><strong style={{ color }}>{tps.toFixed(2)}</strong></div>
        <div className="tool-stat"><span>Status</span><strong style={{ color }}>{status}</strong></div>
        <div className="tool-stat"><span>MSPT</span><strong>{m.toFixed(1)} ms</strong></div>
      </div>
      <div className="bar-track" style={{ marginTop: 14, height: 14 }}>
        <span className="bar-seg success" style={{ width: `${Math.max(2, pct)}%`, background: color }} />
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>TPS = 1000 / MSPT, maksymalnie 20. MSPT powyżej 50 ms oznacza lag. Użyj pluginu Spark (<code>/spark profiler</code>) lub timings, aby zmierzyć MSPT.</p>
    </div>
  );
}

function TablistTool() {
  const toast = useToast();
  const [header, setHeader] = useState('&6&lCytrusCode\n&7Zapraszamy!');
  const [footer, setFooter] = useState('&fOnline: %server_online%/%server_max_players%\n&7mc.twojserwer.pl');
  const [interval, setIntervalMs] = useState(1000);
  const hLines = header.split('\n');
  const fLines = footer.split('\n');
  const yaml = `tablist:\n  header:\n${hLines.map((l) => `    - "${l.replace(/"/g, '\\"')}"`).join('\n')}\n  footer:\n${fLines.map((l) => `    - "${l.replace(/"/g, '\\"')}"`).join('\n')}\n  update-interval: ${Math.max(200, Number(interval) || 1000)}\n`;
  const mini = `header:\n${hLines.map((l) => `  - "${l.replace(/"/g, '\\"')}"`).join('\n')}\nfooter:\n${fLines.map((l) => `  - "${l.replace(/"/g, '\\"')}"`).join('\n')}\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nagłówek (header) — każda linia to osobna linijka</span><textarea className="textarea textarea-lg" rows={4} value={header} onChange={(e) => setHeader(e.target.value)} spellCheck={false} /></label>
        <label className="field"><span className="label">Stopka (footer) — każda linia to osobna linijka</span><textarea className="textarea textarea-lg" rows={4} value={footer} onChange={(e) => setFooter(e.target.value)} spellCheck={false} /></label>
      </div>
      <label className="field"><span className="label">Częstotliwość aktualizacji (ms)</span><input className="input" type="number" min={200} max={10000} step={100} value={interval} onChange={(e) => setIntervalMs(Number(e.target.value) || 1000)} /></label>
      <p className="tool-hint">Użyj placeholderów PlaceholderAPI (np. <code>%server_online%</code>, <code>%player_ping%</code>). Wklej do konfiguracji pluginu TAB lub EssentialsX.</p>
      <OutputBox label="TAB — config.yml (header/footer)" value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('tablist.yml', yaml)}><Download size={14} /> Pobierz tablist.yml</button>
      </div>
    </div>
  );
}

function WorldGuardTool() {
  const toast = useToast();
  const [region, setRegion] = useState('spawn');
  const [world, setWorld] = useState('world');
  const [x1, setX1] = useState('-50');
  const [y1, setY1] = useState('0');
  const [z1, setZ1] = useState('-50');
  const [x2, setX2] = useState('50');
  const [y2, setY2] = useState('100');
  const [z2, setZ2] = useState('50');
  const [pvp, setPvp] = useState('deny');
  const [build, setBuild] = useState('deny');
  const [entry, setEntry] = useState('allow');
  const safeRegion = region.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'spawn';
  const safeWorld = world.trim() || 'world';
  const cmds = [
    `/rg define ${safeRegion}`,
    `/rg flag ${safeRegion} pvp ${pvp}`,
    `/rg flag ${safeRegion} build ${build}`,
    `/rg flag ${safeRegion} entry ${entry}`,
    `# Zaznacz region: stań w rogu 1 i wpisz //pos1, potem w rogu 2 //pos2, następnie:`,
    `# //region define ${safeRegion}`
  ];
  const out = cmds.join('\n');
  const yaml = `regions:\n  ${safeRegion}:\n    type: cuboid\n    world: ${safeWorld}\n    min: {x: ${Number(x1) || 0}, y: ${Number(y1) || 0}, z: ${Number(z1) || 0}}\n    max: {x: ${Number(x2) || 0}, y: ${Number(y2) || 0}, z: ${Number(z2) || 0}}\n    flags:\n      pvp: ${pvp}\n      build: ${build}\n      entry: ${entry}\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa regionu</span><input className="input" type="text" maxLength={20} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="spawn" /></label>
        <label className="field"><span className="label">Świat</span><input className="input" type="text" maxLength={20} value={world} onChange={(e) => setWorld(e.target.value)} placeholder="world" /></label>
      </div>
      <div className="tool-grid-3">
        <label className="field"><span className="label">X1</span><input className="input" type="number" value={x1} onChange={(e) => setX1(e.target.value)} /></label>
        <label className="field"><span className="label">Y1</span><input className="input" type="number" value={y1} onChange={(e) => setY1(e.target.value)} /></label>
        <label className="field"><span className="label">Z1</span><input className="input" type="number" value={z1} onChange={(e) => setZ1(e.target.value)} /></label>
        <label className="field"><span className="label">X2</span><input className="input" type="number" value={x2} onChange={(e) => setX2(e.target.value)} /></label>
        <label className="field"><span className="label">Y2</span><input className="input" type="number" value={y2} onChange={(e) => setY2(e.target.value)} /></label>
        <label className="field"><span className="label">Z2</span><input className="input" type="number" value={z2} onChange={(e) => setZ2(e.target.value)} /></label>
      </div>
      <div className="tool-grid-3">
        <label className="field">
          <span className="label">PVP</span>
          <select className="select" value={pvp} onChange={(e) => setPvp(e.target.value)}><option value="allow">allow</option><option value="deny">deny</option></select>
        </label>
        <label className="field">
          <span className="label">Budowanie</span>
          <select className="select" value={build} onChange={(e) => setBuild(e.target.value)}><option value="allow">allow</option><option value="deny">deny</option></select>
        </label>
        <label className="field">
          <span className="label">Wejście</span>
          <select className="select" value={entry} onChange={(e) => setEntry(e.target.value)}><option value="allow">allow</option><option value="deny">deny</option></select>
        </label>
      </div>
      <p className="tool-hint">Wymaga pluginu WorldGuard i WorldEdit. Najpierw zaznacz region komendami WorldEdit (//pos1, //pos2), potem //region define.</p>
      <OutputBox label="Komendy WorldGuard" value={out} onCopy={() => copyText(out, toast)} />
      <OutputBox label="YAML regionu (do konfiguracji)" value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeRegion}-region.txt`, out)}><Download size={14} /> Pobierz komendy</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safeRegion}.yml`, yaml)}><Download size={14} /> Pobierz YAML</button>
      </div>
    </div>
  );
}

function XpTool() {
  const [level, setLevel] = useState('30');
  const L = Math.max(0, Math.min(1000, Number(level) || 0));
  const totalXp = (lvl) => {
    if (lvl <= 16) return lvl * lvl + 6 * lvl;
    if (lvl <= 31) return 2.5 * lvl * lvl - 40.5 * lvl + 360;
    return 4.5 * lvl * lvl - 162.5 * lvl + 2220;
  };
  const toNext = (lvl) => (lvl <= 15 ? 2 * lvl + 7 : lvl <= 30 ? 5 * lvl - 38 : 9 * lvl - 158);
  const cur = Math.floor(totalXp(L));
  const nxt = Math.floor(toNext(L));
  return (
    <div>
      <label className="field"><span className="label">Poziom docelowy (0–1000)</span><input className="input" type="number" min={0} max={1000} value={level} onChange={(e) => setLevel(e.target.value)} /></label>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>XP do osiągnięcia poziomu</span><strong>{cur.toLocaleString('pl-PL')}</strong></div>
        <div className="tool-stat"><span>XP do następnego poziomu</span><strong>{nxt.toLocaleString('pl-PL')}</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Wzory zgodne z Minecraft (Java Edition). Użyj /xp add &lt;gracz&gt; &lt;ilość&gt; xp, aby dodać doświadczenie.</p>
    </div>
  );
}

function WhitelistTool() {
  const toast = useToast();
  const [names, setNames] = useState('Notch\nSteve\nAlex');
  const list = names.split('\n').map((s) => s.trim()).filter(Boolean);
  const cmds = list.map((n) => `/whitelist add ${n}`).join('\n');
  const json = JSON.stringify(list.map((n) => ({ uuid: '00000000-0000-0000-0000-000000000000', name: n })), null, 2);
  return (
    <div>
      <label className="field"><span className="label">Nicki graczy (jeden na linijkę)</span><textarea className="textarea textarea-lg" rows={6} value={names} onChange={(e) => setNames(e.target.value)} spellCheck={false} /></label>
      <OutputBox label="Komendy (wklej na konsolę serwera)" value={cmds || '(brak)'} onCopy={() => copyText(cmds, toast)} />
      <OutputBox label="whitelist.json (szablon, uzupełnij UUID)" value={json} onCopy={() => copyText(json, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('whitelist-commands.txt', cmds)}><Download size={14} /> Pobierz komendy</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('whitelist.json', json, 'application/json')}><Download size={14} /> Pobierz JSON</button>
      </div>
    </div>
  );
}

function RulesTool() {
  const toast = useToast();
  const [title, setTitle] = useState('Regulamin serwera CytrusCode');
  const [rules, setRules] = useState('1. Szanuj innych graczy.\n2. Zakaz cheaterów i hacków.\n3. Nie spamuj na czacie.\n4. Buduj z poszanowaniem cudzych budowli.\n5. Zgłoszenia błędów na Discord.');
  const list = rules.split('\n').map((s) => s.trim()).filter(Boolean);
  const txt = `=== ${title} ===\n\n${list.map((r, i) => `${i + 1}. ${r.replace(/^\d+\.\s*/, '')}`).join('\n')}\n\nOstatnia aktualizacja: ${new Date().toLocaleDateString('pl-PL')}\n`;
  return (
    <div>
      <label className="field"><span className="label">Tytuł regulaminu</span><input className="input" type="text" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="field"><span className="label">Zasady (jedna na linijkę)</span><textarea className="textarea textarea-lg" rows={6} value={rules} onChange={(e) => setRules(e.target.value)} spellCheck={false} /></label>
      <OutputBox label="rules.txt" value={txt} onCopy={() => copyText(txt, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('rules.txt', txt)}><Download size={14} /> Pobierz rules.txt</button>
      </div>
    </div>
  );
}

function TimeTool() {
  const [days, setDays] = useState('7');
  const [hours, setHours] = useState('0');
  const d = Math.max(0, Number(days) || 0);
  const h = Math.max(0, Number(hours) || 0);
  const totalSec = d * 86400 + h * 3600;
  const ticks = totalSec * 20;
  const fmt = (s) => { const dd = Math.floor(s / 86400); const hh = Math.floor((s % 86400) / 3600); const mm = Math.floor((s % 3600) / 60); return `${dd}d ${hh}h ${mm}m`; };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Dni</span><input className="input" type="number" min={0} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <label className="field"><span className="label">Godziny</span><input className="input" type="number" min={0} value={hours} onChange={(e) => setHours(e.target.value)} /></label>
      </div>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>Czas łącznie</span><strong>{fmt(totalSec)}</strong></div>
        <div className="tool-stat"><span>Tiki (20/s)</span><strong>{ticks.toLocaleString('pl-PL')}</strong></div>
        <div className="tool-stat"><span>Komenda /time</span><strong>/time add {ticks}</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Użyj <code>/time add &lt;tiki&gt;</code> albo pluginów planowania zadań (EssentialsX, Skript).</p>
    </div>
  );
}

function DropChanceTool() {
  const [chance, setChance] = useState('5');
  const [rolls, setRolls] = useState('100');
  const c = Math.max(0, Math.min(100, Number(chance) || 0)) / 100;
  const r = Math.max(1, Number(rolls) || 1);
  const expected = r * c;
  const atLeastOne = 1 - Math.pow(1 - c, r);
  const none = Math.pow(1 - c, r);
  const pct = (n) => (n * 100).toFixed(2) + '%';
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Szansa dropu (%)</span><input className="input" type="number" min={0} max={100} step={0.1} value={chance} onChange={(e) => setChance(e.target.value)} /></label>
        <label className="field"><span className="label">Liczba prób (mobów / skrzynek)</span><input className="input" type="number" min={1} value={rolls} onChange={(e) => setRolls(e.target.value)} /></label>
      </div>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>Oczekiwana liczba dropów</span><strong>{expected.toFixed(2)}</strong></div>
        <div className="tool-stat"><span>Szansa na co najmniej 1</span><strong>{pct(atLeastOne)}</strong></div>
        <div className="tool-stat"><span>Szansa na brak dropu</span><strong>{pct(none)}</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Model binomialny (niezależne próby). Użyj w konfiguracji pluginów loot (MythicMobs, EliteMobs) albo datapackach.</p>
    </div>
  );
}

function CommandBuilderTool() {
  const toast = useToast();
  const [type, setType] = useState('give');
  const [a1, setA1] = useState('Steve');
  const [a2, setA2] = useState('diamond');
  const [a3, setA3] = useState('64');
  const build = () => {
    switch (type) {
      case 'give': return `/give ${a1 || '@p'} ${a2 || 'diamond'} ${a3 || '1'}`;
      case 'tp': return `/tp ${a1 || '@p'} ${a2 || '~'} ${a3 || '~'} ${'~'}`;
      case 'gamemode': return `/gamemode ${a2 || 'survival'} ${a1 || '@p'}`;
      case 'kick': return `/kick ${a1 || 'Gracz'} ${a2 || 'Powód'}`;
      case 'ban': return `/ban ${a1 || 'Gracz'} ${a2 || 'Powód'}`;
      case 'time': return `/time set ${a2 || 'day'}`;
      case 'weather': return `/weather ${a2 || 'clear'}`;
      case 'summon': return `/summon ${a2 || 'minecraft:zombie'} ${a3 || '~ ~ ~'}`;
      default: return '';
    }
  };
  const out = build();
  const labels = { give: 'Daj przedmiot', tp: 'Teleportuj', gamemode: 'Zmień tryb gry', kick: 'Wyrzuć gracza', ban: 'Zbanuj gracza', time: 'Ustaw czas', weather: 'Ustaw pogodę', summon: 'Przyzwij byt' };
  return (
    <div>
      <label className="field">
        <span className="label">Typ komendy</span>
        <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.keys(labels).map((k) => <option key={k} value={k}>{labels[k]}</option>)}
        </select>
      </label>
      <div className="tool-grid-3">
        <label className="field"><span className="label">Argument 1</span><input className="input" type="text" value={a1} onChange={(e) => setA1(e.target.value)} /></label>
        <label className="field"><span className="label">Argument 2</span><input className="input" type="text" value={a2} onChange={(e) => setA2(e.target.value)} /></label>
        <label className="field"><span className="label">Argument 3</span><input className="input" type="text" value={a3} onChange={(e) => setA3(e.target.value)} /></label>
      </div>
      <OutputBox label="Komenda" value={out} onCopy={() => copyText(out, toast)} />
    </div>
  );
}

function NpcTool() {
  const toast = useToast();
  const [name, setName] = useState('Sprzedawca');
  const [skin, setSkin] = useState('Steve');
  const [x, setX] = useState('~');
  const [y, setY] = useState('~');
  const [z, setZ] = useState('~');
  const safe = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'NPC';
  const cmds = [
    `/npc create ${safe}`,
    `/npc skin ${skin.trim() || 'Steve'}`,
    `/npc movehere`,
    `/npc command add "say Witaj!"`,
    `# lub ustaw lokację ręcznie:`,
    `/npc tp ${safe} ${x} ${y} ${z}`
  ].join('\n');
  const yaml = `npcs:\n  ${safe}:\n    name: "${name}"\n    skin: "${skin}"\n    location: {x: ${x}, y: ${y}, z: ${z}}\n`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa NPC</span><input className="input" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Skin (nick)</span><input className="input" type="text" maxLength={30} value={skin} onChange={(e) => setSkin(e.target.value)} /></label>
        <label className="field"><span className="label">X</span><input className="input" type="text" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="text" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="text" value={z} onChange={(e) => setZ(e.target.value)} /></label>
      </div>
      <p className="tool-hint">Wymaga pluginu Citizens (lub FancyNpcs). Komendy wklej na konsolę serwera.</p>
      <OutputBox label="Komendy Citizens" value={cmds} onCopy={() => copyText(cmds, toast)} />
      <OutputBox label="YAML NPC" value={yaml} onCopy={() => copyText(yaml, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`${safe}-npc.txt`, cmds)}><Download size={14} /> Pobierz komendy</button>
      </div>
    </div>
  );
}

function SignTool() {
  const toast = useToast();
  const [l1, setL1] = useState('&6&lSklep');
  const [l2, setL2] = useState('Kliknij');
  const [l3, setL3] = useState('PPM');
  const [l4, setL4] = useState('');
  const lines = [l1, l2, l3, l4];
  const cmd = `/setblock ~ ~ ~ minecraft:oak_sign[rotation=0]{Text1:'{"text":"${l1}"}',Text2:'{"text":"${l2}"}',Text3:'{"text":"${l3}"}',Text4:'{"text":"${l4}"}'}`;
  const json = JSON.stringify({ Text1: l1, Text2: l2, Text3: l3, Text4: l4 }, null, 2);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Linia 1</span><input className="input" type="text" maxLength={15} value={l1} onChange={(e) => setL1(e.target.value)} /></label>
        <label className="field"><span className="label">Linia 2</span><input className="input" type="text" maxLength={15} value={l2} onChange={(e) => setL2(e.target.value)} /></label>
        <label className="field"><span className="label">Linia 3</span><input className="input" type="text" maxLength={15} value={l3} onChange={(e) => setL3(e.target.value)} /></label>
        <label className="field"><span className="label">Linia 4</span><input className="input" type="text" maxLength={15} value={l4} onChange={(e) => setL4(e.target.value)} /></label>
      </div>
      <div className="tool-preview-box" style={{ fontFamily: 'monospace', textAlign: 'center', padding: 12 }}>
        {lines.map((l, i) => <div key={i} style={{ lineHeight: 1.4 }}>{l || '\u00A0'}</div>)}
      </div>
      <OutputBox label="Komenda /setblock (tabliczka)" value={cmd} onCopy={() => copyText(cmd, toast)} />
      <OutputBox label="JSON linii tabliczki" value={json} onCopy={() => copyText(json, toast)} />
    </div>
  );
}

function ParticleTool() {
  const toast = useToast();
  const [particle, setParticle] = useState('minecraft:heart');
  const [x, setX] = useState('~');
  const [y, setY] = useState('~1');
  const [z, setZ] = useState('~');
  const [count, setCount] = useState('20');
  const [speed, setSpeed] = useState('0.1');
  const cmd = `/particle ${particle.trim() || 'minecraft:heart'} ${x} ${y} ${z} 0.5 0.5 0.5 ${speed} ${count}`;
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Typ cząsteczki</span><input className="input" type="text" value={particle} onChange={(e) => setParticle(e.target.value)} placeholder="minecraft:heart" /></label>
        <label className="field"><span className="label">Ilość</span><input className="input" type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} /></label>
        <label className="field"><span className="label">X</span><input className="input" type="text" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="text" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="text" value={z} onChange={(e) => setZ(e.target.value)} /></label>
        <label className="field"><span className="label">Prędkość</span><input className="input" type="number" step={0.1} value={speed} onChange={(e) => setSpeed(e.target.value)} /></label>
      </div>
      <OutputBox label="Komenda /particle" value={cmd} onCopy={() => copyText(cmd, toast)} />
      <p className="tool-hint">Przykłady: <code>minecraft:heart</code>, <code>minecraft:flame</code>, <code>minecraft:villager_happy</code>, <code>minecraft:explosion</code>.</p>
    </div>
  );
}

function LootTableTool() {
  const toast = useToast();
  const [item, setItem] = useState('minecraft:diamond');
  const [min, setMin] = useState('1');
  const [max, setMax] = useState('3');
  const [weight, setWeight] = useState('10');
  const [rolls, setRolls] = useState('1');
  const loot = {
    type: 'minecraft:chest',
    pools: [{
      rolls: Number(rolls) || 1,
      entries: [{ type: 'minecraft:item', name: item.trim() || 'minecraft:diamond', weight: Number(weight) || 1, functions: [{ function: 'minecraft:set_count', count: { min: Number(min) || 1, max: Number(max) || 1 } }] }]
    }]
  };
  const json = JSON.stringify(loot, null, 2);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Przedmiot (minecraft:id)</span><input className="input" type="text" value={item} onChange={(e) => setItem(e.target.value)} /></label>
        <label className="field"><span className="label">Ilość min</span><input className="input" type="number" min={1} value={min} onChange={(e) => setMin(e.target.value)} /></label>
        <label className="field"><span className="label">Ilość max</span><input className="input" type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} /></label>
        <label className="field"><span className="label">Waga (weight)</span><input className="input" type="number" min={1} value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
        <label className="field"><span className="label">Rolls (losowania)</span><input className="input" type="number" min={1} value={rolls} onChange={(e) => setRolls(e.target.value)} /></label>
      </div>
      <OutputBox label="Loot table JSON" value={json} onCopy={() => copyText(json, toast)} />
      <div className="tool-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('loot_table.json', json, 'application/json')}><Download size={14} /> Pobierz loot_table.json</button>
      </div>
      <p className="tool-hint">Umieść plik w datapacku: <code>data/&lt;namespace&gt;/loot_tables/&lt;nazwa&gt;.json</code>.</p>
    </div>
  );
}

function MapMarkerTool() {
  const toast = useToast();
  const [name, setName] = useState('Spawn');
  const [icon, setIcon] = useState('house');
  const [x, setX] = useState('0');
  const [y, setY] = useState('64');
  const [z, setZ] = useState('0');
  const [world, setWorld] = useState('world');
  const safe = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'marker';
  const cmd = `/dmarker add ${safe} icon:${icon.trim() || 'default'} ${x} ${y} ${z} ${world.trim() || 'world'}`;
  const json = JSON.stringify({ id: safe, label: name, icon: icon.trim() || 'default', x: Number(x) || 0, y: Number(y) || 64, z: Number(z) || 0, world: world.trim() || 'world' }, null, 2);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa markera</span><input className="input" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Ikona (Dynmap)</span><input className="input" type="text" value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="house" /></label>
        <label className="field"><span className="label">Świat</span><input className="input" type="text" value={world} onChange={(e) => setWorld(e.target.value)} /></label>
        <label className="field"><span className="label">X</span><input className="input" type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="number" value={z} onChange={(e) => setZ(e.target.value)} /></label>
      </div>
      <p className="tool-hint">Wymaga pluginu Dynmap. Komenda wklej na konsolę serwera (jako op).</p>
      <OutputBox label="Komenda Dynmap" value={cmd} onCopy={() => copyText(cmd, toast)} />
      <OutputBox label="JSON markera" value={json} onCopy={() => copyText(json, toast)} />
    </div>
  );
}

function BookTool() {
  const toast = useToast();
  const [title, setTitle] = useState('Regulamin');
  const [author, setAuthor] = useState('CytrusCode');
  const [pages, setPages] = useState('Witaj na serwerze!\n---\nZapraszamy na Discord.');
  const list = pages.split('---').map((p) => p.trim()).filter(Boolean);
  const cmd = `/give @p minecraft:written_book{title:"${title}",author:"${author}",pages:['${list.map((p) => p.replace(/'/g, "\\'")).join("','")}']}`;
  const json = JSON.stringify({ title, author, pages: list }, null, 2);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Tytuł</span><input className="input" type="text" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span className="label">Autor</span><input className="input" type="text" maxLength={40} value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Strony (oddziel znakiem ---)</span><textarea className="textarea textarea-lg" rows={6} value={pages} onChange={(e) => setPages(e.target.value)} spellCheck={false} /></label>
      <OutputBox label="Komenda /give (książka)" value={cmd} onCopy={() => copyText(cmd, toast)} />
      <OutputBox label="JSON książki" value={json} onCopy={() => copyText(json, toast)} />
    </div>
  );
}

function SlotsTool() {
  const [ram, setRam] = useState('4096');
  const [perPlayer, setPerPlayer] = useState('100');
  const r = Math.max(512, Number(ram) || 512);
  const p = Math.max(10, Number(perPlayer) || 100);
  const os = 1024;
  const max = Math.max(1, Math.floor((r - os) / p));
  const rec = Math.floor(max * 0.8);
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">RAM serwera (MB)</span><input className="input" type="number" min={512} value={ram} onChange={(e) => setRam(e.target.value)} /></label>
        <label className="field"><span className="label">RAM na gracza (MB)</span><input className="input" type="number" min={10} value={perPlayer} onChange={(e) => setPerPlayer(e.target.value)} /></label>
      </div>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>Maks. graczy (teoretyczny)</span><strong>{max}</strong></div>
        <div className="tool-stat"><span>Rekomendowany limit</span><strong>{rec}</strong></div>
        <div className="tool-stat"><span>RAM na OS/Javę</span><strong>1024 MB</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Uwzględnij pluginy i świat. Zmniejsz view-distance, jeśli serwer laguje przy mniejszej liczbie graczy.</p>
    </div>
  );
}

function SeedTool() {
  const toast = useToast();
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 9000000000000000)));
  const regen = () => setSeed(String(Math.floor(Math.random() * 9000000000000000)));
  const copy = () => { navigator.clipboard.writeText(seed).then(() => toast.push('Skopiowano seed.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <label className="field"><span className="label">Seed świata</span><input className="input" type="text" value={seed} onChange={(e) => setSeed(e.target.value)} /></label>
      <div className="tool-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={regen}>Wylosuj nowy</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj seed</button>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Wpisz seed w tworzeniu świata (server.properties: <code>level-seed=...</code>) dla powtarzalnego terenu.</p>
    </div>
  );
}

function ChunkTool() {
  const [vd, setVd] = useState('10');
  const v = Math.max(2, Math.min(32, Number(vd) || 10));
  const chunks = (2 * v + 1) ** 2;
  const players = 50;
  const total = chunks * players;
  return (
    <div>
      <label className="field"><span className="label">View distance (chunki)</span><input className="input" type="number" min={2} max={32} value={vd} onChange={(e) => setVd(e.target.value)} /></label>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>Chunki na gracza</span><strong>{chunks}</strong></div>
        <div className="tool-stat"><span>Chunki dla 50 graczy</span><strong>{total.toLocaleString('pl-PL')}</strong></div>
        <div className="tool-stat"><span>Rekomendacja</span><strong>{v > 8 ? 'Zmniejsz do 6-8' : 'OK'}</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Niższe view-distance = mniej chunków = mniej lagów. Optymalne: 6-8 dla dużych serwerów.</p>
    </div>
  );
}

function EnchantTool() {
  const toast = useToast();
  const [player, setPlayer] = useState('@p');
  const [enchant, setEnchant] = useState('minecraft:sharpness');
  const [level, setLevel] = useState('5');
  const cmd = `/enchant ${player || '@p'} ${enchant.trim() || 'minecraft:sharpness'} ${Math.max(1, Number(level) || 1)}`;
  const copy = () => { navigator.clipboard.writeText(cmd).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-3">
        <label className="field"><span className="label">Gracz / selektor</span><input className="input" value={player} onChange={(e) => setPlayer(e.target.value)} /></label>
        <label className="field"><span className="label">Enchant (id)</span><input className="input" value={enchant} onChange={(e) => setEnchant(e.target.value)} /></label>
        <label className="field"><span className="label">Poziom</span><input className="input" type="number" min={1} max={255} value={level} onChange={(e) => setLevel(e.target.value)} /></label>
      </div>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj komendę</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{cmd}</pre>
      <p className="tool-hint">Przykłady: minecraft:sharpness, minecraft:unbreaking, minecraft:mending, minecraft:fortune.</p>
    </div>
  );
}

function PotionTool() {
  const toast = useToast();
  const [player, setPlayer] = useState('@p');
  const [effect, setEffect] = useState('minecraft:speed');
  const [duration, setDuration] = useState('30');
  const [amp, setAmp] = useState('1');
  const cmd = `/effect give ${player || '@p'} ${effect.trim() || 'minecraft:speed'} ${Math.max(1, Number(duration) || 1)} ${Math.max(0, Number(amp) || 0)}`;
  const copy = () => { navigator.clipboard.writeText(cmd).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Gracz / selektor</span><input className="input" value={player} onChange={(e) => setPlayer(e.target.value)} /></label>
        <label className="field"><span className="label">Efekt (id)</span><input className="input" value={effect} onChange={(e) => setEffect(e.target.value)} /></label>
        <label className="field"><span className="label">Czas (s)</span><input className="input" type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
        <label className="field"><span className="label">Amplifier</span><input className="input" type="number" min={0} value={amp} onChange={(e) => setAmp(e.target.value)} /></label>
      </div>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj komendę</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{cmd}</pre>
    </div>
  );
}

function ColorRgbTool() {
  const toast = useToast();
  const [r, setR] = useState('255');
  const [g, setG] = useState('122');
  const [b, setB] = useState('26');
  const rr = Math.max(0, Math.min(255, Number(r) || 0));
  const gg = Math.max(0, Math.min(255, Number(g) || 0));
  const bb = Math.max(0, Math.min(255, Number(b) || 0));
  const hex = `#${rr.toString(16).padStart(2,'0')}${gg.toString(16).padStart(2,'0')}${bb.toString(16).padStart(2,'0')}`.toUpperCase();
  const mc = `&x${hex.replace('#','').split('').map((c) => `&${c}`).join('')}`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-3">
        <label className="field"><span className="label">R (0-255)</span><input className="input" type="number" min={0} max={255} value={r} onChange={(e) => setR(e.target.value)} /></label>
        <label className="field"><span className="label">G (0-255)</span><input className="input" type="number" min={0} max={255} value={g} onChange={(e) => setG(e.target.value)} /></label>
        <label className="field"><span className="label">B (0-255)</span><input className="input" type="number" min={0} max={255} value={b} onChange={(e) => setB(e.target.value)} /></label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        <span style={{ width: 40, height: 40, borderRadius: 8, background: hex, border: '1px solid rgba(255,255,255,.2)' }} />
        <code>{hex}</code>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(hex)}>Kopiuj HEX</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(mc)}>Kopiuj kod MC</button>
      </div>
    </div>
  );
}

function RespawnTool() {
  const toast = useToast();
  const [world, setWorld] = useState('world');
  const [x, setX] = useState('0');
  const [y, setY] = useState('64');
  const [z, setZ] = useState('0');
  const cmd = `/setworldspawn ${x} ${y} ${z}`;
  const spawnpoint = `/spawnpoint @a ${x} ${y} ${z}`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Świat</span><input className="input" value={world} onChange={(e) => setWorld(e.target.value)} /></label>
        <label className="field"><span className="label">X</span><input className="input" type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="number" value={z} onChange={(e) => setZ(e.target.value)} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(cmd)}><Copy size={14} /> Kopiuj setworldspawn</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(spawnpoint)}><Copy size={14} /> Kopiuj spawnpoint</button>
      </div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{cmd}\n{spawnpoint}</pre>
    </div>
  );
}

function PingTool() {
  const [ms, setMs] = useState('45');
  const n = Math.max(0, Number(ms) || 0);
  const status = n < 50 ? 'Doskonały' : n < 100 ? 'Dobry' : n < 200 ? 'Średni' : 'Słaby';
  const color = n < 50 ? '#6ee7b7' : n < 100 ? '#fde68a' : n < 200 ? '#fdba74' : '#fda4af';
  return (
    <div>
      <label className="field"><span className="label">Ping (ms)</span><input className="input" type="number" min={0} value={ms} onChange={(e) => setMs(e.target.value)} /></label>
      <div className="tools-stats" style={{ marginTop: 12 }}>
        <div className="tool-stat"><span>Status</span><strong style={{ color }}>{status}</strong></div>
        <div className="tool-stat"><span>Ping</span><strong>{n} ms</strong></div>
      </div>
      <p className="tool-hint" style={{ marginTop: 12 }}>Ping &lt; 50 ms = doskonały, 50–100 ms = dobry, 100–200 ms = średni, &gt; 200 ms = słaby (możliwe laggi).</p>
    </div>
  );
}

function CustomItemTool() {
  const toast = useToast();
  const [name, setName] = useState('SuperMiecz');
  const [material, setMaterial] = useState('DIAMOND_SWORD');
  const [display, setDisplay] = useState('&6&lSuper Miecz');
  const [lore, setLore] = useState('&7Niezniszczalny\n&8Legendarny');
  const [enchants, setEnchants] = useState('sharpness:5, unbreaking:3');
  const enc = enchants.split(',').map((s) => s.trim()).filter(Boolean).map((e) => { const [k, v] = e.split(':'); return `    ${k.trim()}: ${Number(v) || 1}`; }).join('\n');
  const yaml = `items:\n  ${name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'Item'}:\n    material: ${material.toUpperCase()}\n    displayname: "${display}"\n    lore:\n${lore.split('\n').map((l) => `      - "${l}"`).join('\n')}\n    enchants:\n${enc || '    # brak'}\n`;
  const copy = () => { navigator.clipboard.writeText(yaml).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa (id)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Materiał</span><input className="input" value={material} onChange={(e) => setMaterial(e.target.value)} /></label>
        <label className="field"><span className="label">Nazwa wyświetlana</span><input className="input" value={display} onChange={(e) => setDisplay(e.target.value)} /></label>
        <label className="field"><span className="label">Enchanty (nazwa:lvl, ...)</span><input className="input" value={enchants} onChange={(e) => setEnchants(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Lore (jedna linia)</span><textarea className="textarea" rows={3} value={lore} onChange={(e) => setLore(e.target.value)} spellCheck={false} /></label>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj YAML</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{yaml}</pre>
    </div>
  );
}

function MythicMobTool() {
  const toast = useToast();
  const [name, setName] = useState('CytrusZombie');
  const [type, setType] = useState('ZOMBIE');
  const [hp, setHp] = useState('50');
  const [damage, setDamage] = useState('5');
  const [display, setDisplay] = useState('&c&lCytrus Zombie');
  const safe = name.trim().replace(/[^A-Za-z0-9_]/g, '') || 'Mob';
  const yaml = `${safe}:\n  Type: ${type.toUpperCase()}\n  Display: '${display}'\n  Health: ${Number(hp) || 20}\n  Damage: ${Number(damage) || 1}\n  Options:\n    MovementSpeed: 0.25\n    FollowRange: 16\n    KnockbackResistance: 0.2\n  Skills:\n  - message{m="&cZombie atakuje!"} @target ~onAttack\n`;
  const copy = () => { navigator.clipboard.writeText(yaml).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa moba</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Typ bytu</span><input className="input" value={type} onChange={(e) => setType(e.target.value)} /></label>
        <label className="field"><span className="label">HP</span><input className="input" type="number" value={hp} onChange={(e) => setHp(e.target.value)} /></label>
        <label className="field"><span className="label">Obrażenia</span><input className="input" type="number" value={damage} onChange={(e) => setDamage(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Nazwa wyświetlana</span><input className="input" value={display} onChange={(e) => setDisplay(e.target.value)} /></label>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj YAML (MythicMobs)</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{yaml}</pre>
    </div>
  );
}

function WarpTool() {
  const toast = useToast();
  const [name, setName] = useState('spawn');
  const [world, setWorld] = useState('world');
  const [x, setX] = useState('0');
  const [y, setY] = useState('64');
  const [z, setZ] = useState('0');
  const [yaw, setYaw] = useState('0');
  const safe = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'spawn';
  const yaml = `warps:\n  ${safe}:\n    world: ${world}\n    x: ${Number(x) || 0}\n    y: ${Number(y) || 64}\n    z: ${Number(z) || 0}\n    yaw: ${Number(yaw) || 0}\n    pitch: 0\n`;
  const cmd = `/setwarp ${safe} ${x} ${y} ${z}`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa warpa</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Świat</span><input className="input" value={world} onChange={(e) => setWorld(e.target.value)} /></label>
        <label className="field"><span className="label">X</span><input className="input" type="number" value={x} onChange={(e) => setX(e.target.value)} /></label>
        <label className="field"><span className="label">Y</span><input className="input" type="number" value={y} onChange={(e) => setY(e.target.value)} /></label>
        <label className="field"><span className="label">Z</span><input className="input" type="number" value={z} onChange={(e) => setZ(e.target.value)} /></label>
        <label className="field"><span className="label">Yaw</span><input className="input" type="number" value={yaw} onChange={(e) => setYaw(e.target.value)} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML (Essentials)</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(cmd)}><Copy size={14} /> Kopiuj /setwarp</button>
      </div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{yaml}</pre>
    </div>
  );
}

function KitTool() {
  const toast = useToast();
  const [name, setName] = useState('start');
  const [items, setItems] = useState('stone, 64\nwooden_pickaxe, 1\nbread, 16');
  const [cooldown, setCooldown] = useState('86400');
  const safe = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'kit';
  const list = items.split('\n').map((s) => s.trim()).filter(Boolean);
  const yaml = `kits:\n  ${safe}:\n    delay: ${Number(cooldown) || 0}\n    items:\n${list.map((l) => { const [m, a] = l.split(',').map((s) => s.trim()); return `      - ${ (m || 'stone').toUpperCase() } ${Number(a) || 1}`; }).join('\n')}\n`;
  const cmd = `/kit create ${safe}`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Nazwa kita</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span className="label">Cooldown (s)</span><input className="input" type="number" value={cooldown} onChange={(e) => setCooldown(e.target.value)} /></label>
      </div>
      <label className="field"><span className="label">Przedmioty (materiał, ilość)</span><textarea className="textarea" rows={4} value={items} onChange={(e) => setItems(e.target.value)} spellCheck={false} /></label>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(yaml)}><Copy size={14} /> Kopiuj YAML (Essentials)</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(cmd)}><Copy size={14} /> Kopiuj /kit create</button>
      </div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{yaml}</pre>
    </div>
  );
}

function SpawnProtectTool() {
  const toast = useToast();
  const [radius, setRadius] = useState('16');
  const [world, setWorld] = useState('world');
  const r = Math.max(0, Number(radius) || 0);
  const props = `spawn-protection=${r}\n`;
  const cmd = `/gamerule spawnRadius ${r}`;
  const copy = (t) => { navigator.clipboard.writeText(t).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Świat</span><input className="input" value={world} onChange={(e) => setWorld(e.target.value)} /></label>
        <label className="field"><span className="label">Promień ochrony (bloki)</span><input className="input" type="number" min={0} value={radius} onChange={(e) => setRadius(e.target.value)} /></label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(props)}><Copy size={14} /> Kopiuj do server.properties</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(cmd)}><Copy size={14} /> Kopiuj komendę</button>
      </div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{props}{cmd}</pre>
    </div>
  );
}

function RecipeTool() {
  const toast = useToast();
  const [result, setResult] = useState('minecraft:diamond');
  const [pattern, setPattern] = useState('AAA,ABA,AAA');
  const [keyA, setKeyA] = useState('minecraft:iron_ingot');
  const [amount, setAmount] = useState('1');
  const rows = pattern.split(',').map((s) => s.trim()).filter(Boolean);
  const recipe = {
    type: 'minecraft:crafting_shaped',
    pattern: rows,
    key: { A: { item: keyA.trim() || 'minecraft:stone' } },
    result: { item: result.trim() || 'minecraft:diamond', count: Number(amount) || 1 }
  };
  const json = JSON.stringify(recipe, null, 2);
  const copy = () => { navigator.clipboard.writeText(json).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <div className="tool-grid-2">
        <label className="field"><span className="label">Wynik (item id)</span><input className="input" value={result} onChange={(e) => setResult(e.target.value)} /></label>
        <label className="field"><span className="label">Ilość</span><input className="input" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span className="label">Wzór (rzędy, np. AAA,ABA,AAA)</span><input className="input" value={pattern} onChange={(e) => setPattern(e.target.value)} /></label>
        <label className="field"><span className="label">Klucz A (item id)</span><input className="input" value={keyA} onChange={(e) => setKeyA(e.target.value)} /></label>
      </div>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj JSON</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{json}</pre>
      <p className="tool-hint">Umieść w datapacku: <code>data/&lt;namespace&gt;/recipes/&lt;nazwa&gt;.json</code>.</p>
    </div>
  );
}

function PermNodeTool() {
  const toast = useToast();
  const [plugin, setPlugin] = useState('EssentialsX');
  const [nodes, setNodes] = useState('essentials.fly\nessentials.tp\nessentials.heal');
  const list = nodes.split('\n').map((s) => s.trim()).filter(Boolean);
  const txt = `# Uprawnienia pluginu ${plugin}\n${list.map((n) => `${n}  # opis uprawnienia`).join('\n')}\n`;
  const copy = () => { navigator.clipboard.writeText(txt).then(() => toast.push('Skopiowano.', 'success')).catch(() => toast.push('Błąd kopiowania.', 'error')); };
  return (
    <div>
      <label className="field"><span className="label">Plugin</span><input className="input" value={plugin} onChange={(e) => setPlugin(e.target.value)} /></label>
      <label className="field"><span className="label">Uprawnienia (jedno na linijkę)</span><textarea className="textarea textarea-lg" rows={6} value={nodes} onChange={(e) => setNodes(e.target.value)} spellCheck={false} /></label>
      <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary btn-sm" onClick={copy}><Copy size={14} /> Kopiuj listę</button></div>
      <pre className="tool-pre" style={{ marginTop: 12 }}>{txt}</pre>
    </div>
  );
}

/* ================== LISTA NARZEDZI ================== */

const TOOLS = [
  { id: 'hex', name: 'HEX i gradienty', desc: 'Kolory HEX, gradienty i gotowe kody do Minecrafta: legacy, §, MiniMessage.', icon: Palette, premium: false, Component: HexTool },
  { id: 'kapitalik', name: 'Kapitalik i czcionki', desc: 'Zamienia tekst na małe kapitaliki, pogrubienie, pełną szerokość i kółka.', icon: Type, premium: false, Component: KapitalikTool },
  { id: 'motd', name: 'Generator MOTD', desc: 'MOTD z kolorami i HEX, podgląd na żywo i linia do server.properties.', icon: MessageSquareText, premium: false, Component: MotdTool },
  { id: 'prefixy', name: 'Prefixy rang', desc: 'Prefixy i suffixy z podglądem czatu, plik groups.yml dla TAB i komendy LuckPerms.', icon: Crown, premium: false, Component: PrefixyTool },
  { id: 'animator', name: 'Animator tekstu', desc: 'Animowane napisy: tęcza, gradient, błysk. Podgląd i animations.yml do TAB.', icon: Sparkles, premium: false, Component: AnimatorTool },
  { id: 'gui', name: 'Kreator GUI', desc: 'Menu skrzynki 1–6 rzędów z podglądem slotów i eksportem do DeluxeMenus.', icon: LayoutGrid, premium: false, Component: GuiTool },
  { id: 'startflag', name: 'StartFlag i optymalizacja', desc: 'Skrypty start.sh i start.bat z pamięcią RAM oraz flagami Aikar.', icon: TerminalSquare, premium: false, Component: StartFlagTool },
  { id: 'error', name: 'ErrorAnalyzer', desc: 'Wklej błąd z konsoli serwera i od razu zobacz przyczynę oraz poprawkę.', icon: AlertTriangle, premium: false, Component: ErrorAnalyzerTool },
  { id: 'bossbar', name: 'Kreator bossbara', desc: 'Pasek bossa z podglądem, kolorem, stylem i gotowymi komendami.', icon: Flag, premium: false, Component: BossbarTool },
  { id: 'shopcalc', name: 'Kalkulator zysków sklepu', desc: 'Policz przychód, prowizje, próg opłacalności i prognozę na 12 miesięcy.', icon: BarChart3, premium: false, Component: ShopCalcTool },
  { id: 'skin', name: 'Edytor skinów 64×64', desc: 'Rysuj skin piksel po pikselu, gumka, paleta kolorów i eksport skin.png.', icon: Brush, premium: true, Component: SkinEditorTool },
  { id: 'banner', name: 'Baner lobby', desc: 'Baner serwera z tytułem, podtytułem i kolorami. Podgląd i eksport PNG.', icon: ImageIcon, premium: true, Component: BannerTool },
  { id: 'icon', name: 'Ikona serwera', desc: 'Generator server-icon.png 64×64 z gradientem i literami. Gotowe do wgrania.', icon: ImageIcon, premium: true, Component: ServerIconTool },
  { id: 'shrinker', name: 'Zmniejszacz grafik', desc: 'Zmniejsz logo lub grafikę do 8, 16, 32, 64 lub 128 px bez rozmycia.', icon: Crop, premium: true, Component: ShrinkerTool },
  { id: 'soundtxt', name: 'SoundTXT', desc: 'Generator sounds.json do własnych dźwięków w texture packu.', icon: Volume2, premium: true, Component: SoundTxtTool },
  { id: 'perms', name: 'Generator uprawnień', desc: 'Lista uprawnień → komendy LuckPerms i YAML grupy, z negacjami i światem.', icon: Shield, premium: false, Component: PermissionsTool },
  { id: 'scoreboard', name: 'Kreator scoreboarda', desc: 'Sidebar scoreboard z tytułami, liniami i placeholderami PlaceholderAPI.', icon: ListChecks, premium: true, Component: ScoreboardTool },
  { id: 'hologram', name: 'Kreator hologramów', desc: 'Hologramy HolographicDisplays: linie, kolory i współrzędne, eksport YAML.', icon: Layers, premium: true, Component: HologramTool },
  { id: 'tps', name: 'Kalkulator TPS / MSPT', desc: 'Przelicz MSPT na TPS i oceń wydajność serwera.', icon: Activity, premium: false, Component: TPSTool },
  { id: 'tablist', name: 'Kreator tablisty (TAB)', desc: 'Nagłówek i stopka tablisty z placeholderami, eksport YAML.', icon: ListChecks, premium: true, Component: TablistTool },
  { id: 'worldguard', name: 'Generator regionów', desc: 'Regiony WorldGuard z flagami i współrzędnymi, eksport komend i YAML.', icon: MapPin, premium: true, Component: WorldGuardTool },
  { id: 'xp', name: 'Kalkulator XP / poziomów', desc: 'Ile XP potrzeba, aby osiągnąć wybrany poziom w Minecraft.', icon: Trophy, premium: false, Component: XpTool },
  { id: 'whitelist', name: 'Generator whitelisty', desc: 'Lista nicków → komendy /whitelist add i szablon whitelist.json.', icon: Check, premium: false, Component: WhitelistTool },
  { id: 'rules', name: 'Generator regulaminu', desc: 'Zasady serwera sformatowane do rules.txt.', icon: MessageSquareText, premium: false, Component: RulesTool },
  { id: 'time', name: 'Kalkulator czasu / tiki', desc: 'Przelicz dni i godziny na tiki Minecrafta.', icon: TerminalSquare, premium: false, Component: TimeTool },
  { id: 'dropchance', name: 'Kalkulator szans dropu', desc: 'Szansa na drop, liczba prób → oczekiwana liczba i prawdopodobieństwo.', icon: BarChart3, premium: false, Component: DropChanceTool },
  { id: 'cmdbuilder', name: 'Kreator komend', desc: 'Zbuduj typowe komendy serwera (give, tp, gamemode, kick, ban, time, weather, summon).', icon: Wand2, premium: false, Component: CommandBuilderTool },
  { id: 'npc', name: 'Kreator NPC', desc: 'NPC Citizens: nazwa, skin, lokacja i komendy.', icon: Crown, premium: true, Component: NpcTool },
  { id: 'sign', name: 'Kreator tabliczek', desc: '4 linie tekstu na tabliczce, podgląd i komenda /setblock.', icon: LayoutGrid, premium: true, Component: SignTool },
  { id: 'particle', name: 'Kreator cząsteczek', desc: 'Komenda /particle z typem, współrzędnymi, ilością i prędkością.', icon: Sparkles, premium: true, Component: ParticleTool },
  { id: 'loot', name: 'Generator loot table', desc: 'Loot table JSON dla skrzyń i mobów (rolls, weight, count).', icon: BarChart3, premium: true, Component: LootTableTool },
  { id: 'mapmarker', name: 'Markery Dynmap', desc: 'Markery na mapie Dynmap z ikoną i współrzędnymi.', icon: MapPin, premium: true, Component: MapMarkerTool },
  { id: 'book', name: 'Kreator książek', desc: 'Książka z tytułami i stronami, komenda /give.', icon: Type, premium: true, Component: BookTool },
  { id: 'slots', name: 'Kalkulator slotów', desc: 'Maksymalna liczba graczy na podstawie RAM i zużycia na gracza.', icon: BarChart3, premium: false, Component: SlotsTool },
  { id: 'seed', name: 'Generator seeda świata', desc: 'Wylosuj lub wpisz seed świata Minecraft i skopiuj.', icon: Sparkles, premium: false, Component: SeedTool },
  { id: 'chunk', name: 'Kalkulator chunków', desc: 'View distance → liczba chunków na gracza i dla 50 graczy.', icon: LayoutGrid, premium: false, Component: ChunkTool },
  { id: 'enchant', name: 'Generator enchantów', desc: 'Komenda /enchant z wyborem gracza, enchantu i poziomu.', icon: Wand2, premium: false, Component: EnchantTool },
  { id: 'potion', name: 'Generator efektów (potion)', desc: 'Komenda /effect give z czasem i amplifikatorem.', icon: Sparkles, premium: false, Component: PotionTool },
  { id: 'colorrgb', name: 'RGB → kolor Minecraft', desc: 'Przelicz RGB na HEX i kod koloru Minecraft (§x).', icon: Palette, premium: false, Component: ColorRgbTool },
  { id: 'respawn', name: 'Ustawienie spawnu', desc: 'Komendy /setworldspawn i /spawnpoint ze współrzędnymi.', icon: MapPin, premium: false, Component: RespawnTool },
  { id: 'ping', name: 'Kalkulator pingu', desc: 'Oceń jakość połączenia gracza na podstawie ping (ms).', icon: Activity, premium: false, Component: PingTool },
  { id: 'customitem', name: 'Kreator custom itemów', desc: 'Custom item z nazwą, lore i enchantami w YAML.', icon: ImageIcon, premium: true, Component: CustomItemTool },
  { id: 'mythicmob', name: 'Kreator mobów (MythicMobs)', desc: 'Mob z HP, obrażeniami i skillami w YAML MythicMobs.', icon: Crown, premium: true, Component: MythicMobTool },
  { id: 'warp', name: 'Kreator warpów', desc: 'Warp z współrzędnymi i yaw, YAML Essentials i /setwarp.', icon: MapPin, premium: true, Component: WarpTool },
  { id: 'kit', name: 'Kreator kitów', desc: 'Kit Essentials z przedmiotami i cooldownem.', icon: Gift, premium: true, Component: KitTool },
  { id: 'spawnprotect', name: 'Ochrona spawnu', desc: 'Promień ochrony spawnu: server.properties i /gamerule.', icon: Shield, premium: true, Component: SpawnProtectTool },
  { id: 'recipe', name: 'Generator receptur (crafting)', desc: 'Receptura shaped w JSON datapacku.', icon: LayoutGrid, premium: true, Component: RecipeTool },
  { id: 'permnode', name: 'Lista node’ów uprawnień', desc: 'Lista uprawnień pluginu z opisami.', icon: ListChecks, premium: true, Component: PermNodeTool }
];

export default function Tools({ user }) {
  const premium = hasPremium(user);
  const [active, setActive] = useState('hex');
  const freeTools = TOOLS.filter((t) => !t.premium);
  const premiumTools = TOOLS.filter((t) => t.premium);
  const activeTool = TOOLS.find((t) => t.id === active) || TOOLS[0];
  const locked = activeTool.premium && !premium;
  const ActiveIcon = activeTool.icon;
  const ActiveComponent = activeTool.Component;

  const renderNavItem = (t) => {
    const Icon = t.icon;
    const isLocked = t.premium && !premium;
    return (
      <button
        type="button"
        key={t.id}
        className={`tools-nav-item ${active === t.id ? 'active' : ''}`}
        onClick={() => setActive(t.id)}
        aria-current={active === t.id ? 'page' : undefined}
      >
        <Icon size={15} />
        <span>{t.name}</span>
        {t.premium && (isLocked ? <Lock size={13} className="nav-lock" /> : <Crown size={13} className="nav-crown" />)}
      </button>
    );
  };

  return (
    <div className="section-page tools-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><Wand2 size={14} /> Warsztat jak w ServerCreators</div>
          <h1>Narzędzia z podglądem i gotowym plikiem.</h1>
          <p>Kreatory dla Twojego serwera: kolory HEX, prefixy rang, animacje TAB, GUI, flagi startowe, analiza błędów i więcej. Strefa premium odblokowuje edytor skinów, banery i grafiki.</p>
        </div>
      </div>

      <div className="tools-layout">
        <aside className="card tools-nav">
          <div className="tools-nav-group">
            <div className="tools-nav-label">Darmowe <span>{freeTools.length}</span></div>
            {freeTools.map(renderNavItem)}
          </div>
          <div className="tools-nav-group">
            <div className="tools-nav-label"><Crown size={12} /> Strefa premium <span>{premiumTools.length}</span></div>
            {premiumTools.map(renderNavItem)}
          </div>
          <div className={`tools-rank ${premium ? 'ok' : ''}`}>
            {premium ? <Check size={14} /> : <Lock size={14} />}
            <span>
              {premium
                ? `Masz dostęp do strefy premium (${user.role === 'admin' ? 'administrator' : user.rank}).`
                : 'Strefa premium wymaga rangi VIP, SVIP lub PRO. Rangę nadaje administrator w /admin → Użytkownicy.'}
            </span>
          </div>
        </aside>

        <section className="card tools-main">
          {locked ? (
            <div className="tools-locked">
              <div className="lock-icon"><Lock size={30} /></div>
              <h2>{activeTool.name} — strefa premium</h2>
              <p>Ten kreator jest w strefie premium. Odblokujesz go rangą <strong>VIP</strong>, <strong>SVIP</strong> lub <strong>PRO</strong>. Rangę nadaje administrator w panelu <code>/admin</code> → zakładka „Użytkownicy”.</p>
              <div className="locked-list">
                {premiumTools.map((t) => {
                  const Icon = t.icon;
                  return <span key={t.id}><Icon size={14} /> {t.name}</span>;
                })}
              </div>
              <p className="hint">Twoja ranga: <strong>{user.rank || 'Brak'}</strong>{user.role === 'admin' ? ' (administrator ma pełny dostęp)' : ''}.</p>
            </div>
          ) : (
            <>
              <div className="tools-main-head">
                <div className="icon-badge icon-badge-orange"><ActiveIcon size={21} /></div>
                <div>
                  <h2>
                    {activeTool.name}
                    {activeTool.premium && <span className="chip chip-self"><Crown size={11} /> Premium</span>}
                  </h2>
                  <p>{activeTool.desc}</p>
                </div>
              </div>
              <ActiveComponent />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
