import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { ARTIFACTS_DIR } from '../config.js';
import { get, all, run, now, logActivity } from '../db.js';
import { requireAuth } from '../auth.js';
import { isAiConfigured, AiNotConfiguredError, callAi } from '../services/ai.js';
import { downloadServerJar, downloadPluginJar } from '../services/jardownloader.js';
import {
  PACK_MODES, PACK_PLUGINS, RANK_KEYS, PackError,
  normalizePackOptions, buildPackFiles, createZipBuffer, packFileBase, DEFAULT_MOTD
} from '../services/serverpack.js';

export const serverBuilderRouter = Router();
serverBuilderRouter.use(requireAuth);

const buildLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Zbyt wiele operacji budowania paczek. Odczekaj chwilę i spróbuj ponownie.', code: 'RATE_LIMITED' }
});

const previewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Zbyt wiele żądań podglądu. Odczekaj chwilę.', code: 'RATE_LIMITED' }
});

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function serializePack(p) {
  return {
    id: p.id,
    name: p.name,
    serverType: p.server_type,
    mcVersion: p.mc_version,
    mode: p.mode,
    fileCount: p.file_count,
    zipSize: p.zip_size,
    createdAt: p.created_at,
    fileName: packFileBase(p),
    downloadUrl: p.zip_path ? `/api/server-packs/${p.id}/download` : null
  };
}

/** Wczytuje JAR-y zbudowane przez uzytkownika dla wybranych projektow (tylko wlasne, tylko udane kompilacje). */
function loadOwnPlugins(userId, projectIds) {
  const plugins = [];
  for (const pid of projectIds) {
    const row = get(
      `SELECT p.id, p.name, p.artifact_name, p.server_type, p.mc_version,
              (SELECT b.jar_path FROM builds b WHERE b.project_id = p.id AND b.status = 'success' ORDER BY b.id DESC LIMIT 1) AS jar_path
       FROM projects p WHERE p.id = ? AND p.user_id = ?`,
      pid, userId
    );
    if (!row || !row.jar_path) continue;
    const file = path.join(ARTIFACTS_DIR, path.basename(row.jar_path));
    if (!file.startsWith(ARTIFACTS_DIR + path.sep) || !fs.existsSync(file)) continue;
    plugins.push({
      projectId: row.id,
      projectName: row.name,
      artifactName: row.artifact_name,
      serverType: row.server_type,
      mcVersion: row.mc_version,
      jarSize: fs.statSync(file).size,
      content: fs.readFileSync(file)
    });
  }
  return plugins;
}

function handlePackError(res, err, context) {
  if (err instanceof PackError) return res.status(400).json({ error: err.message, code: err.code });
  console.error(`[${context}]`, err);
  return res.status(500).json({ error: 'Nie udało się przygotować paczki serwera.' });
}

serverBuilderRouter.get('/server-builder/catalog', (req, res) => {
  const rows = all(
    `SELECT p.id AS project_id, p.name AS project_name, p.artifact_name, p.server_type, p.mc_version,
            (SELECT b.id FROM builds b WHERE b.project_id = p.id AND b.status = 'success' ORDER BY b.id DESC LIMIT 1) AS success_build_id
     FROM projects p WHERE p.user_id = ? ORDER BY p.updated_at DESC, p.id DESC`,
    req.user.id
  );
  const builds = [];
  for (const r of rows) {
    if (!r.success_build_id) continue;
    const b = get('SELECT id, jar_size, version_no FROM builds WHERE id = ?', r.success_build_id);
    if (!b) continue;
    builds.push({
      projectId: r.project_id,
      projectName: r.project_name,
      artifactName: r.artifact_name,
      serverType: r.server_type,
      mcVersion: r.mc_version,
      jarSize: b.jar_size,
      versionNo: b.version_no,
      buildId: b.id
    });
  }
  res.json({
    modes: PACK_MODES,
    plugins: PACK_PLUGINS,
    ranks: RANK_KEYS,
    defaultMotd: DEFAULT_MOTD,
    builds
  });
});

