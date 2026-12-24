import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { DIST_DIR, IS_PROD, MC_VERSIONS } from './config.js';
import { attachUser } from './auth.js';
import { authRouter, publicRouter } from './routes/auth.js';
import { accountRouter } from './routes/account.js';
import { projectsRouter } from './routes/projects.js';
import { serverBuilderRouter } from './routes/serverbuilder.js';
import { aiRouter } from './routes/ai.js';
import { botCreatorRouter } from './routes/botcreator.js';
import { adminRouter } from './routes/admin.js';
import { getToolchainInfo } from './services/maven.js';

const INDEX_FILE = path.join(DIST_DIR, 'index.html');

function originCheck(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let originHost;
  try { originHost = new URL(origin).host; } catch { return res.status(403).json({ error: 'Nieprawidłowe źródło żądania.' }); }
  const allowed = new Set();
  const addHost = (value) => {
    if (!value) return;
    const first = String(value).split(',')[0].trim().toLowerCase();
    if (first) allowed.add(first);
  };
  // Za reverse proxy (np. podglad Freebuff) Host moze byc wewnetrzny, a publiczny adres jest w X-Forwarded-Host.
  addHost(req.get('host'));
  addHost(req.get('x-forwarded-host'));
  addHost(req.hostname);
  if (process.env.APP_URL) {
    try { addHost(new URL(process.env.APP_URL).host); } catch { /* ignore */ }
  }
  for (const extra of String(process.env.ALLOWED_ORIGINS || '').split(',')) {
    if (extra.trim()) { try { addHost(new URL(extra.trim()).host); } catch { /* ignore */ } }
  }
  // Podglad w chmurze Freebuff dziala za proxy, ktore nie przekazuje publicznego Host/Origin.
  // Poza trybem produkcyjnym dopuszczamy origin podgladu; na produkcji ustaw APP_URL lub ALLOWED_ORIGINS.
  const isDevPreviewOrigin = !IS_PROD && /^pv-[a-z0-9-]+\.(freebuff\.site|e2b\.app)$/i.test(originHost);
  if (!allowed.has(originHost.toLowerCase()) && !isDevPreviewOrigin) {
    console.warn('[origin] Odrzucono żądanie.', { origin, host: req.get('host'), xfHost: req.get('x-forwarded-host'), hostname: req.hostname, forwarded: req.get('forwarded'), allowed: [...allowed] });
    return res.status(403).json({ error: 'Żądanie z niedozwolonego źródła.', code: 'BAD_ORIGIN' });
  }
  next();
}

function sendIndex(_req, res) {
  if (!fs.existsSync(INDEX_FILE)) {
    return res.status(503).type('text/plain; charset=utf-8').send('Frontend nie jest zbudowany. Uruchom: npm run build, a potem npm start.');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(INDEX_FILE);
}

function errorPage(title, message, link = '/') {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — CytrusCode</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07060b;color:#f5f3ff;font-family:system-ui,sans-serif;padding:24px}.box{max-width:520px;background:#11101a;border:1px solid #2a2540;border-radius:20px;padding:32px;box-shadow:0 24px 80px rgba(0,0,0,.5)}h1{margin:0 0 12px;font-size:26px;background:linear-gradient(90deg,#a78bfa,#fb923c);-webkit-background-clip:text;color:transparent}p{color:#b8b3cc;line-height:1.6;margin:0 0 22px}a{display:inline-block;padding:11px 18px;border-radius:10px;background:linear-gradient(135deg,#7c3aed,#f97316);color:#fff;text-decoration:none;font-weight:600}</style></head>
<body><div class="box"><h1>${title}</h1><p>${message}</p><a href="${link}">Wróć</a></div></body></html>`;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: null
      }
    },
    crossOriginEmbedderPolicy: false,
    hsts: IS_PROD ? undefined : false
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(attachUser);

  // API
  app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 400) {
        console.warn(`[api] ${req.method} ${req.originalUrl} -> ${res.statusCode}`, {
          origin: req.get('origin'), host: req.get('host'), ip: req.ip, user: req.user?.username || null
        });
      }
    });
    next();
  });
  app.use('/api', originCheck);
  app.get('/api/health', (_req, res) => {
    const tools = getToolchainInfo();
    res.json({
      ok: true,
      time: new Date().toISOString(),
      versions: { min: MC_VERSIONS[0], max: MC_VERSIONS[MC_VERSIONS.length - 1] },
      toolchain: { javaFound: tools.javaFound, mavenFound: tools.mavenFound }
    });
  });
  app.use('/api/public', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', serverBuilderRouter);
  app.use('/api', aiRouter);
  app.use('/api', botCreatorRouter);
  app.use('/api', projectsRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Nie znaleziono zasobu API.' }));

  // Frontend: tylko trzy glowne sciezki: /, /login, /admin
  const assetsDir = path.join(DIST_DIR, 'assets');
  app.use('/assets', express.static(assetsDir, { index: false, fallthrough: false, maxAge: '1y', immutable: true }));
  app.get('/favicon.svg', (_req, res) => {
    const fav = path.join(DIST_DIR, 'favicon.svg');
    if (fs.existsSync(fav)) return res.sendFile(fav);
    res.status(404).end();
  });
  app.get('/', sendIndex);
  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(req.user.role === 'admin' ? '/admin' : '/');
    sendIndex(req, res);
  });
  app.get('/admin', (req, res) => {
    if (!req.user) return res.redirect('/login');
    if (req.user.role !== 'admin') {
      return res.status(403).type('html').send(errorPage('Brak dostępu', 'Panel administratora jest dostępny tylko dla kont z rolą administratora. Twoje konto nie ma takich uprawnień.', '/'));
    }
    sendIndex(req, res);
  });
  app.use((req, res) => {
    if (req.method === 'GET' && req.accepts('html')) {
      return res.status(404).type('html').send(errorPage('Nie znaleziono strony', 'Ta strona nie istnieje. Aplikacja ma tylko trzy widoki: główny, logowanie i panel administratora.', '/'));
    }
    res.status(404).json({ error: 'Nie znaleziono.' });
  });

  // Error handler
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Nieprawidłowe dane JSON w żądaniu.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Żądanie jest zbyt duże.' });
    console.error('[error]', err);
    res.status(500).json({ error: 'Wystąpił nieoczekiwany błąd serwera.' });
  });

  return app;
}
