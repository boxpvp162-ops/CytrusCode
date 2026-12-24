import { MC_VERSIONS } from '../config.js';

const MODRINTH_SLUGS = {
  luckperms: 'luckperms',
  essentialsx: 'essentialsx',
  vault: 'vaultunlocked',
  worldedit: 'worldedit',
  worldguard: 'worldguard',
  placeholderapi: 'placeholderapi',
  tab: 'tab-was-taken',
  viaversion: 'viaversion',
  chunky: 'chunky',
  coreprotect: 'coreprotect'
};

const USER_AGENT = 'CytrusCode/1.0 (contact@cytruscode.local)';

/** Pobiera JSON z URL z timeoutem. */
async function fetchJson(url, timeoutMs = 30000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Pobiera binarny plik z URL z timeoutem. */
async function fetchBinary(url, timeoutMs = 120000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow'
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error(`Plik zbyt mały (${buf.length} B): ${url}`);
  return buf;
}

/** Zwraca URL do pobrania server.jar dla danego silnika i wersji MC. */
export async function getServerJarUrl(serverType, mcVersion) {
  if (serverType === 'Paper') {
    const builds = await fetchJson(
      `https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(mcVersion)}/builds?channel=STABLE&limit=1`
    );
    if (!Array.isArray(builds) || !builds.length) throw new Error(`Brak stabilnego buildu Paper dla ${mcVersion}.`);
    const url = builds[0]?.downloads?.['server:default']?.url;
    if (!url) throw new Error('Brak URL pobierania Paper.');
    return url;
  }
  if (serverType === 'Purpur') {
    // endpoint przekierowuje bezposrednio do jar
    return `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(mcVersion)}/latest/download`;
  }
  // Spigot nie ma bezposredniego pobierania
  return null;
}

/** Pobiera server.jar jako Buffer. Zwraca null jeśli niedostępny (np. Spigot). */
export async function downloadServerJar(serverType, mcVersion) {
  const url = await getServerJarUrl(serverType, mcVersion);
  if (!url) return null;
  return fetchBinary(url, 300000);
}

/** Zwraca { url, filename } dla pluginu z Modrinth, lub null. */
export async function getPluginJarInfo(pluginId, mcVersion) {
  const slug = MODRINTH_SLUGS[pluginId];
  if (!slug) return null;
  try {
    const versions = await fetchJson(
      `https://api.modrinth.com/v2/project/${slug}/version?loaders=%5B%22paper%22%2C%22spigot%22%2C%22bukkit%22%5D&game_versions=%5B%22${encodeURIComponent(mcVersion)}%22%5D`
    );
    if (!Array.isArray(versions) || !versions.length) return null;
    const v = versions[0];
    const f = (v.files || []).find((x) => x.primary) || (v.files || [])[0];
    if (!f?.url) return null;
    return { url: f.url, filename: f.filename || `${pluginId}.jar` };
  } catch {
    return null;
  }
}

/** Pobiera plugin JAR. Zwraca { buffer, filename } lub null. */
export async function downloadPluginJar(pluginId, mcVersion) {
  const info = await getPluginJarInfo(pluginId, mcVersion);
  if (!info) return null;
  try {
    const buffer = await fetchBinary(info.url, 120000);
    return { buffer, filename: info.filename };
  } catch {
    return null;
  }
}