serverBuilderRouter.post('/server-builder/preview', previewLimiter, (req, res) => {
  try {
    const options = normalizePackOptions(req.body || {});
    const own = loadOwnPlugins(req.user.id, options.projectIds);
    const { files, warnings, summary } = buildPackFiles(options, { ownPlugins: own });
    res.json({
      options,
      summary,
      warnings,
      files: files.map((f) => ({
        path: f.path,
        size: f.size,
        binary: f.binary,
        content: f.binary ? null : f.content.toString('utf8')
      }))
    });
  } catch (err) {
    handlePackError(res, err, 'server-builder/preview');
  }
});

serverBuilderRouter.post('/server-builder/build', buildLimiter, async (req, res) => {
  let packId = null;
  try {
    const options = normalizePackOptions(req.body || {});
    const own = loadOwnPlugins(req.user.id, options.projectIds);
    const { files, warnings, summary } = buildPackFiles(options, { ownPlugins: own });
    const extraWarnings = [...warnings];
    // Pobierz server.jar i pluginy (best-effort).
    try {
      const serverJar = await downloadServerJar(options.serverType, options.mcVersion);
      if (serverJar) {
        files.push({ path: 'server.jar', content: serverJar, size: serverJar.length, binary: true });
      } else {
        extraWarnings.push(`Silnik ${options.serverType} nie ma bezpośredniego pobierania — dodaj server.jar ręcznie (link w README.md).`);
      }
    } catch (e) {
      extraWarnings.push(`Nie udało się pobrać server.jar: ${e.message}. Dodaj go ręcznie.`);
    }
    for (const pid of options.plugins) {
      try {
        const res = await downloadPluginJar(pid, options.mcVersion);
        if (res) {
          const safeName = res.filename.replace(/[^A-Za-z0-9._-]/g, '_');
          files.push({ path: `plugins/${safeName}`, content: res.buffer, size: res.buffer.length, binary: true });
        }
      } catch { /* ignore */ }
    }
    const zip = await createZipBuffer(files);
    const ts = now();
    const inserted = run(
      `INSERT INTO server_packs (user_id, name, server_type, mc_version, mode, options_json, file_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user.id, options.name, options.serverType, options.mcVersion, options.mode, JSON.stringify(options), files.length, ts
    );
    packId = inserted.lastInsertRowid;
    const zipName = `serverpack-${packId}.zip`;
    const zipPath = path.join(ARTIFACTS_DIR, zipName);
    fs.writeFileSync(zipPath, zip);
    run('UPDATE server_packs SET zip_path = ?, zip_size = ? WHERE id = ?', zipName, zip.length, packId);
    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'serverpack.build',
      details: `Paczka #${packId} ${options.name}: ${options.serverType} ${options.mcVersion} (${options.mode}), ${files.length} plików, ${Math.round(zip.length / 1024)} KB.`,
      ip: req.ip
    });
    const pack = get('SELECT * FROM server_packs WHERE id = ?', packId);
    res.status(201).json({
      pack: serializePack(pack),
      summary: { ...summary, filesCount: files.length, totalBytes: files.reduce((n, f) => n + f.size, 0) },
      warnings: extraWarnings,
      message: 'Paczka serwera jest gotowa do pobrania.'
    });
  } catch (err) {
    if (packId) {
      try { run('DELETE FROM server_packs WHERE id = ?', packId); } catch { /* ignore */ }
    }
    handlePackError(res, err, 'server-builder/build');
  }
});

