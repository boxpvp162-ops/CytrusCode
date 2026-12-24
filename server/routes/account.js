import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ARTIFACTS_DIR } from '../config.js';
import { get, all, run, now, publicUser, getSettings, logActivity } from '../db.js';
import {
  requireAuth, hashPassword, verifyPassword, validatePassword, validateUsername, validateEmail, clearSession
} from '../auth.js';

export const accountRouter = Router();
accountRouter.use(requireAuth);

function accountOverview(userId) {
  const stats = {
    projects: get('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?', userId).c,
    readyProjects: get("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND status = 'ready'", userId).c,
    generations: get('SELECT COUNT(*) AS c FROM generations WHERE user_id = ?', userId).c,
    successfulBuilds: get("SELECT COUNT(*) AS c FROM builds WHERE user_id = ? AND status = 'success'", userId).c,
    failedBuilds: get("SELECT COUNT(*) AS c FROM builds WHERE user_id = ? AND status = 'failed'", userId).c,
    jarBytes: get("SELECT COALESCE(SUM(jar_size), 0) AS s FROM builds WHERE user_id = ? AND status = 'success'", userId).s
  };
  const cfg = getSettings(['app_name', 'app_tagline', 'app_registration_enabled', 'app_support_email', 'app_footer_text']);
  return {
    stats,
    activity: all('SELECT id, action, details, ip, created_at FROM activity_logs WHERE user_id = ? ORDER BY id DESC LIMIT 15', userId),
    app: {
      name: cfg.app_name,
      tagline: cfg.app_tagline,
      registrationEnabled: Boolean(cfg.app_registration_enabled),
      supportEmail: cfg.app_support_email || '',
      footerText: cfg.app_footer_text || ''
    }
  };
}

accountRouter.get('/', (req, res) => {
  res.json({ user: req.user, ...accountOverview(req.user.id) });
});

accountRouter.patch('/profile', (req, res) => {
  const { username, email } = req.body || {};
  const u = typeof username === 'string' ? username.trim() : req.user.username;
  const e = typeof email === 'string' ? email.trim().toLowerCase() : req.user.email;
  const uErr = validateUsername(u);
  if (uErr) return res.status(400).json({ error: uErr });
  const eErr = validateEmail(e);
  if (eErr) return res.status(400).json({ error: eErr });
  const conflict = get('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?', u, e, req.user.id);
  if (conflict) return res.status(409).json({ error: 'Ta nazwa użytkownika lub e-mail należy do innego konta.' });
  run('UPDATE users SET username = ?, email = ?, updated_at = ? WHERE id = ?', u, e, now(), req.user.id);
  logActivity({ userId: req.user.id, username: u, action: 'account.profile_update', details: `Zmieniono dane profilu (login: ${req.user.username} → ${u}).`, ip: req.ip });
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id = ?', req.user.id)), message: 'Dane profilu zostały zapisane.' });
});

accountRouter.post('/password', (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const row = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!row || !verifyPassword(String(currentPassword || ''), row.password_hash)) {
    return res.status(400).json({ error: 'Aktualne hasło jest nieprawidłowe.' });
  }
  const pErr = validatePassword(newPassword);
  if (pErr) return res.status(400).json({ error: pErr });
  if (verifyPassword(newPassword, row.password_hash)) return res.status(400).json({ error: 'Nowe hasło musi różnić się od aktualnego.' });
  run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashPassword(newPassword), now(), req.user.id);
  const removed = run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', req.user.id, req.sessionTokenHash).changes;
  logActivity({ userId: req.user.id, username: req.user.username, action: 'account.password_change', details: 'Zmiana hasła. Wylogowano inne sesje: ' + removed + '.', ip: req.ip });
  res.json({ message: 'Hasło zostało zmienione. Pozostałe sesje zostały wylogowane.', revokedSessions: removed });
});

accountRouter.post('/logout-others', (req, res) => {
  const removed = run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', req.user.id, req.sessionTokenHash).changes;
  logActivity({ userId: req.user.id, username: req.user.username, action: 'account.logout_others', details: `Wylogowano inne sesje: ${removed}.`, ip: req.ip });
  res.json({ message: `Wylogowano inne sesje: ${removed}.`, revokedSessions: removed });
});

accountRouter.delete('/', (req, res) => {
  const { password } = req.body || {};
  const row = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!row || !verifyPassword(String(password || ''), row.password_hash)) {
    return res.status(400).json({ error: 'Hasło jest nieprawidłowe. Konto nie zostało usunięte.' });
  }
  if (row.role === 'admin') {
    const admins = get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'").c;
    if (admins <= 1) return res.status(400).json({ error: 'Nie możesz usunąć ostatniego aktywnego administratora.' });
  }
  const builds = all('SELECT jar_path, zip_path FROM builds WHERE user_id = ?', req.user.id);
  const username = row.username;
  run('DELETE FROM users WHERE id = ?', req.user.id);
  for (const b of builds) {
    for (const f of [b.jar_path, b.zip_path]) {
      if (!f) continue;
      try { fs.rmSync(path.join(ARTIFACTS_DIR, path.basename(f)), { force: true }); } catch { /* ignore */ }
    }
  }
  clearSession(req, res);
  logActivity({ username, action: 'account.delete', details: 'Użytkownik usunął własne konto wraz z projektami i plikami.', ip: req.ip });
  res.json({ ok: true, message: 'Konto zostało usunięte.' });
});
