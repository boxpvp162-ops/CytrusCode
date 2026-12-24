import { Router } from 'express';
import fs from 'node:fs';
import {
  ARTIFACTS_DIR, DB_PATH, MC_VERSIONS, SERVER_TYPES, AI_PROVIDERS, RANKS
} from '../config.js';
import {
  get, all, run, now, publicUser, getSetting, setSetting, logActivity, transaction
} from '../db.js';
import {
  requireAdmin, hashPassword, validatePassword, validateUsername, validateEmail
} from '../auth.js';
import { encryptSecret, decryptSecret, maskKey } from '../crypto.js';
import { getAiConfig, isAiConfigured, testAiConnection } from '../services/ai.js';
import { generatorLimits, queueSize } from '../services/generator.js';
import { getToolchainInfo } from '../services/maven.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const escapeLike = (s) => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;
const intInRange = (value, min, max, fallback = null) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
};

function serializeAdminUser(row) {
  return {
    ...publicUser(row),
    projectsCount: get('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?', row.id).c,
    buildsCount: get('SELECT COUNT(*) AS c FROM builds WHERE user_id = ?', row.id).c,
    generationsCount: get('SELECT COUNT(*) AS c FROM generations WHERE user_id = ?', row.id).c
  };
}

function listUsers({ search = '', role = '', status = '', rank = '' } = {}) {
  const where = [];
  const params = [];
  const q = String(search || '').trim();
  if (q) {
    where.push("(username LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')");
    params.push(escapeLike(q), escapeLike(q));
  }
  if (role === 'user' || role === 'admin') { where.push('role = ?'); params.push(role); }
  if (status === 'active' || status === 'blocked') { where.push('status = ?'); params.push(status); }
  if (RANKS.includes(rank)) { where.push('rank = ?'); params.push(rank); }
  const sql = `SELECT * FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id ASC LIMIT 1000`;
  return all(sql, ...params).map(serializeAdminUser);
}

adminRouter.get('/stats', (_req, res) => {
  const count = (sql, ...p) => get(sql, ...p).c;
  const totals = {
    users: count('SELECT COUNT(*) AS c FROM users'),
    activeUsers: count("SELECT COUNT(*) AS c FROM users WHERE status = 'active'"),
    blockedUsers: count("SELECT COUNT(*) AS c FROM users WHERE status = 'blocked'"),
    admins: count("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'"),
    projects: count('SELECT COUNT(*) AS c FROM projects'),
    readyProjects: count("SELECT COUNT(*) AS c FROM projects WHERE status = 'ready'"),
    buildsSuccess: count("SELECT COUNT(*) AS c FROM builds WHERE status = 'success'"),
    buildsFailed: count("SELECT COUNT(*) AS c FROM builds WHERE status = 'failed'"),
    generations: count('SELECT COUNT(*) AS c FROM generations'),
    generationsSuccess: count("SELECT COUNT(*) AS c FROM generations WHERE status = 'success'"),
    generationsFailed: count("SELECT COUNT(*) AS c FROM generations WHERE status = 'failed'"),
    jarsBytes: get("SELECT COALESCE(SUM(jar_size), 0) AS s FROM builds WHERE status = 'success'").s,
    artifactsBytes: 0
  };
  try {
    for (const f of fs.readdirSync(ARTIFACTS_DIR)) {
      try { totals.artifactsBytes += fs.statSync(`${ARTIFACTS_DIR}/${f}`).size; } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  let dbBytes = 0;
  try { dbBytes = fs.statSync(DB_PATH).size; } catch { /* ignore */ }

  const byDay = [];
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 6);
  const rows = all("SELECT substr(created_at, 1, 10) AS day, status, COUNT(*) AS c FROM generations WHERE created_at >= ? GROUP BY day, status", start.toISOString());
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const dayRows = rows.filter((r) => r.day === key);
    const total = dayRows.reduce((n, r) => n + r.c, 0);
    const success = dayRows.filter((r) => r.status === 'success').reduce((n, r) => n + r.c, 0);
    const failed = dayRows.filter((r) => r.status === 'failed').reduce((n, r) => n + r.c, 0);
    byDay.push({
      date: key,
      label: d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }),
      total, success, failed
    });
  }

  const recentGenerations = all(
    `SELECT g.*, u.username, p.name AS project_name, p.artifact_name AS artifact_name
     FROM generations g JOIN users u ON u.id = g.user_id JOIN projects p ON p.id = g.project_id
     ORDER BY g.id DESC LIMIT 8`
  ).map((g) => ({
    id: g.id, projectId: g.project_id, username: g.username, projectName: g.project_name, artifactName: g.artifact_name,
    mode: g.mode, status: g.status, prompt: g.prompt, error: g.error, durationMs: g.duration_ms, createdAt: g.created_at, finishedAt: g.finished_at
  }));
  const recentLogs = all('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 8');

  res.json({
    totals: { ...totals, dbBytes, activeJobs: queueSize() },
    byDay,
    recentGenerations,
    recentLogs,
    system: {
      aiConfigured: isAiConfigured(),
      aiModel: getAiConfig().model || null,
      aiProvider: getAiConfig().provider,
      toolchain: getToolchainInfo(),
      versions: { min: MC_VERSIONS[0], max: MC_VERSIONS[MC_VERSIONS.length - 1], count: MC_VERSIONS.length },
      serverTypes: SERVER_TYPES
    }
  });
});

