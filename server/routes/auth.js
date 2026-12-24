import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { get, run, now, publicUser, getSetting, logActivity, getSettings } from '../db.js';
import {
  hashPassword, verifyPassword, validatePassword, validateUsername, validateEmail,
  createSession, clearSession, logLoginFailure
} from '../auth.js';
import { MC_VERSIONS, SERVER_TYPES, AI_PROVIDERS } from '../config.js';
import { isAiConfigured, getAiConfig } from '../services/ai.js';
import { generatorLimits } from '../services/generator.js';
import { getToolchainInfo } from '../services/maven.js';

export const publicConfig = () => {
  const ai = getAiConfig();
  const limits = generatorLimits();
  return {
    app: {
      name: getSetting('app_name'),
      tagline: getSetting('app_tagline'),
      registrationEnabled: Boolean(getSetting('app_registration_enabled')),
      supportEmail: getSetting('app_support_email') || '',
      footerText: getSetting('app_footer_text') || ''
    },
    ai: {
      configured: isAiConfigured(),
      provider: ai.provider,
      model: ai.model || null,
      reason: !ai.hasStoredKey ? 'Brak klucza API.' : (!ai.apiKey ? 'Nie można odszyfrować klucza API (zmieniono APP_SECRET?).' : (!ai.model ? 'Brak nazwy modelu.' : null))
    },
    defaults: {
      serverType: SERVER_TYPES.includes(getSetting('gen_default_server')) ? getSetting('gen_default_server') : 'Paper',
      mcVersion: MC_VERSIONS.includes(getSetting('gen_default_version')) ? getSetting('gen_default_version') : '1.21.4',
      maxFixAttempts: limits.maxFixAttempts
    },
    options: { serverTypes: SERVER_TYPES, mcVersions: MC_VERSIONS, aiProviders: AI_PROVIDERS },
    toolchain: getToolchainInfo(),
    firstRun: get('SELECT COUNT(*) AS c FROM users').c === 0,
    hasAdmin: Boolean(get('SELECT id FROM users WHERE role = ? LIMIT 1', 'admin'))
  };
};

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Zbyt wiele prób. Odczekaj 15 minut i spróbuj ponownie.', code: 'RATE_LIMITED' }
});

authRouter.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Brak aktywnej sesji.', code: 'UNAUTHENTICATED' });
  res.json({ user: req.user });
});

authRouter.post('/register', authLimiter, (req, res) => {
  if (!getSetting('app_registration_enabled')) {
    return res.status(403).json({ error: 'Rejestracja nowych kont jest wyłączona.', code: 'REGISTRATION_DISABLED' });
  }
  const { username, email, password } = req.body || {};
  const u = typeof username === 'string' ? username.trim() : '';
  const e = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const uErr = validateUsername(u);
  if (uErr) return res.status(400).json({ error: uErr });
  const eErr = validateEmail(e);
  if (eErr) return res.status(400).json({ error: eErr });
  const pErr = validatePassword(password);
  if (pErr) return res.status(400).json({ error: pErr });

  const existing = get('SELECT id FROM users WHERE username = ? OR email = ?', u, e);
  if (existing) return res.status(409).json({ error: 'Użytkownik o takiej nazwie lub e-mailu już istnieje.' });

  const totalUsers = get('SELECT COUNT(*) AS c FROM users').c;
  const isFirst = totalUsers === 0;
  const role = isFirst ? 'admin' : 'user';
  const rank = isFirst ? 'PRO' : 'Brak';
  const ts = now();
  let result;
  try {
    result = run(
      'INSERT INTO users (username, email, password_hash, role, status, rank, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      u, e, hashPassword(password), role, 'active', rank, ts, ts
    );
  } catch (err) {
    if (/UNIQUE/i.test(String(err.message))) return res.status(409).json({ error: 'Użytkownik o takiej nazwie lub e-mailu już istnieje.' });
    throw err;
  }
  const userId = result.lastInsertRowid;
  createSession(userId, req, res);
  run('UPDATE users SET last_login_at = ? WHERE id = ?', ts, userId);
  logActivity({ userId, username: u, action: 'auth.register', details: isFirst ? 'Rejestracja pierwszego konta — nadano rolę administratora.' : 'Rejestracja nowego konta użytkownika.', ip: req.ip });
  const row = get('SELECT * FROM users WHERE id = ?', userId);
  res.status(201).json({
    user: publicUser(row),
    firstAdmin: isFirst,
    message: isFirst ? 'Konto utworzone. Jako pierwsze konto otrzymujesz uprawnienia administratora.' : 'Konto utworzone. Miłej pracy!'
  });
});

authRouter.post('/login', authLimiter, (req, res) => {
  const { identifier, password } = req.body || {};
  const id = typeof identifier === 'string' ? identifier.trim() : '';
  if (!id || typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Podaj login (lub e-mail) i hasło.' });
  }
  const row = get('SELECT * FROM users WHERE username = ? OR email = ?', id, id.toLowerCase());
  if (!row || !verifyPassword(password, row.password_hash)) {
    logLoginFailure(req, id, 'Nieprawidłowy login lub hasło.');
    return res.status(401).json({ error: 'Nieprawidłowy login lub hasło.', code: 'BAD_CREDENTIALS' });
  }
  if (row.status === 'blocked') {
    logLoginFailure(req, id, 'Próba logowania na zablokowane konto.');
    return res.status(403).json({ error: 'To konto zostało zablokowane. Skontaktuj się z administratorem.', code: 'ACCOUNT_BLOCKED' });
  }
  const ts = now();
  run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', ts, ts, row.id);
  createSession(row.id, req, res);
  logActivity({ userId: row.id, username: row.username, action: 'auth.login', details: 'Poprawne logowanie.', ip: req.ip });
  const fresh = get('SELECT * FROM users WHERE id = ?', row.id);
  res.json({ user: publicUser(fresh), message: `Witaj ponownie, ${row.username}!` });
});

authRouter.post('/logout', (req, res) => {
  clearSession(req, res);
  if (req.user) logActivity({ userId: req.user.id, username: req.user.username, action: 'auth.logout', details: 'Wylogowanie.', ip: req.ip });
  res.json({ ok: true });
});

export const publicRouter = Router();
publicRouter.get('/config', (_req, res) => {
  res.json(publicConfig());
});
