import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { formatBytes } from '../utils.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const span = (cls, text) => `<span class="tok-${cls}">${esc(text)}</span>`;

function scan(code, regex, classes) {
  let out = '';
  let last = 0;
  let m;
  regex.lastIndex = 0;
  while ((m = regex.exec(code)) !== null) {
    if (m[0] === '') { regex.lastIndex += 1; continue; }
    out += esc(code.slice(last, m.index));
    let cls = 'plain';
    for (let i = 1; i < m.length; i += 1) {
      if (m[i] !== undefined) { cls = classes[i - 1]; break; }
    }
    out += span(cls, m[0]);
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}

function highlightJava(code) {
  const regex = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*")|('(?:\\.|[^'\\\n])*')|(@[A-Za-z_][\w.]*)|\b(public|private|protected|class|interface|enum|record|extends|implements|static|final|void|new|return|if|else|for|while|do|switch|case|default|break|continue|try|catch|finally|throw|throws|import|package|this|super|instanceof|synchronized|abstract|boolean|byte|short|int|long|float|double|char|true|false|null)\b|\b(\d[\d_]*(?:\.\d+)?[fFdDlL]?)\b/g;
  return scan(code, regex, ['comment', 'string', 'string', 'annotation', 'keyword', 'number']);
}

function highlightYamlValue(value) {
  if (!value) return '';
  const regex = /("(?:\\.|[^"\\])*"|'(?:''|[^'])*')|\b(true|false|null|yes|no|on|off)\b|(-?\b\d+(?:\.\d+)?\b)/gi;
  return scan(value, regex, ['string', 'keyword', 'number']);
}

function splitYamlComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote && line[i - 1] !== '\\') quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return [line.slice(0, i), line.slice(i)];
    }
  }
  return [line, ''];
}

function highlightYaml(code) {
  return code.split('\n').map((line) => {
    const [main, comment] = splitYamlComment(line);
    const m = main.match(/^(\s*)(-\s+)?([A-Za-z0-9_.\-/]+)(:)(.*)$/);
    let out;
    if (m) {
      out = esc(m[1]) + (m[2] ? span('punct', m[2]) : '') + span('key', m[3]) + span('punct', m[4]) + highlightYamlValue(m[5]);
    } else {
      out = highlightYamlValue(main);
    }
    return out + (comment ? span('comment', comment) : '');
  }).join('\n');
}

function highlightJson(code) {
  let out = '';
  const regex = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|\b(true|false|null)\b/g;
  let last = 0;
  let m;
  while ((m = regex.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    if (m[1] !== undefined) {
      if (m[2] !== undefined) out += span('key', m[1]) + span('punct', m[2]);
      else out += span('string', m[1]);
    } else if (m[3] !== undefined) out += span('number', m[3]);
    else out += span('keyword', m[4]);
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}

function highlightProperties(code) {
  return code.split('\n').map((line) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#') || trimmed.startsWith('!')) return span('comment', line);
    const m = line.match(/^(\s*)([^=:\s]+)(\s*[=:]\s*)(.*)$/);
    if (!m) return esc(line);
    return esc(m[1]) + span('key', m[2]) + span('punct', m[3]) + highlightYamlValue(m[4]);
  }).join('\n');
}

export function languageForPath(path = '') {
  const lower = path.toLowerCase();
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.properties')) return 'properties';
  return 'plain';
}

function highlight(code, language) {
  switch (language) {
    case 'java': return highlightJava(code);
    case 'yaml': return highlightYaml(code);
    case 'json': return highlightJson(code);
    case 'properties': return highlightProperties(code);
    default: return esc(code);
  }
}

export default function CodeViewer({ code = '', path = '' }) {
  const [copied, setCopied] = useState(false);
  const language = languageForPath(path);
  const html = useMemo(() => highlight(code, language), [code, language]);
  const lineCount = useMemo(() => code.split('\n').length, [code]);
  const gutter = useMemo(() => Array.from({ length: lineCount }, (_, i) => i + 1).join('\n'), [lineCount]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="code-viewer">
      <div className="code-toolbar">
        <div className="code-file-meta">
          <span className="code-path" title={path}>{path}</span>
          <span className="code-badges">
            <span className="chip chip-xs">{language.toUpperCase()}</span>
            <span className="chip chip-xs">{lineCount} linii</span>
            <span className="chip chip-xs">{formatBytes(new Blob([code]).size)}</span>
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Skopiowano' : 'Kopiuj kod'}
        </button>
      </div>
      <div className="code-scroll" tabIndex={0}>
        <div className="code-inner">
          <pre className="code-gutter" aria-hidden="true">{gutter}</pre>
          <pre className="code-pre"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
        </div>
      </div>
    </div>
  );
}
