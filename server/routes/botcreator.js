import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { ARTIFACTS_DIR } from '../config.js';
import { requireAuth } from '../auth.js';
import { isAiConfigured, callAi } from '../services/ai.js';
import { createZipBuffer } from '../services/serverpack.js';

export const botCreatorRouter = Router();
botCreatorRouter.use(requireAuth);

const generateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Zbyt wiele żądań generowania bota. Odczekaj chwilę i spróbuj ponownie.', code: 'RATE_LIMITED' }
});

function safeFileName(name) {
  return String(name || 'bot').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'bot';
}

botCreatorRouter.post('/bot-creator/generate', generateLimiter, async (req, res) => {
  if (!isAiConfigured()) {
    return res.status(503).json({ error: 'AI nie jest skonfigurowane. Administrator musi dodać klucz API w panelu: Ustawienia AI.', code: 'AI_NOT_CONFIGURED' });
  }
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (description.length < 10) return res.status(400).json({ error: 'Opisz bota dokładniej (co najmniej 10 znaków).' });
  if (description.length > 3000) return res.status(400).json({ error: 'Opis może mieć maksymalnie 3000 znaków.' });
  const botName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 40) : '';

  const system = `Jesteś asystentem tworzącym projekty bota Discord (Node.js, discord.js v14). Na podstawie opisu użytkownika zwracasz WYŁĄCZNIE poprawny JSON (bez markdown, bez komentarzy) z plikami projektu.

Zwróć JSON o strukturze:
{
  "name": "nazwa bota (2-40 znaków, bez spacji, np. CytrusBot)",
  "description": "krótki opis bota (1-2 zdania)",
  "files": [
    { "path": "package.json", "content": "..." },
    { "path": "index.js", "content": "..." },
    { "path": ".env.example", "content": "..." },
    { "path": "README.md", "content": "..." },
    { "path": "commands/ping.js", "content": "..." }
  ]
}

Wymagania:
- Użyj discord.js v14 (npm package "discord.js": "^14.14.1").
- Struktura: index.js (uruchomienie klienta, ładowanie komend z folderu commands/ i eventów z events/), handlers dla interactionCreate (slash commands) i ready.
- Komendy jako slash commands (SlashCommandBuilder). Każdy plik w commands/ eksportuje { data, execute }.
- .env.example z DISCORD_TOKEN i CLIENT_ID (i ewentualnie GUILD_ID).
- README.md z instrukcją instalacji (npm install, ustawienie .env, node index.js) i opisem komend.
- Kod ma być gotowy do uruchomienia (bez placeholderów typu "TODO").
- Użyj tylko standardowych modułów Node (fs, path) + discord.js. Nie używaj TypeScript.
- Zwróć TYLKO JSON, bez żadnego dodatkowego tekstu. Maksymalnie 8 plików, każdy plik max ~200 linii.`;

  let aiResult;
  try {
    aiResult = await callAi(
      [
        { role: 'system', content: system },
        { role: 'user', content: `${botName ? `Nazwa bota: ${botName}\n` : ''}Opis: ${description}` }
      ],
      { temperature: 0.3, maxTokens: 8000, timeoutMs: 180000 }
    );
  } catch (err) {
    const status = err.code === 'AI_NOT_CONFIGURED' ? 503 : (Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 502);
    return res.status(status).json({ error: err.message || 'Błąd AI.', code: err.code || null });
  }

  let raw = aiResult.content.trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) { try { parsed = JSON.parse(match[0]); } catch { /* fall through */ } }
    if (!parsed) return res.status(502).json({ error: 'AI zwróciło niepoprawny format. Spróbuj ponownie.', code: 'AI_PARSE_ERROR' });
  }

  const name = safeFileName(parsed?.name || botName || 'CytrusBot');
  const desc = String(parsed?.description || description).slice(0, 300);
  const filesRaw = Array.isArray(parsed?.files) ? parsed.files : [];
  const files = [];
  for (const f of filesRaw) {
    if (!f || typeof f.path !== 'string' || typeof f.content !== 'string') continue;
    const p = String(f.path).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!p || p.includes('..')) continue;
    files.push({ path: p, content: f.content });
  }
  if (files.length === 0) return res.status(502).json({ error: 'AI nie zwróciło żadnych plików. Spróbuj ponownie.', code: 'AI_NO_FILES' });

  const zipFiles = files.map((f) => ({ path: f.path, content: Buffer.from(f.content, 'utf8'), size: Buffer.byteLength(f.content, 'utf8'), binary: false }));
  let zip;
  try { zip = await createZipBuffer(zipFiles); }
  catch (e) { return res.status(500).json({ error: 'Nie udało się zbudować archiwum ZIP.' }); }

  const token = crypto.randomBytes(8).toString('hex');
  const zipName = `bot-${token}.zip`;
  const zipPath = path.join(ARTIFACTS_DIR, zipName);
  fs.writeFileSync(zipPath, zip);

  res.status(201).json({
    name,
    description: desc,
    files: files.map((f) => f.path),
    downloadUrl: `/api/bot-creator/download/${zipName}`,
    aiModel: aiResult.model,
    message: 'Bot Discord wygenerowany przez AI jest gotowy do pobrania.'
  });
});

botCreatorRouter.get('/bot-creator/download/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!/^bot-[a-f0-9]{16}\.zip$/.test(file)) return res.status(404).json({ error: 'Nie znaleziono pliku.' });
  const filePath = path.join(ARTIFACTS_DIR, file);
  if (!filePath.startsWith(ARTIFACTS_DIR + path.sep) || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Plik nie istnieje.' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.download(filePath, `${file.replace('.zip', '')}.zip`, (err) => { if (err && !res.headersSent) res.status(500).end(); });
});

export default botCreatorRouter;