adminRouter.get('/users', (req, res) => {
  const { search = '', role = '', status = '', rank = '' } = req.query;
  res.json({ users: listUsers({ search, role, status, rank }) });
});

adminRouter.get('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Nie znaleziono użytkownika.' });
  const row = get('SELECT * FROM users WHERE id = ?', id);
  if (!row) return res.status(404).json({ error: 'Nie znaleziono użytkownika.' });
  res.json({ user: serializeAdminUser(row) });
});

adminRouter.patch('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const target = Number.isInteger(id) && id > 0 ? get('SELECT * FROM users WHERE id = ?', id) : null;
  if (!target) return res.status(404).json({ error: 'Nie znaleziono użytkownika.' });
  const body = req.body || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  const newUsername = has('username') ? String(body.username ?? '').trim() : target.username;
  const newEmail = has('email') ? String(body.email ?? '').trim().toLowerCase() : target.email;
  const newRank = has('rank') ? String(body.rank ?? '') : target.rank;
  const newStatus = has('status') ? String(body.status ?? '') : target.status;
  const newRole = has('role') ? String(body.role ?? '') : target.role;

  const uErr = validateUsername(newUsername);
  if (uErr) return res.status(400).json({ error: uErr });
  const eErr = validateEmail(newEmail);
  if (eErr) return res.status(400).json({ error: eErr });
  if (!RANKS.includes(newRank)) return res.status(400).json({ error: 'Nieprawidłowa ranga.' });
  if (!['active', 'blocked'].includes(newStatus)) return res.status(400).json({ error: 'Nieprawidłowy status konta.' });
  if (!['user', 'admin'].includes(newRole)) return res.status(400).json({ error: 'Nieprawidłowa rola.' });

  if (target.id === req.user.id) {
    if (newRole !== 'admin') return res.status(400).json({ error: 'Nie możesz odebrać sobie uprawnień administratora.' });
    if (newStatus === 'blocked') return res.status(400).json({ error: 'Nie możesz zablokować własnego konta.' });
  }
  const removesActiveAdmin = target.role === 'admin' && target.status === 'active' && (newRole !== 'admin' || newStatus !== 'active');
  if (removesActiveAdmin) {
    const activeAdmins = get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'").c;
    if (activeAdmins <= 1) return res.status(400).json({ error: 'To ostatni aktywny administrator. Najpierw nadaj komuś innemu rolę administratora.' });
  }
  const conflict = get('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?', newUsername, newEmail, target.id);
  if (conflict) return res.status(409).json({ error: 'Ta nazwa użytkownika lub e-mail należy do innego konta.' });

  let passwordHash = null;
  if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
    const pErr = validatePassword(body.newPassword);
    if (pErr) return res.status(400).json({ error: pErr });
    passwordHash = hashPassword(body.newPassword);
  } else if (has('newPassword') && body.newPassword != null && typeof body.newPassword !== 'string') {
    return res.status(400).json({ error: 'Nieprawidłowe nowe hasło.' });
  }

  const changes = [];
  if (newUsername !== target.username) changes.push(`login: ${target.username} → ${newUsername}`);
  if (newEmail !== target.email) changes.push('e-mail');
  if (newRank !== target.rank) changes.push(`ranga: ${target.rank} → ${newRank}`);
  if (newStatus !== target.status) changes.push(`status: ${target.status} → ${newStatus}`);
  if (newRole !== target.role) changes.push(`rola: ${target.role} → ${newRole}`);
  if (passwordHash) changes.push('reset hasła');
  if (changes.length === 0) return res.json({ user: serializeAdminUser(target), message: 'Brak zmian do zapisania.' });

  const ts = now();
  transaction(() => {
    run(
      'UPDATE users SET username = ?, email = ?, rank = ?, status = ?, role = ?, updated_at = ? WHERE id = ?',
      newUsername, newEmail, newRank, newStatus, newRole, ts, target.id
    );
    if (passwordHash) run('UPDATE users SET password_hash = ? WHERE id = ?', passwordHash, target.id);
    if (newStatus === 'blocked' || passwordHash) {
      if (target.id === req.user.id) run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', target.id, req.sessionTokenHash);
      else run('DELETE FROM sessions WHERE user_id = ?', target.id);
    }
  });
  logActivity({
    userId: req.user.id, username: req.user.username, action: 'admin.user_update',
    details: `Konto #${target.id} (${newUsername}): ${changes.join(', ')}.`, ip: req.ip
  });
  const fresh = get('SELECT * FROM users WHERE id = ?', target.id);
  res.json({ user: serializeAdminUser(fresh), message: `Zapisano zmiany dla konta ${newUsername}.` });
});

