import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { ARTIFACTS_DIR } from '../config.js';
import { get, all, run, now, logActivity } from '../db.js';
import { requireAuth } from '../auth.js';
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
      summary,
      warnings,
      message: 'Paczka serwera jest gotowa do pobrania.'
    });
  } catch (err) {
    if (packId) {
      try { run('DELETE FROM server_packs WHERE id = ?', packId); } catch { /* ignore */ }
    }
    handlePackError(res, err, 'server-builder/build');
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
