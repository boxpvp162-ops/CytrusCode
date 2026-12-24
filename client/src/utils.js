export function formatDate(iso, withTime = true) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const opts = withTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' };
  return d.toLocaleString('pl-PL', opts);
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1000) return `${n} ms`;
  const s = n / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export const STATUS_LABELS = {
  queued: 'W kolejce',
  running: 'W trakcie',
  success: 'Gotowe',
  failed: 'Błąd',
  generating: 'Generowanie',
  ready: 'Gotowy',
  active: 'Aktywne',
  blocked: 'Zablokowane'
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status || '—';
}

export const MODE_LABELS = {
  create: 'Generowanie',
  edit: 'Edycja przez rozmowę',
  fix: 'Naprawa błędów'
};

export const ROLE_LABELS = { admin: 'Administrator', user: 'Użytkownik' };

export function shortSha(sha) {
  if (!sha) return '—';
  return `${sha.slice(0, 12)}…`;
}

export function jarDownloadName(artifactName, versionNo) {
  return `${artifactName}${versionNo > 1 ? `-v${versionNo}` : ''}.jar`;
}

export function fileSize(content) {
  return new Blob([content || '']).size;
}