adminRouter.get('/logs', (req, res) => {
  const limit = intInRange(req.query.limit, 1, 500, 200);
  const search = String(req.query.search || '').trim();
  const action = String(req.query.action || '').trim();
  const where = [];
  const params = [];
  if (search) {
    where.push("(actor_username LIKE ? ESCAPE '\\' OR details LIKE ? ESCAPE '\\' OR action LIKE ? ESCAPE '\\' OR ip LIKE ? ESCAPE '\\')");
    const pat = escapeLike(search);
    params.push(pat, pat, pat, pat);
  }
  if (action) { where.push('action = ?'); params.push(action); }
  const rows = all(
    `SELECT * FROM activity_logs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`,
    ...params, limit
  );
  const actions = all('SELECT DISTINCT action FROM activity_logs ORDER BY action').map((r) => r.action);
  res.json({
    logs: rows.map((l) => ({
      id: l.id, userId: l.user_id, username: l.actor_username, action: l.action,
      details: l.details, ip: l.ip, createdAt: l.created_at
    })),
    actions
  });
});

adminRouter.get('/generations', (req, res) => {
  const limit = intInRange(req.query.limit, 1, 500, 200);
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim();
  const where = [];
  const params = [];
  if (['queued', 'running', 'success', 'failed'].includes(status)) { where.push('g.status = ?'); params.push(status); }
  if (search) {
    where.push("(g.prompt LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR p.artifact_name LIKE ? ESCAPE '\\')");
    const pat = escapeLike(search);
    params.push(pat, pat, pat, pat);
  }
  const rows = all(
    `SELECT g.*, u.username, p.name AS project_name, p.artifact_name AS artifact_name, b.version_no, b.jar_size, b.jar_path
     FROM generations g JOIN users u ON u.id = g.user_id JOIN projects p ON p.id = g.project_id
     LEFT JOIN builds b ON b.id = g.build_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY g.id DESC LIMIT ?`,
    ...params, limit
  );
  res.json({
    generations: rows.map((g) => ({
      id: g.id, projectId: g.project_id, buildId: g.build_id, username: g.username, projectName: g.project_name,
      artifactName: g.artifact_name, mode: g.mode, prompt: g.prompt, serverType: g.server_type, mcVersion: g.mc_version,
      status: g.status, summary: g.summary, error: g.error, durationMs: g.duration_ms, versionNo: g.version_no,
      jarSize: g.jar_size, createdAt: g.created_at, finishedAt: g.finished_at
    }))
  });
});

function effectiveAiSettings() {
  const cfg = getAiConfig();
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    hasKey: Boolean(cfg.hasStoredKey),
    keyMasked: cfg.apiKey ? maskKey(cfg.apiKey) : '',
    keyUnreadable: Boolean(cfg.hasStoredKey && !cfg.apiKey),
    configured: isAiConfigured()
  };
}

