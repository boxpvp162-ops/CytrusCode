import archiver from 'archiver';
import YAML from 'yaml';
import { MC_VERSIONS, SERVER_TYPES, javaVersionFor } from '../config.js';

export class PackError extends Error {
  constructor(message, code = 'PACK_ERROR') {
    super(message);
    this.name = 'PackError';
    this.code = code;
  }
}

/** Tryby serwera z domyslnym zestawem pluginow (mozna go zmienic w kreatorze). */
export const PACK_MODES = [
  {
    id: 'survival',
    label: 'Survival',
    description: 'Klasyczne przetrwanie: ochrona terenu, ekonomia, edycja mapy.',
    plugins: ['luckperms', 'essentialsx', 'vault', 'worldedit', 'worldguard', 'placeholderapi', 'coreprotect']
  },
  {
    id: 'skyblock',
    label: 'SkyBlock',
    description: 'Wyspy, ekonomia i pregeneracja chunkow.',
    plugins: ['luckperms', 'essentialsx', 'vault', 'placeholderapi', 'chunky']
  },
  {
    id: 'pvp',
    label: 'PvP / KitPvP',
    description: 'Areny, kity, ochrona spawnu i ekonomia.',
    plugins: ['luckperms', 'essentialsx', 'vault', 'worldedit', 'worldguard', 'placeholderapi']
  },
  {
    id: 'oneblock',
    label: 'OneBlock',
    description: 'Jeden blok, wspolna wyspa i spokojne przetrwanie.',
    plugins: ['luckperms', 'essentialsx', 'vault', 'placeholderapi', 'chunky']
  }
];

/** Katalog pluginow z oficjalnymi stronami pobierania. */
export const PACK_PLUGINS = [
  { id: 'luckperms', name: 'LuckPerms', description: 'Uprawnienia, rangi i prefixy.', url: 'https://luckperms.net/download' },
  { id: 'essentialsx', name: 'EssentialsX', description: 'Komendy, domy, kity i wiadomosci.', url: 'https://essentialsx.net/downloads.html' },
  { id: 'vault', name: 'Vault', description: 'Wspolny API ekonomii i uprawnien.', url: 'https://www.spigotmc.org/resources/vault.34315/' },
  { id: 'worldedit', name: 'WorldEdit', description: 'Szybka edycja i kopiowanie budowli.', url: 'https://enginehub.org/worldedit' },
  { id: 'worldguard', name: 'WorldGuard', description: 'Ochrona terenu i flagi regionow.', url: 'https://enginehub.org/worldguard' },
  { id: 'placeholderapi', name: 'PlaceholderAPI', description: 'Placeholdery w czacie, tablicy i GUI.', url: 'https://www.spigotmc.org/resources/placeholderapi.6245/' },
  { id: 'tab', name: 'TAB', description: 'Tablica graczy, prefixy i naglowki.', url: 'https://www.spigotmc.org/resources/tab.57806/' },
  { id: 'viaversion', name: 'ViaVersion', description: 'Polaczenia z nowszych wersji klienta.', url: 'https://viaversion.com/' },
  { id: 'chunky', name: 'Chunky', description: 'Pregeneracja chunkow bez lagow.', url: 'https://www.spigotmc.org/resources/chunky.81534/' },
  { id: 'coreprotect', name: 'CoreProtect', description: 'Log zmian i przywracanie budowli.', url: 'https://www.spigotmc.org/resources/coreprotect.8631/' }
];

export const RANK_KEYS = ['vip', 'svip', 'pro'];
const RANK_DEFAULTS = { vip: '&6[VIP]', svip: '&d[SVIP]', pro: '&c[PRO]' };
const DIFFICULTIES = ['peaceful', 'easy', 'normal', 'hard'];
const PLUGIN_IDS = new Set(PACK_PLUGINS.map((p) => p.id));
const MODE_IDS = new Set(PACK_MODES.map((m) => m.id));

const AIKAR_FLAGS = [
  '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200',
  '-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+AlwaysPreTouch',
  '-XX:G1NewSizePercent=30', '-XX:G1MaxNewSizePercent=40', '-XX:G1HeapRegionSize=8M',
  '-XX:G1ReservePercent=20', '-XX:G1HeapWastePercent=5', '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=15', '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5', '-XX:SurvivorRatio=32',
  '-XX:+PerfDisableSharedMem', '-XX:MaxTenuringThreshold=1'
];