serverBuilderRouter.post('/server-builder/ai-build', buildLimiter, async (req, res) => {
  if (!isAiConfigured()) {
    return res.status(503).json({ error: 'AI nie jest skonfigurowane. Administrator musi dodać klucz API w panelu: Ustawienia AI.', code: 'AI_NOT_CONFIGURED' });
  }
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (description.length < 10) return res.status(400).json({ error: 'Opisz serwer dokładniej (co najmniej 10 znaków).' });
  if (description.length > 3000) return res.status(400).json({ error: 'Opis może mieć maksymalnie 3000 znaków.' });

  const pluginIds = PACK_PLUGINS.map((p) => p.id).join(', ');
  const modeIds = PACK_MODES.map((m) => m.id).join(', ');
  const system = `Jesteś asystentem tworzącym paczki serwera Minecraft. Na podstawie opisu użytkownika zwracasz WYŁĄCZNIE poprawny JSON (bez markdown, bez komentarzy) z opcjami paczki.

Dostępne silniki: Paper, Purpur, Spigot. Wersje: 1.16.5 do 1.21.11.
Dostępne tryby: ${modeIds}.
Dostępne pluginy (id): ${pluginIds}.
Rangi: vip, svip, pro (prefixy z kodami kolorów, np. "&6[VIP]").

Zwróć JSON o strukturze:
{
  "name": "nazwa paczki (2-40 znaków)",
  "serverType": "Paper|Purpur|Spigot",
  "mcVersion": "np. 1.21.4",
  "mode": "survival|skyblock|pvp|oneblock",
  "motd": "motd w 1-2 linii z kodami & (max 120 znaków)",
  "maxPlayers": 20,
  "port": 25565,
  "difficulty": "peaceful|easy|normal|hard",
  "onlineMode": true,
  "memoryMb": 2048,
  "optimize": true,
  "aikarFlags": true,
  "ranks": { "enabled": true, "vip": "&6[VIP]", "svip": "&d[SVIP]", "pro": "&c[PRO]" },
  "plugins": ["id pluginu", ...],
  "projectIds": []
}

Zasady:
- Wybierz pluginy najlepiej pasujące do opisu. Zawsze dodaj luckperms, essentialsx, vault dla serwerów z ekonomią/uprawnieniami.
- MOTD powinno pasować do tematyki serwera.
- memoryMb: 1024 dla małych serwerów, 2048-4096 dla dużych.
- Zwróć TYLKO JSON, bez żadnego dodatkowego tekstu.`;

  let aiResult;
  try {
    aiResult = await callAi(
      [
        { role: 'system', content: system },
        { role: 'user', content: description }
      ],
      { temperature: 0.3, maxTokens: 1500, timeoutMs: 120000 }
    );
  } catch (err) {
    const status = err.code === 'AI_NOT_CONFIGURED' ? 503 : (Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 502);
    return res.status(status).json({ error: err.message || 'Błąd AI.', code: err.code || null });
  }

  // Parsuj JSON z odpowiedzi AI
  let raw = aiResult.content.trim();
  // Usuń ewentualne bloki markdown
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    // Spróbuj wyciągnąć JSON z tekstu
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try { parsed = JSON.parse(match[0]); } catch { /* fall through */ }
    }
    if (!parsed) {
      return res.status(502).json({ error: 'AI zwróciło niepoprawny format. Spróbuj ponownie.', code: 'AI_PARSE_ERROR' });
    }
  }

  // Nadpisz serverType/mcVersion jeśli użytkownik podał
  if (req.body?.serverType && ['Paper', 'Purpur', 'Spigot'].includes(req.body.serverType)) parsed.serverType = req.body.serverType;
  if (req.body?.mcVersion) parsed.mcVersion = req.body.mcVersion;

  let options;
  try {
    options = normalizePackOptions(parsed);
  } catch (err) {
    return res.status(400).json({ error: `AI wygenerowało niepoprawne opcje: ${err.message}`, code: 'AI_INVALID_OPTIONS' });
  }

  try {
    const own = loadOwnPlugins(req.user.id, options.projectIds);
    const { files, warnings, summary } = buildPackFiles(options, { ownPlugins: own });
    const extraWarnings = [...warnings];
    try {
      const serverJar = await downloadServerJar(options.serverType, options.mcVersion);
      if (serverJar) {
        files.push({ path: 'server.jar', content: serverJar, size: serverJar.length, binary: true });
      } else {
        extraWarnings.push(`Silnik ${options.serverType} nie ma bezpośredniego pobierania — dodaj server.jar ręcznie (link w README.md).`);
      }
    } catch (e) {
      extraWarnings.push(`Nie udało się pobrać server.jar: ${e.message}. Dodaj go ręcznie.`);
    }
    for (const pid of options.plugins) {
      try {
        const res = await downloadPluginJar(pid, options.mcVersion);
        if (res) {
          const safeName = res.filename.replace(/[^A-Za-z0-9._-]/g, '_');
          files.push({ path: `plugins/${safeName}`, content: res.buffer, size: res.buffer.length, binary: true });
        }
      } catch { /* ignore */ }
    }
    const zip = await createZipBuffer(files);
    const ts = now();
    const inserted = run(
      `INSERT INTO server_packs (user_id, name, server_type, mc_version, mode, options_json, file_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      req.user.id, options.name, options.serverType, options.mcVersion, options.mode, JSON.stringify(options), files.length, ts
    );
    const packId = inserted.lastInsertRowid;
    const zipName = `serverpack-${packId}.zip`;
    const zipPath = path.join(ARTIFACTS_DIR, zipName);
    fs.writeFileSync(zipPath, zip);
    run('UPDATE server_packs SET zip_path = ?, zip_size = ? WHERE id = ?', zipName, zip.length, packId);
    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'serverpack.ai_build',
      details: `AI paczka #${packId} ${options.name}: ${options.serverType} ${options.mcVersion} (${options.mode}), ${files.length} plików, opis: ${description.slice(0, 120)}`,
      ip: req.ip
    });
    const pack = get('SELECT * FROM server_packs WHERE id = ?', packId);
    res.status(201).json({
      pack: serializePack(pack),
      options,
      summary: { ...summary, filesCount: files.length, totalBytes: files.reduce((n, f) => n + f.size, 0) },
      warnings: extraWarnings,
      files: files.map((f) => f.path),
      aiModel: aiResult.model,
      message: 'Paczka serwera wygenerowana przez AI jest gotowa do pobrania.'
    });
  } catch (err) {
    console.error('[server-builder/ai-build]', err);
    return res.status(500).json({ error: 'Nie udało się przygotować paczki serwera.' });
  }
});

