import fs from 'node:fs';
import { createApp } from './app.js';
import { PORT, WORKSPACES_DIR } from './config.js';
import { cleanupSessions, seedAdminFromEnv } from './auth.js';
import { getSetting } from './db.js';
import { isAiConfigured, getAiConfig } from './services/ai.js';
import { recoverInterruptedJobs } from './services/generator.js';
import { getToolchainInfo } from './services/maven.js';

// Porzadki po restarcie: zadne zadanie nie dziala przed startem serwera.
try {
  for (const entry of fs.readdirSync(WORKSPACES_DIR)) {
    fs.rmSync(`${WORKSPACES_DIR}/${entry}`, { recursive: true, force: true });
  }
} catch { /* ignore */ }
recoverInterruptedJobs();
cleanupSessions();
seedAdminFromEnv();

const app = createApp();
const server = app.listen(PORT, '0.0.0.0', () => {
  const tools = getToolchainInfo();
  const ai = getAiConfig();
  console.log(`[CytrusCode] Serwer działa: http://localhost:${PORT}`);
  console.log(`[CytrusCode] Aplikacja: ${getSetting('app_name')} | Rejestracja: ${getSetting('app_registration_enabled') ? 'włączona' : 'wyłączona'}`);
  console.log(`[CytrusCode] AI: ${isAiConfigured() ? `skonfigurowane (${ai.provider}, ${ai.model})` : 'NIESKONFIGUROWANE — dodaj klucz API i model w /admin → Ustawienia AI'}`);
  console.log(`[CytrusCode] Narzędzia: Java=${tools.javaFound ? tools.javaBin : 'BRAK'} | Maven=${tools.mavenFound ? tools.mavenBin : 'BRAK'}`);
});

const timer = setInterval(() => {
  try { cleanupSessions(); } catch (err) { console.error('[sessions]', err.message); }
}, 60 * 60 * 1000);
timer.unref();

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