export const DEFAULT_MOTD = '&6&lCytrus&r &fSerwer\n&7Zbuduj swoja przygode z CytrusCode';

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/\r/g, '').trim().slice(0, max);
}

/** Waliduje i uzupelnia opcje paczki serwera. Rzuca PackError przy blednych danych. */
export function normalizePackOptions(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const name = cleanText(src.name, 40) || 'CytrusPack';
  if (name.length < 2) throw new PackError('Nazwa paczki musi miec co najmniej 2 znaki.');
  if (!SERVER_TYPES.includes(src.serverType)) throw new PackError('Wybierz serwer: Paper, Purpur lub Spigot.');
  if (!MC_VERSIONS.includes(src.mcVersion)) throw new PackError('Wybierz obslugiwana wersje Minecraft (1.16.5 - 1.21.11).');
  const mode = MODE_IDS.has(src.mode) ? src.mode : 'survival';
  let motd = cleanText(src.motd, 120);
  if (motd.split('\n').length > 2) motd = motd.split('\n').slice(0, 2).join('\n');
  if (!motd) motd = DEFAULT_MOTD;

  const plugins = Array.isArray(src.plugins)
    ? [...new Set(src.plugins.map(String).filter((id) => PLUGIN_IDS.has(id)))]
    : [];

  const projectIds = Array.isArray(src.projectIds)
    ? [...new Set(src.projectIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30)
    : [];

  const rawRanks = src.ranks && typeof src.ranks === 'object' ? src.ranks : {};
  const ranks = { enabled: rawRanks.enabled !== false };
  for (const key of RANK_KEYS) {
    const value = cleanText(rawRanks[key], 24);
    ranks[key] = value || RANK_DEFAULTS[key];
  }

  return {
    name,
    serverType: src.serverType,
    mcVersion: src.mcVersion,
    mode,
    motd,
    maxPlayers: clampInt(src.maxPlayers, 1, 500, 20),
    port: clampInt(src.port, 1, 65535, 25565),
    difficulty: DIFFICULTIES.includes(src.difficulty) ? src.difficulty : 'normal',
    onlineMode: src.onlineMode !== false,
    memoryMb: clampInt(src.memoryMb, 512, 65536, 2048),
    optimize: src.optimize !== false,
    aikarFlags: src.aikarFlags !== false,
    ranks,
    plugins,
    projectIds
  };
}

/** Zamienia kody & na § oraz &#RRGGBB na sekwencje §x§R§R§G§G§B§B. */
export function motdToSection(text) {
  let s = String(text || '').replace(/\r/g, '');
  s = s.replace(/&#([0-9a-fA-F]{6})/g, (_, hex) => `§x${hex.toLowerCase().split('').map((c) => `§${c}`).join('')}`);
  s = s.replace(/&([0-9a-fk-orA-FK-OR])/g, (_, c) => `§${c.toLowerCase()}`);
  return s;
}

/** Formatuje MOTD do pliku server.properties (z unicode-escape dla § i \n miedzy liniami). */
export function motdToProperties(text) {
  const section = motdToSection(text);
  return section
    .split('\n')
    .slice(0, 2)
    .map((line) => line.replace(/\\/g, '\\\\').replace(/§/g, '\\u00A7'))
    .join('\\n');
}

function prop(key, value) {
  return `${key}=${value}`;
}

export function safeFileBase(name) {
  return String(name || 'CytrusPack')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'CytrusPack';
}

export function packFileBase(pack) {
  return `${safeFileBase(pack.name)}-${pack.server_type || pack.serverType}-${pack.mc_version || pack.mcVersion}`;
}

function serverJarInfo(options) {
  if (options.serverType === 'Purpur') {
    return {
      label: 'Purpur',
      url: 'https://purpurmc.org/download/purpur',
      note: `Na stronie wybierz wersje ${options.mcVersion}, pobierz plik .jar i zapisz go jako server.jar.`
    };
  }
  if (options.serverType === 'Spigot') {
    return {
      label: 'Spigot',
      url: 'https://www.spigotmc.org/wiki/buildtools/',
      note: `Spigot nie ma oficjalnego gotowego pliku. Zbuduj go BuildTools dla wersji ${options.mcVersion} i skopiuj wynikowy plik jako server.jar.`
    };
  }
  return {
    label: 'Paper',
    url: 'https://papermc.io/downloads/paper',
    note: `Na stronie wybierz wersje ${options.mcVersion}, pobierz plik .jar i zapisz go jako server.jar.`
  };
}

function startFlags(options) {
  return options.aikarFlags ? AIKAR_FLAGS.join(' ') : '';
}

function javaCommand(options) {
  const flags = startFlags(options);
  return `-Xms${options.memoryMb}M -Xmx${options.memoryMb}M${flags ? ` ${flags}` : ''}`;
}

function buildServerProperties(options) {
  const view = options.optimize ? 6 : 10;
  const simulation = options.optimize ? 4 : 10;
  const lines = [
    '#Minecraft server properties',
    '#Wygenerowano w CytrusCode Plugin AI - Kreator serwera',
    prop('allow-flight', 'false'),
    prop('allow-nether', 'true'),
    prop('difficulty', options.difficulty),
    prop('enable-command-block', 'false'),
    prop('gamemode', 'survival'),
    prop('hardcore', 'false'),
    prop('level-name', 'world'),
    prop('max-players', options.maxPlayers),
    prop('motd', motdToProperties(options.motd)),
    prop('online-mode', options.onlineMode ? 'true' : 'false'),
    prop('port', options.port),
    prop('pvp', 'true'),
    prop('server-ip', ''),
    prop('simulation-distance', simulation),
    prop('spawn-protection', '0'),
    prop('view-distance', view),
    prop('white-list', 'false')
  ];
  return `${lines.join('\n')}\n`;
}

function buildBukkitYml(options) {
  const o = options.optimize;
  return YAML.stringify({
    settings: {
      'allow-end': true,
      'warn-on-overload': true,
      'permissions-file': 'permissions.yml',
      'update-folder': 'update',
      'plugin-profiling': false,
      'connection-throttle': 4000,
      'query-plugins': true,
      'deprecated-verbose': 'default',
      'shutdown-message': 'Serwer zostal zatrzymany.'
    },
    'spawn-limits': {
      monsters: o ? 50 : 70,
      animals: o ? 8 : 10,
      'water-animals': o ? 3 : 5,
      ambient: o ? 1 : 15
    },
    'chunk-gc': { 'period-in-ticks': o ? 400 : 600 },
    'ticks-per': {
      'animal-spawns': 400,
      'monster-spawns': o ? 10 : 1,
      'water-spawns': 1,
      'ambient-spawns': 1,
      autosave: 6000
    }
  });
}

function buildSpigotYml(options) {
  const o = options.optimize;
  return YAML.stringify({
    settings: {
      'save-user-cache-on-stop-only': o,
      bungeecord: false,
      'restart-on-crash': false,
      'restart-script': './start.sh',
      'timeout-time': 60,
      'netty-threads': 4
    },
    messages: {
      whitelist: 'Serwer jest w trakcie konfiguracji.',
      'unknown-command': 'Nieznana komenda. Wpisz /pomoc.',
      'server-full': 'Serwer jest pelny.',
      'outdated-client': 'Nieaktualny klient.',
      'outdated-server': 'Nieaktualny serwer.',
      restart: 'Serwer sie restartuje.'
    },
    'world-settings': {
      default: {
        'view-distance': o ? 6 : 'default',
        'entity-activation-range': {
          animals: o ? 16 : 32,
          monsters: o ? 24 : 32,
          raiders: o ? 32 : 48,
          misc: o ? 8 : 16
        },
        'merge-radius': { item: o ? 4.0 : 2.5, exp: o ? 3.0 : -1.0 },
        'mob-spawn-range': o ? 4 : 6,
        'max-entity-collisions': o ? 4 : 8,
        'item-despawn-rate': 6000,
        'nerf-spawner-mobs': false
      }
    }
  });
}

function buildStartSh(options) {
  const flags = startFlags(options);
  return `#!/usr/bin/env bash
# Skrypt startowy wygenerowany w CytrusCode Plugin AI.
# Wymaga pliku server.jar (${options.serverType} ${options.mcVersion}) w tym katalogu.
set -e
cd "$(dirname "$0")"
if [ ! -f server.jar ]; then
  echo "Brak pliku server.jar. Pobierz ${options.serverType} ${options.mcVersion} (link w README.md) i zapisz go tutaj jako server.jar."
  exit 1
fi
JAVA_BIN="\${JAVA_BIN:-java}"
exec "$JAVA_BIN" -Xms${options.memoryMb}M -Xmx${options.memoryMb}M${flags ? ` ${flags}` : ''} -jar server.jar --nogui
`;
}

function buildStartBat(options) {
  const flags = startFlags(options);
  return `@echo off
cd /d "%~dp0"
if not exist server.jar (
  echo Brak pliku server.jar. Pobierz ${options.serverType} ${options.mcVersion} i zapisz go tutaj jako server.jar.
  pause
  exit /b 1
)
java -Xms${options.memoryMb}M -Xmx${options.memoryMb}M${flags ? ` ${flags}` : ''} -jar server.jar --nogui
pause
`;
}

function selectedPlugins(options) {
  return PACK_PLUGINS.filter((p) => options.plugins.includes(p.id));
}

function buildTabGroups(options) {
  const groups = {
    _DEFAULT_: { tabprefix: '%luckperms-prefix%', tagprefix: '%luckperms-prefix%' }
  };
  if (options.ranks.enabled) {
    for (const key of RANK_KEYS) {
      if (options.ranks[key]) groups[key] = { tabprefix: options.ranks[key], tagprefix: options.ranks[key] };
    }
  }
  return YAML.stringify(groups);
}

function buildLuckPermsCommands(options) {
  const lines = [
    '# Komendy LuckPerms - wklej je na konsole serwera po instalacji pluginu LuckPerms.',
    '# Po utworzeniu rang przypisz je graczom: /lp user <nick> parent add <ranga>',
    ''
  ];
  const weights = { vip: 10, svip: 20, pro: 30 };
  for (const key of RANK_KEYS) {
    if (!options.ranks[key]) continue;
    lines.push(`/lp creategroup ${key}`);
    lines.push(`/lp group ${key} meta setprefix "${options.ranks[key]}"`);
    lines.push(`/lp group ${key} setweight ${weights[key]}`);
    lines.push('');
  }
  return `${lines.join('\n')}`;
}

function buildPluginsTxt(options) {
  const list = selectedPlugins(options);
  const lines = [
    'Pluginy wybrane w kreatorze (pobierz je z oficjalnych stron i wrzuc do folderu plugins/):',
    ''
  ];
  if (list.length === 0) lines.push('(nie wybrano zadnych pluginow z katalogu)');
  for (const p of list) lines.push(`- ${p.name}: ${p.description} -> ${p.url}`);
  lines.push('');
  lines.push('Po instalacji uruchom serwer ponownie. Niektore pluginy wymagaja zaleznosci (Vault, PlaceholderAPI).');
  return `${lines.join('\n')}\n`;
}

function buildPackReadme(options, ownPlugins) {
  const jar = serverJarInfo(options);
  const java = javaVersionFor(options.mcVersion);
  const mode = PACK_MODES.find((m) => m.id === options.mode);
  const plugins = selectedPlugins(options);
  const lines = [
    `# ${options.name} — paczka serwera ${options.serverType} ${options.mcVersion}`,
    '',
    `- Silnik: ${options.serverType} ${options.mcVersion}`,
    `- Tryb: ${mode?.label || options.mode}`,
    `- Wymagana Java: ${java}`,
    `- Port: ${options.port}`,
    `- Sloty: ${options.maxPlayers}`,
    `- Trudnosc: ${options.difficulty}`,
    `- Tylko oryginalne konta: ${options.onlineMode ? 'tak' : 'nie'}`,
    `- Optymalizacja: ${options.optimize ? 'wlaczona' : 'wylaczona'}`,
    `- Pamiec: ${options.memoryMb} MB`,
    '',
    '## Jak uruchomic serwer',
    '',
    `1. Pobierz ${jar.label} dla wersji ${options.mcVersion}: ${jar.url}`,
    `   ${jar.note}`,
    '2. Zapisz plik w tym katalogu pod nazwa `server.jar`.',
    '3. Uruchom `./start.sh` (Linux/macOS) lub `start.bat` (Windows).',
    '4. W pliku `eula.txt` jest juz ustawione `eula=true` — uruchamiajac serwer akceptujesz EULA Minecraft: https://aka.ms/MinecraftEULA',
    '5. Dolacz do serwera wpisujac w Minecraft adres IP serwera i port.',
    '',
    '## Co jest w paczce',
    '',
    '- `server.properties` — MOTD, port, sloty, widocznosc swiata i ochrona',
    '- `bukkit.yml` i `spigot.yml` — ustawienia wydajnosci i komunikatow',
    '- `start.sh` i `start.bat` — skrypty startowe z wybrana pamiecia',
    '- `plugins/` — Twoje pluginy z CytrusCode oraz lista pluginow do pobrania',
    ''
  ];
  if (options.ranks.enabled) {
    lines.push('## Rangi (VIP, SVIP, PRO)', '');
    lines.push('Prefixy rang:');
    for (const key of RANK_KEYS) lines.push(`- ${key.toUpperCase()}: \`${options.ranks[key]}\``);
    lines.push('');
    lines.push('Jesli chcesz uzyc rang z LuckPerms, wklej komendy z pliku `ranks/luckperms-prefixes.txt` na konsole serwera.');
    lines.push('Jesli wybrano plugin TAB, plik `plugins/TAB/groups.yml` ustawia juz prefixy w tablicy.');
    lines.push('');
  }
  if (plugins.length > 0) {
    lines.push('## Pluginy do pobrania', '');
    for (const p of plugins) lines.push(`- **${p.name}** — ${p.description} (${p.url})`);
    lines.push('');
  }
  if (ownPlugins.length > 0) {
    lines.push('## Twoje pluginy z CytrusCode (dolaczone w plugins/)', '');
    for (const p of ownPlugins) lines.push(`- \`plugins/${p.fileName}\` — ${p.projectName} (${p.serverType} ${p.mcVersion})`);
    lines.push('');
  }
  lines.push('---', 'Paczka wygenerowana w CytrusCode Plugin AI.');
  return `${lines.join('\n')}\n`;
}

/**
 * Buduje liste plikow paczki serwera.
 * ownPlugins: [{ artifactName, projectName, serverType, mcVersion, content: Buffer }]
 */
export function buildPackFiles(options, { ownPlugins = [] } = {}) {
  const files = [];
  const warnings = [];
  const add = (filePath, content, { mode, binary = false } = {}) => {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    files.push({ path: filePath, content: buf, size: buf.length, binary, ...(mode ? { mode } : {}) });
  };

  const own = [];
  const usedNames = new Set();
  for (const p of ownPlugins) {
    if (!p?.content) continue;
    let base = safeFileBase(p.artifactName || 'Plugin');
    let fileName = `${base}.jar`;
    let n = 2;
    while (usedNames.has(fileName.toLowerCase())) { fileName = `${base}-${n}.jar`; n += 1; }
    usedNames.add(fileName.toLowerCase());
    const entry = { ...p, fileName };
    own.push(entry);
    add(`plugins/${fileName}`, p.content, { binary: true });
    if (p.mcVersion && p.mcVersion !== options.mcVersion) {
      warnings.push(`Plugin ${p.projectName} zbudowano dla wersji ${p.mcVersion}, a paczka jest na ${options.mcVersion}. Sprawdz, czy plugin dziala na tej wersji.`);
    }
  }

  add('server.properties', buildServerProperties(options));
  add('eula.txt', `# Uruchamiajac serwer akceptujesz EULA Minecraft: https://aka.ms/MinecraftEULA\neula=true\n`);
  add('bukkit.yml', buildBukkitYml(options));
  add('spigot.yml', buildSpigotYml(options));
  add('start.sh', buildStartSh(options), { mode: 0o755 });
  add('start.bat', buildStartBat(options));
  add('plugins/PLUGINS.txt', buildPluginsTxt(options));
  if (options.ranks.enabled) {
    add('ranks/luckperms-prefixes.txt', buildLuckPermsCommands(options));
    if (options.plugins.includes('tab')) add('plugins/TAB/groups.yml', buildTabGroups(options));
  }
  add('README.md', buildPackReadme(options, own));

  if (PACK_PLUGINS.some((p) => p.id === 'tab') && options.plugins.includes('tab') && !options.ranks.enabled) {
    warnings.push('Wybrano plugin TAB, ale system rang jest wylaczony - plik plugins/TAB/groups.yml nie zostanie dodany.');
  }

  const totalBytes = files.reduce((n, f) => n + f.size, 0);
  const summary = {
    filesCount: files.length,
    totalBytes,
    pluginsCount: options.plugins.length,
    ownPluginsCount: own.length
  };
  return { files, warnings, summary, ownPlugins: own };
}

export function createZipBuffer(files) {
  return new Promise((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const chunks = [];
    archive.on('data', (c) => chunks.push(c));
    archive.on('warning', (err) => { if (err.code !== 'ENOENT') reject(err); });
    archive.on('error', reject);
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    for (const f of files) {
      archive.append(f.content, { name: f.path, mode: f.mode });
    }
    archive.finalize();
  });
}
