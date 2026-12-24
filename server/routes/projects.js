import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { ARTIFACTS_DIR, MC_VERSIONS, SERVER_TYPES } from '../config.js';
import { get, all, run, now, logActivity } from '../db.js';
import { requireAuth } from '../auth.js';
import { isAiConfigured, AiNotConfiguredError } from '../services/ai.js';
import { enqueueGeneration, generatorLimits, queueSize } from '../services/generator.js';

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

const genLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Zbyt wiele operacji generowania. Odczekaj chwilę i spróbuj ponownie.', code: 'RATE_LIMITED' }
});

const FIX_RE = /^\s*(napraw|napraw\s+błędy|napraw\s+bledy|napraw\s+błędy\s+pluginu|napraw\s+bledy\s+pluginu|fix)\b/i;

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function serializeBuild(b, { withLog = false } = {}) {
  if (!b) return null;
  const out = {
    id: b.id,
    projectId: b.project_id,
    versionNo: b.version_no,
    triggerType: b.trigger_type,
    instruction: b.instruction,
    status: b.status,
    artifactName: b.artifact_name,
    jarSize: b.jar_size,
    zipSize: b.zip_size,
    jarSha256: b.jar_sha256,
    durationMs: b.duration_ms,
    error: b.error,
    createdAt: b.created_at,
    finishedAt: b.finished_at,
    jarUrl: b.status === 'success' && b.jar_path ? `/api/builds/${b.id}/download/jar` : null,
    sourceUrl: b.status === 'success' && b.zip_path ? `/api/builds/${b.id}/download/source` : null
  };
  if (withLog) out.log = b.log || '';
  return out;
}

function serializeGeneration(g) {
  return {
    id: g.id,
    projectId: g.project_id,
    buildId: g.build_id,
    mode: g.mode,
    prompt: g.prompt,
    serverType: g.server_type,
    mcVersion: g.mc_version,
    status: g.status,
    summary: g.summary,
    error: g.error,
    durationMs: g.duration_ms,
    createdAt: g.created_at,
    finishedAt: g.finished_at,
    projectName: g.project_name,
    artifactName: g.artifact_name
  };
}

function getOwnedProject(req, res) {
  const id = parseId(req.params.id);
  if (!id) { res.status(404).json({ error: 'Nie znaleziono projektu.' }); return null; }
  const project = get('SELECT * FROM projects WHERE id = ? AND user_id = ?', id, req.user.id);
  if (!project) { res.status(404).json({ error: 'Nie znaleziono projektu.' }); return null; }
  return project;
}

function hasActiveGeneration(projectId) {
  return Boolean(get("SELECT id FROM generations WHERE project_id = ? AND status IN ('queued','running') LIMIT 1", projectId));
}

function aiNotConfigured(res, err) {
  return res.status(503).json({ error: err.message, code: 'AI_NOT_CONFIGURED' });
}

projectsRouter.get('/projects', (req, res) => {
  const rows = all(
    `SELECT p.*,
      (SELECT COUNT(*) FROM project_files f WHERE f.project_id = p.id) AS files_count,
      (SELECT COUNT(*) FROM builds b WHERE b.project_id = p.id) AS builds_count,
      (SELECT b.id FROM builds b WHERE b.project_id = p.id AND b.status = 'success' ORDER BY b.id DESC LIMIT 1) AS success_build_id,
      (SELECT b.id FROM builds b WHERE b.project_id = p.id ORDER BY b.id DESC LIMIT 1) AS latest_build_id
     FROM projects p WHERE p.user_id = ? ORDER BY p.updated_at DESC, p.id DESC`,
    req.user.id
  );
  const projects = rows.map((p) => {
    const successBuild = p.success_build_id ? get('SELECT * FROM builds WHERE id = ?', p.success_build_id) : null;
    const latestBuild = p.latest_build_id ? get('SELECT * FROM builds WHERE id = ?', p.latest_build_id) : null;
    return {
      id: p.id, name: p.name, artifactName: p.artifact_name, mainClass: p.main_class,
      description: p.description, serverType: p.server_type, mcVersion: p.mc_version,
      status: p.status, aiSummary: p.ai_summary, lastError: p.last_error,
      createdAt: p.created_at, updatedAt: p.updated_at,
      filesCount: p.files_count, buildsCount: p.builds_count,
      active: hasActiveGeneration(p.id),
      latestBuild: serializeBuild(latestBuild),
      latestSuccess: serializeBuild(successBuild)
    };
  });
  res.json({ projects });
});

