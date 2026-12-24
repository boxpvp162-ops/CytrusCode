import bcrypt from 'bcryptjs';
import { SESSION_DAYS } from './config.js';
import { get, run, now, publicUser, logActivity } from './db.js';
import { randomToken, sha256 } from './crypto.js';

export const SESSION_COOKIE = 'cytrus_session';
export const BCRYPT_ROUNDS = 12;

export function hashPassword(password) {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}
export function verifyPassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

export function validatePassword(password) {
  if (typeof password !== 'string') return 'Hasło jest wymagane.';
  if (password.length < 8) return 'Hasło musi mieć co najmniej 8 znaków.';
  if (password.length > 72) return 'Hasło może mieć maksymalnie 72 znaki.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Hasło musi zawierać literę i cyfrę.';
  return null;
}
export function validateUsername(username) {
  if (typeof username !== 'string') return 'Nazwa użytkownika jest wymagana.';
  if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username)) return 'Nazwa użytkownika musi mieć 3-24 znaki (litery, cyfry, . _ -).';
  return null;
}
export function validateEmail(email) {
  if (typeof email !== 'string' || email.length > 254) return 'Podaj poprawny adres e-mail.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Podaj poprawny adres e-mail.';
  return null;
}

function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || process.env.COOKIE_SECURE === 'true',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/'
  };
}

export function createSession(userId, req, res) {
  const token = randomToken(32);
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    sha256(token), userId, created.toISOString(), expires.toISOString(),
    String(req.ip || '').slice(0, 100), String(req.get('user-agent') || '').slice(0, 300)
  );
  res.cookie(SESSION_COOKIE, token, cookieOptions(req));
}

export function clearSession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function cleanupSessions() {
  run('DELETE FROM sessions WHERE expires_at <= ?', now());
}

function findSessionUser(req) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const row = get(
    `SELECT u.*, s.token_hash AS session_token_hash, s.expires_at AS session_expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`, sha256(token)
  );
  if (!row) return null;
  if (row.session_expires_at <= now()) {
    run('DELETE FROM sessions WHERE token_hash = ?', row.session_token_hash);
    return null;
  }
  return row;
}

export function attachUser(req, _res, next) {
  const row = findSessionUser(req);
  if (row && row.status === 'active') {
    req.user = publicUser(row);
    req.sessionTokenHash = row.session_token_hash;
  }
  next();
}

export function requireAuth(req, res, next) {
  const row = findSessionUser(req);
  if (!row) return res.status(401).json({ error: 'Wymagane zalogowanie.', code: 'UNAUTHENTICATED' });
  if (row.status === 'blocked') {
    clearSession(req, res);
    return res.status(403).json({ error: 'Konto zostało zablokowane.', code: 'ACCOUNT_BLOCKED' });
  }
  req.user = publicUser(row);
  req.sessionTokenHash = row.session_token_hash;
  next();
}

export function requireAdmin(req, res, next) {
  return requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Brak uprawnień administratora.', code: 'FORBIDDEN' });
    }
    next();
  });
}

export function seedAdminFromEnv() {
  const username = process.env.ADMIN_USERNAME;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !email || !password) return;
  const existing = get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existing) return;
  const conflict = get('SELECT id FROM users WHERE username = ? OR email = ?', username, email);
  if (conflict) return;
  const passErr = validatePassword(password);
  if (passErr) {
    console.warn(`[seed] Nie utworzono administratora: ${passErr}`);
    return;
  }
  const ts = now();
  run(
    'INSERT INTO users (username, email, password_hash, role, status, rank, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    username, email.toLowerCase(), hashPassword(password), 'admin', 'active', 'PRO', ts, ts
  );
  logActivity({ action: 'admin.seed', username, details: 'Utworzono konto administratora z konfiguracji środowiska.' });
  console.log(`[seed] Utworzono administratora: ${username}`);
}

export function logLoginFailure(req, username, reason) {
  logActivity({
    action: 'auth.login_failed', username: String(username || '').slice(0, 60),
    details: reason, ip: req.ip
  });
}