adminRouter.get('/settings', (_req, res) => {
  const limits = generatorLimits();
  res.json({
    ai: effectiveAiSettings(),
    generator: {
      defaultServer: SERVER_TYPES.includes(getSetting('gen_default_server')) ? getSetting('gen_default_server') : 'Paper',
      defaultVersion: MC_VERSIONS.includes(getSetting('gen_default_version')) ? getSetting('gen_default_version') : '1.21.4',
      maxFixAttempts: Number(getSetting('gen_max_fix_attempts')) || 0,
      compileTimeout: limits.compileTimeoutMs / 1000,
      maxFiles: limits.maxFiles,
      maxTotalKb: limits.maxBytes / 1024
    },
    app: {
      name: getSetting('app_name'),
      tagline: getSetting('app_tagline'),
      registrationEnabled: Boolean(getSetting('app_registration_enabled')),
      supportEmail: getSetting('app_support_email') || '',
      footerText: getSetting('app_footer_text') || ''
    },
    options: { serverTypes: SERVER_TYPES, mcVersions: MC_VERSIONS, aiProviders: AI_PROVIDERS, ranks: RANKS }
  });
});

adminRouter.put('/settings/ai', (req, res) => {
  const body = req.body || {};
  const provider = String(body.provider || '');
  if (!AI_PROVIDERS.includes(provider)) return res.status(400).json({ error: 'Wybierz dostawcę AI: openai (zgodny z OpenAI) lub anthropic.' });
  const baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl || baseUrl.length > 300) return res.status(400).json({ error: 'Podaj poprawny adres API.' });
  let parsedUrl;
  try { parsedUrl = new URL(baseUrl); } catch { return res.status(400).json({ error: 'Adres API musi być poprawnym adresem URL.' }); }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) return res.status(400).json({ error: 'Adres API musi używać http lub https.' });
  if (parsedUrl.username || parsedUrl.password) return res.status(400).json({ error: 'Adres API nie może zawierać danych logowania.' });
  if (parsedUrl.search || parsedUrl.hash) return res.status(400).json({ error: 'Podaj sam adres API (Base URL), np. https://openrouter.ai/api/v1 — bez parametrów z paska przeglądarki.' });
  const model = String(body.model || '').trim();
  if (!/^[A-Za-z0-9._:\/@-]{2,140}$/.test(model)) return res.status(400).json({ error: 'Podaj poprawną nazwę modelu (np. gpt-4.1-mini, openai/gpt-4o-mini, claude-3-5-sonnet-latest).' });
  const temperature = Number(body.temperature);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 1.5) return res.status(400).json({ error: 'Temperatura musi być liczbą od 0 do 1.5.' });
  const maxTokens = Number(body.maxTokens);
  if (!Number.isInteger(maxTokens) || maxTokens < 256 || maxTokens > 32000) return res.status(400).json({ error: 'Limit tokenów musi być liczbą całkowitą od 256 do 32000.' });

  let keyAction = 'bez zmian';
  if (body.clearKey === true) {
    setSetting('ai_api_key', '');
    keyAction = 'usunięto klucz API';
  } else if (typeof body.apiKey === 'string' && body.apiKey.trim().length > 0) {
    const key = body.apiKey.trim();
    if (key.length < 8 || key.length > 500 || /\s/.test(key)) return res.status(400).json({ error: 'Klucz API wygląda na niepoprawny (8-500 znaków, bez spacji).' });
    setSetting('ai_api_key', encryptSecret(key));
    keyAction = 'zmieniono klucz API';
  }
  setSetting('ai_provider', provider);
  setSetting('ai_base_url', baseUrl);
  setSetting('ai_model', model);
  setSetting('ai_temperature', temperature);
  setSetting('ai_max_tokens', maxTokens);
  logActivity({ userId: req.user.id, username: req.user.username, action: 'admin.settings_ai', details: `Dostawca: ${provider}, model: ${model}, API: ${baseUrl}; ${keyAction}.`, ip: req.ip });
  res.json({ ai: effectiveAiSettings(), message: 'Ustawienia AI zostały zapisane.' });
});

adminRouter.post('/settings/ai/test', async (req, res) => {
  if (!isAiConfigured()) return res.status(400).json({ error: 'AI nie jest skonfigurowane. Zapisz klucz API i model, a potem przetestuj połączenie.' });
  try {
    const result = await testAiConnection();
    logActivity({ userId: req.user.id, username: req.user.username, action: 'admin.ai_test', details: `Test AI OK (${result.model}, ${result.latencyMs} ms).`, ip: req.ip });
    res.json({ ...result, message: `Połączenie działa. Model odpowiedział w ${result.latencyMs} ms.` });
  } catch (err) {
    logActivity({ userId: req.user.id, username: req.user.username, action: 'admin.ai_test_failed', details: `Test AI nieudany: ${err.message}`.slice(0, 1000), ip: req.ip });
    const status = err.code === 'AI_NOT_CONFIGURED' ? 400 : (Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 502);
    res.status(status).json({ error: err.message || 'Test połączenia z AI nie powiódł się.' });
  }
});