projectsRouter.post('/projects/generate', genLimiter, (req, res) => {
  const { description, serverType, mcVersion } = req.body || {};
  const desc = typeof description === 'string' ? description.trim() : '';
  if (desc.length < 10) return res.status(400).json({ error: 'Opisz plugin dokładniej (co najmniej 10 znaków).' });
  if (desc.length > 5000) return res.status(400).json({ error: 'Opis może mieć maksymalnie 5000 znaków.' });
  if (!SERVER_TYPES.includes(serverType)) return res.status(400).json({ error: 'Wybierz serwer: Paper, Purpur lub Spigot.' });
  if (!MC_VERSIONS.includes(mcVersion)) return res.status(400).json({ error: 'Wybierz obsługiwaną wersję Minecraft (1.16.5 – 1.21.11).' });
  if (!isAiConfigured()) return aiNotConfigured(res, new AiNotConfiguredError());
  const active = get("SELECT id FROM generations WHERE user_id = ? AND status IN ('queued','running') LIMIT 1", req.user.id);
  if (active) return res.status(409).json({ error: 'Masz już zadanie w toku. Poczekaj na jego zakończenie.', code: 'ACTIVE_JOB' });

  const ts = now();
  let ids;
  try {
    ids = (() => {
      const project = run(
        `INSERT INTO projects (user_id, name, artifact_name, main_class, description, server_type, mc_version, status, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, 'generating', ?, ?)`,
        req.user.id, 'Nowy plugin', 'NowyPlugin', desc, serverType, mcVersion, ts, ts
      );
      const projectId = project.lastInsertRowid;
      const build = run(
        `INSERT INTO builds (project_id, user_id, version_no, trigger_type, instruction, status, artifact_name, created_at)
         VALUES (?, ?, 1, 'generate', ?, 'queued', 'NowyPlugin', ?)`,
        projectId, req.user.id, desc, ts
      );
      const gen = run(
        `INSERT INTO generations (user_id, project_id, build_id, mode, prompt, server_type, mc_version, status, created_at)
         VALUES (?, ?, ?, 'create', ?, ?, ?, 'queued', ?)`,
        req.user.id, projectId, build.lastInsertRowid, desc, serverType, mcVersion, ts
      );
      return { projectId, buildId: build.lastInsertRowid, generationId: gen.lastInsertRowid };
    })();
  } catch (err) {
    console.error('[generate]', err);
    return res.status(500).json({ error: 'Nie udało się utworzyć zadania generowania.' });
  }
  logActivity({ userId: req.user.id, username: req.user.username, action: 'plugin.generate_requested', details: `Projekt #${ids.projectId}, ${serverType} ${mcVersion}, opis: ${desc.slice(0, 180)}`, ip: req.ip });
  enqueueGeneration(ids.generationId);
  res.status(202).json({ ...ids, queueSize: queueSize(), message: 'Zadanie przyjęte. AI generuje plugin, a Maven kompiluje JAR.' });
});

