import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../auth.js';
import { isAiConfigured, AiNotConfiguredError, callAi } from '../services/ai.js';
import { logActivity } from '../db.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Zbyt wiele wiadomości. Odczekaj chwilę i spróbuj ponownie.', code: 'RATE_LIMITED' }
});

const SYSTEM_PROMPT = `Jesteś pomocnikiem administratora serwera Minecraft. Pomagasz użytkownikom aplikacji CytrusCode Plugin AI.

Zakres pomocy:
- Konfiguracja serwerów Minecraft (Paper, Purpur, Spigot) w wersjach 1.16.5–1.21.11.
- Konfiguracja pluginów (server.properties, bukkit.yml, paper.yml, spigot.yml, plugin.yml, config.yml).
- Rozwiązywanie błędów z logów serwera i konsoli.
- Optymalizacja wydajności (view-distance, simulation-distance, entity activation, garbage collector).
- Uprawnienia (LuckPerms), rangi, grupy, konteksty.
- Instalacja i aktualizacja pluginów, zależności, wersje Java (JDK 17/21).
- Konfiguracja proxy (Velocity, BungeeCord) i sieci.
- Bezpieczeństwo serwera, kopie zapasowe, migracja.

Zasady odpowiedzi:
- Odpowiadaj po polsku, zwięźle i konkretnie.
- Używaj bloków kodu (markdown) dla konfiguracji i komend.
- Jeśli pytanie wykracza poza serwer Minecraft / pluginy / aplikację, uprzejmie odmów i skieruj na właściwy temat.
- Nie wymyślaj nieistniejących pluginów ani flag; jeśli nie jesteś pewien, powiedz to wprost.
- Sugeruj testowanie zmian na kopii serwera przed wdrożeniem na produkcję.`;

aiRouter.post('/ai/chat', chatLimiter, async (req, res) => {
  if (!isAiConfigured()) {
    return res.status(503).json({ error: 'AI nie jest skonfigurowane. Administrator musi dodać klucz API w panelu: Ustawienia AI.', code: 'AI_NOT_CONFIGURED' });
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: 'Napisz wiadomość.' });
  if (message.length > 4000) return res.status(400).json({ error: 'Wiadomość może mieć maksymalnie 4000 znaków.' });

  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const safeHistory = history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-20)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }));

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...safeHistory,
    { role: 'user', content: message }
  ];

  try {
    const result = await callAi(messages, { temperature: 0.4, maxTokens: 2000 });
    logActivity({ userId: req.user.id, username: req.user.username, action: 'ai.chat', details: `Pytanie: ${message.slice(0, 120)}`, ip: req.ip });
    res.json({ reply: result.content, model: result.model });
  } catch (err) {
    const status = err.code === 'AI_NOT_CONFIGURED' ? 503 : (Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 502);
    res.status(status).json({ error: err.message || 'Błąd AI.', code: err.code || null });
  }
});