adminRouter.put('/settings/generator', (req, res) => {
  const b = req.body || {};
  if (!SERVER_TYPES.includes(b.defaultServer)) return res.status(400).json({ error: 'Nieprawidłowy domyślny serwer.' });
  if (!MC_VERSIONS.includes(b.defaultVersion)) return res.status(400).json({ error: 'Nieprawidłowa domyślna wersja Minecraft.' });
  const maxFixAttempts = intInRange(b.maxFixAttempts, 0, 4);
  if (maxFixAttempts == null) return res.status(400).json({ error: 'Liczba automatycznych napraw musi wynosić 0-4.' });
  const compileTimeout = intInRange(b.compileTimeout, 60, 600);
  if (compileTimeout == null) return res.status(400).json({ error: 'Limit czasu kompilacji musi wynosić 60-600 sekund.' });
  const maxFiles = intInRange(b.maxFiles, 10, 200);
  if (maxFiles == null) return res.status(400).json({ error: 'Limit plików musi wynosić 10-200.' });
  const maxTotalKb = intInRange(b.maxTotalKb, 16, 2048);
  if (maxTotalKb == null) return res.status(400).json({ error: 'Limit rozmiaru projektu musi wynosić 16-2048 KB.' });
  setSetting('gen_default_server', b.defaultServer);
  setSetting('gen_default_version', b.defaultVersion);
  setSetting('gen_max_fix_attempts', maxFixAttempts);
  setSetting('gen_compile_timeout', compileTimeout);
  setSetting('gen_max_files', maxFiles);
  setSetting('gen_max_total_kb', maxTotalKb);
  logActivity({ userId: req.user.id, username: req.user.username, action: 'admin.settings_generator', details: `Domyślny cel: ${b.defaultServer} ${b.defaultVersion}; naprawy: ${maxFixAttempts}; timeout: ${compileTimeout}s; pliki: ${maxFiles}; rozmiar: ${maxTotalKb} KB.`, ip: req.ip });
  const limits = generatorLimits();
  res.json({
    generator: {
      defaultServer: b.defaultServer, defaultVersion: b.defaultVersion, maxFixAttempts,
      compileTimeout: limits.compileTimeoutMs / 1000, maxFiles: limits.maxFiles, maxTotalKb: limits.maxBytes / 1024
    },
    message: 'Ustawienia generatora zostały zapisane.'
  });
});

adminRouter.put('/settings/app', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Nazwa aplikacji musi mieć 2-60 znaków.' });
  const tagline = String(b.tagline || '').trim();
  if (tagline.length > 180) return res.status(400).json({ error: 'Hasło aplikacji może mieć maksymalnie 180 znaków.' });
  const supportEmail = String(b.supportEmail || '').trim().toLowerCase();
  if (supportEmail) {
    const eErr = validateEmail(supportEmail);
    if (eErr) return res.status(400).json({ error: 'Podaj poprawny e-mail wsparcia lub zostaw puste pole.' });
  }
  const footerText = String(b.footerText || '').trim();
  if (footerText.length > 200) return res.status(400).json({ error: 'Stopka może mieć maksymalnie 200 znaków.' });
  if (typeof b.registrationEnabled !== 'boolean') return res.status(400).json({ error: 'Nieprawidłowa wartość dla rejestracji.' });
  setSetting('app_name', name);
  setSetting('app_tagline', tagline);
  setSetting('app_registration_enabled', b.registrationEnabled);
  setSetting('app_support_email', supportEmail);
  setSetting('app_footer_text', footerText);
  logActivity({ userId: req.user.id, username: req.user.username, action: 'admin.settings_app', details: `Nazwa: ${name}; rejestracja: ${b.registrationEnabled ? 'włączona' : 'wyłączona'}; e-mail wsparcia: ${supportEmail || 'brak'}.`, ip: req.ip });
  res.json({
    app: { name, tagline, registrationEnabled: b.registrationEnabled, supportEmail, footerText },
    message: 'Ustawienia aplikacji zostały zapisane.'
  });
});