serverBuilderRouter.get('/server-packs', (req, res) => {
  const rows = all('SELECT * FROM server_packs WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.user.id);
  res.json({ packs: rows.map(serializePack) });
});

serverBuilderRouter.get('/server-packs/:id/download', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Nie znaleziono paczki.' });
  const pack = get('SELECT * FROM server_packs WHERE id = ? AND user_id = ?', id, req.user.id);
  if (!pack) return res.status(404).json({ error: 'Nie znaleziono paczki.' });
  if (!pack.zip_path) return res.status(404).json({ error: 'Plik paczki nie istnieje.' });
  const file = path.join(ARTIFACTS_DIR, path.basename(pack.zip_path));
  if (!file.startsWith(ARTIFACTS_DIR + path.sep) || !fs.existsSync(file)) {
    return res.status(404).json({ error: 'Plik paczki nie istnieje na dysku.' });
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.download(file, `${packFileBase(pack)}.zip`, (err) => {
    if (err && !res.headersSent) res.status(500).end();
  });
});

serverBuilderRouter.delete('/server-packs/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Nie znaleziono paczki.' });
  const pack = get('SELECT * FROM server_packs WHERE id = ? AND user_id = ?', id, req.user.id);
  if (!pack) return res.status(404).json({ error: 'Nie znaleziono paczki.' });
  run('DELETE FROM server_packs WHERE id = ? AND user_id = ?', id, req.user.id);
  if (pack.zip_path) {
    try { fs.rmSync(path.join(ARTIFACTS_DIR, path.basename(pack.zip_path)), { force: true }); } catch { /* ignore */ }
  }
  logActivity({ userId: req.user.id, username: req.user.username, action: 'serverpack.delete', details: `Usunięto paczkę #${pack.id} ${pack.name} wraz z plikiem ZIP.`, ip: req.ip });
  res.json({ ok: true, message: `Paczka „${pack.name}” została usunięta.` });
});
