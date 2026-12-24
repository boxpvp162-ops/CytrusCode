import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
export const DB_PATH = path.join(DATA_DIR, 'cytruscode.sqlite');
export const ARTIFACTS_DIR = path.join(DATA_DIR, 'artifacts');
export const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
export const SECRET_PATH = path.join(DATA_DIR, '.app_secret');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');

for (const dir of [DATA_DIR, ARTIFACTS_DIR, WORKSPACES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const PORT = Number(process.env.PORT || 3000);
export const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
export const IS_PROD = process.env.NODE_ENV === 'production';

/** Wersje Minecraft obslugiwane przez generator (1.16.5 - 1.21.11). */
export const MC_VERSIONS = [
  '1.16.5', '1.17', '1.17.1', '1.18', '1.18.1', '1.18.2',
  '1.19', '1.19.1', '1.19.2', '1.19.3', '1.19.4',
  '1.20', '1.20.1', '1.20.2', '1.20.3', '1.20.4', '1.20.5', '1.20.6',
  '1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.4', '1.21.5', '1.21.6',
  '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11'
];
export const SERVER_TYPES = ['Paper', 'Purpur', 'Spigot'];
export const RANKS = ['Brak', 'VIP', 'SVIP', 'PRO'];
export const AI_PROVIDERS = ['openai', 'anthropic'];

export function javaVersionFor(mcVersion) {
  const [maj, min] = mcVersion.split('.').map(Number);
  if (maj > 1 || (maj === 1 && min > 21)) return 21;
  if (min >= 20 && mcVersion !== '1.20') return 21;
  if (min >= 18) return 17;
  if (min === 17) return 16;
  return 8;
}

export function apiVersionFor(mcVersion) {
  const [maj, min] = mcVersion.split('.').map(Number);
  return `${maj}.${min}`;
}