projectsRouter.post('/projects/:id/edit', genLimiter, (req, res) => {
  const project = getOwnedProject(req, res);
  if (!project) return;
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  if (instruction.length < 3) return res.status(400).json({ error: 'Napisz polecenie dla AI (co najmniej 3 znaki).' });
  if (instruction.length > 5000) return res.status(400).json({ error: 'Polecenie może mieć maksymalnie 5000 znaków.' });
  if (!isAiConfigured()) return aiNotConfigured(res, new AiNotConfiguredError());
  if (hasActiveGeneration(project.id)) return res.status(409).json({ error: 'Ten projekt jest już edytowany lub kompilowany. Poczekaj na zakończenie.', code: 'ACTIVE_JOB' });
  const filesCount = get('SELECT COUNT(*) AS c FROM project_files WHERE project_id = ?', project.id).c;
  if (filesCount === 0) return res.status(400).json({ error: 'Projekt nie ma jeszcze plików. Najpierw zakończ generowanie.' });

  let mode = FIX_RE.test(instruction) ? 'fix' : 'edit';
  if (mode === 'fix') {
    const latest = get('SELECT status FROM builds WHERE project_id = ? ORDER BY id DESC LIMIT 1', project.id);
    if (!latest || latest.status !== 'failed') {
      return res.status(400).json({ error: 'Ostatnia kompilacja tego projektu nie ma błędów. Opisz zmianę, którą mam wykonać.', code: 'NO_FAILED_BUILD' });
    }
  }
  const ts = now();
  const versionNo = (get('SELECT COALESCE(MAX(version_no), 0) AS v FROM builds WHERE project_id = ?', project.id).v) + 1;
  const build = run(
    `INSERT INTO builds (project_id, user_id, version_no, trigger_type, instruction, status, artifact_name, created_at)
     VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
    project.id, req.user.id, versionNo, mode === 'fix' ? 'fix' : 'edit', instruction, project.artifact_name, ts
  );
  const gen = run(
    `INSERT INTO generations (user_id, project_id, build_id, mode, prompt, server_type, mc_version, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
    req.user.id, project.id, build.lastInsertRowid, mode, instruction, project.server_type, project.mc_version, ts
  );
  run("UPDATE projects SET status = 'generating', last_error = NULL, updated_at = ? WHERE id = ?", ts, project.id);
  logActivity({ userId: req.user.id, username: req.user.username, action: mode === 'fix' ? 'plugin.fix_requested' : 'plugin.edit_requested', details: `Projekt #${project.id} ${project.name}, wersja ${versionNo}: ${instruction.slice(0, 180)}`, ip: req.ip });
  enqueueGeneration(gen.lastInsertRowid);
  res.status(202).json({ projectId: project.id, buildId: build.lastInsertRowid, generationId: gen.lastInsertRowid, mode, queueSize: queueSize(), message: 'Polecenie przyjęte. AI modyfikuje istniejący plugin.' });
});

projectsRouter.get('/projects/:id', (req, res) => {
  const project = getOwnedProject(req, res);
  if (!project) return;
  const files = all('SELECT id, path, content, updated_at FROM project_files WHERE project_id = ? ORDER BY path', project.id)
    .map((f) => ({ id: f.id, path: f.path, content: f.content, updatedAt: f.updated_at }));
  const builds = all('SELECT * FROM builds WHERE project_id = ? ORDER BY id DESC', project.id).map((b) => serializeBuild(b, { withLog: true }));
  const generations = all('SELECT * FROM generations WHERE project_id = ? ORDER BY id DESC', project.id).map(serializeGeneration);
  const successBuild = get("SELECT * FROM builds WHERE project_id = ? AND status = 'success' ORDER BY id DESC LIMIT 1", project.id);
  res.json({
    project: {
      id: project.id, name: project.name, artifactName: project.artifact_name, mainClass: project.main_class,
      description: project.description, serverType: project.server_type, mcVersion: project.mc_version,
      status: project.status, aiSummary: project.ai_summary, lastError: project.last_error,
      createdAt: project.created_at, updatedAt: project.updated_at,
      active: hasActiveGeneration(project.id)
    },
    files,
    builds,
    generations,
    latestSuccess: serializeBuild(successBuild),
    limits: { ...generatorLimits(), queueSize: queueSize() }
  });
});

projectsRouter.get('/projects/:id/status', (req, res) => {
  const project = getOwnedProject(req, res);
  if (!project) return;
  const activeGen = get("SELECT * FROM generations WHERE project_id = ? AND status IN ('queued','running') ORDER BY id DESC LIMIT 1", project.id);
  const latestBuild = get('SELECT * FROM builds WHERE project_id = ? ORDER BY id DESC LIMIT 1', project.id);
  const latestGen = get('SELECT * FROM generations WHERE project_id = ? ORDER BY id DESC LIMIT 1', project.id);
  const firstInQueue = activeGen ? get("SELECT id FROM generations WHERE status IN ('queued','running') ORDER BY id ASC LIMIT 1") : null;
  res.json({
    project: {
      id: project.id, name: project.name, artifactName: project.artifact_name, mainClass: project.main_class,
      status: project.status, aiSummary: project.ai_summary, lastError: project.last_error, updatedAt: project.updated_at
    },
    active: Boolean(activeGen),
    activeGeneration: activeGen ? { id: activeGen.id, mode: activeGen.mode, status: activeGen.status, createdAt: activeGen.created_at } : null,
    queuePosition: activeGen ? (firstInQueue && firstInQueue.id !== activeGen.id ? 2 : 1) : 0,
    latestBuild: latestBuild ? { id: latestBuild.id, versionNo: latestBuild.version_no, status: latestBuild.status, error: latestBuild.error, createdAt: latestBuild.created_at, finishedAt: latestBuild.finished_at, durationMs: latestBuild.duration_ms } : null,
    latestGeneration: latestGen ? { id: latestGen.id, status: latestGen.status, mode: latestGen.mode, summary: latestGen.summary, error: latestGen.error } : null,
    hasSuccessfulBuild: Boolean(get("SELECT id FROM builds WHERE project_id = ? AND status = 'success' LIMIT 1", project.id))
  });
});

projectsRouter.delete('/projects/:id', (req, res) => {
  const project = getOwnedProject(req, res);
  if (!project) return;
  if (hasActiveGeneration(project.id)) return res.status(409).json({ error: 'Nie można usunąć projektu, gdy trwa generowanie lub kompilacja.' });
  const builds = all('SELECT jar_path, zip_path FROM builds WHERE project_id = ?', project.id);
  run('DELETE FROM projects WHERE id = ? AND user_id = ?', project.id, req.user.id);
  for (const b of builds) {
    for (const f of [b.jar_path, b.zip_path]) {
      if (!f) continue;
      try { fs.rmSync(path.join(ARTIFACTS_DIR, path.basename(f)), { force: true }); } catch { /* ignore */ }
    }
  }
  logActivity({ userId: req.user.id, username: req.user.username, action: 'plugin.project_deleted', details: `Usunięto projekt #${project.id} ${project.name} wraz z plikami.`, ip: req.ip });
  res.json({ ok: true, message: `Projekt „${project.name}” został usunięty.` });
});

projectsRouter.get('/builds', (req, res) => {
  const rows = all(
    `SELECT b.*, p.name AS project_name, p.server_type, p.mc_version
     FROM builds b JOIN projects p ON p.id = b.project_id
     WHERE b.user_id = ? ORDER BY b.id DESC LIMIT 300`, req.user.id
  );
  res.json({
    builds: rows.map((b) => ({
      ...serializeBuild(b),
      projectName: b.project_name, serverType: b.server_type, mcVersion: b.mc_version
    }))
  });
});

projectsRouter.get('/generations', (req, res) => {
  const rows = all(
    `SELECT g.*, p.name AS project_name, p.artifact_name AS artifact_name
     FROM generations g JOIN projects p ON p.id = g.project_id
     WHERE g.user_id = ? ORDER BY g.id DESC LIMIT 300`, req.user.id
  );
  res.json({ generations: rows.map(serializeGeneration) });
});

function sendArtifact(req, res, kind) {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Nie znaleziono pliku.' });
  const build = get(
    `SELECT b.*, p.user_id FROM builds b JOIN projects p ON p.id = b.project_id WHERE b.id = ?`, id
  );
  if (!build || build.user_id !== req.user.id) return res.status(404).json({ error: 'Nie znaleziono pliku.' });
  if (build.status !== 'success') return res.status(409).json({ error: 'Ta kompilacja nie zakończyła się powodzeniem.' });
  const stored = kind === 'jar' ? build.jar_path : build.zip_path;
  if (!stored) return res.status(404).json({ error: 'Plik nie istnieje.' });
  const file = path.join(ARTIFACTS_DIR, path.basename(stored));
  if (!file.startsWith(ARTIFACTS_DIR + path.sep) || !fs.existsSync(file)) return res.status(404).json({ error: 'Plik nie istnieje na dysku.' });
  const base = build.artifact_name || 'Plugin';
  const downloadName = kind === 'jar'
    ? `${base}${build.version_no > 1 ? `-v${build.version_no}` : ''}.jar`
    : `${base}-v${build.version_no}-sources.zip`;
  res.setHeader('Cache-Control', 'private, no-store');
  res.download(file, downloadName, (err) => {
    if (err && !res.headersSent) res.status(500).end();
  });
}

projectsRouter.get('/builds/:id/download/jar', (req, res) => sendArtifact(req, res, 'jar'));
projectsRouter.get('/builds/:id/download/source', (req, res) => sendArtifact(req, res, 'source'));
