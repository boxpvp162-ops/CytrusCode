import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import {
  ARTIFACTS_DIR, MC_VERSIONS, SERVER_TYPES,
  apiVersionFor, javaVersionFor
} from '../config.js';
import {
  get, all, run, transaction, now, getSetting, getSettings, logActivity
} from '../db.js';
import { sha256 } from '../crypto.js';
import { isAiConfigured, callAi, AiNotConfiguredError } from './ai.js';
import {
  generatePom, writeBuildWorkspace, compileWorkspace, validateJar, createSourceZipBuffer, BuildError
} from './maven.js';

export class GeneratorError extends Error {
  constructor(message, code = 'GENERATOR_ERROR') {
    super(message);
    this.name = 'GeneratorError';
    this.code = code;
  }
}

const ALLOWED_RESOURCE_EXT = new Set(['.yml', '.yaml', '.json', '.properties', '.txt', '.md']);
const MAX_LOG = 70000;

export function generatorLimits() {
  const s = getSettings(['gen_max_files', 'gen_max_total_kb', 'gen_max_fix_attempts', 'gen_compile_timeout']);
  return {
    maxFiles: Math.min(200, Math.max(5, Number(s.gen_max_files) || 80)),
    maxBytes: Math.min(2 * 1024 * 1024, Math.max(16 * 1024, (Number(s.gen_max_total_kb) || 256) * 1024)),
    maxFixAttempts: Math.min(4, Math.max(0, Number(s.gen_max_fix_attempts) || 0)),
    compileTimeoutMs: Math.min(600, Math.max(60, Number(s.gen_compile_timeout) || 240)) * 1000
  };
}

function systemPrompt(serverType, mcVersion, limits) {
  const dep = serverType === 'Paper'
    ? `io.papermc.paper:paper-api (${mcVersion})`
    : serverType === 'Purpur'
      ? `org.purpurmc.purpur:purpur-api (${mcVersion})`
      : `org.spigotmc:spigot-api (${mcVersion})`;
  return `Jesteś CytrusCode AI, ekspertem Java od pluginów Minecraft. Tworzysz kompletny, kompilowalny i realnie działający plugin na podstawie opisu po polsku.

PARAMETRY BUDOWY:
- Serwer docelowy: ${serverType}
- Wersja Minecraft: ${mcVersion}
- Zależność API: ${dep} (scope provided)
- Java release: ${javaVersionFor(mcVersion)} (używaj wyłącznie składni dostępnej w tej wersji Javy)
- api-version w plugin.yml: ${apiVersionFor(mcVersion)}

TWARDE ZASADY:
1. Używaj klasycznego API Bukkit/Spigot (org.bukkit.*), które działa na Paper, Purpur i Spigot. Nie używaj NMS, CraftBukkit, pakietu net.minecraft, ProtocolLib ani zewnętrznych bibliotek. Unikaj klas specyficznych dla Paper/Adventure, chyba że opis wyraźnie tego wymaga; wtedy nadal musi to kompilować się na wybranej zależności.
2. Każdy plugin musi mieć src/main/resources/plugin.yml z poprawnymi: name, version, main, api-version, author, commands oraz permissions (jeśli komendy wymagają uprawnień). main musi wskazywać istniejącą klasę główną rozszerzającą JavaPlugin.
3. Każda komenda z plugin.yml musi mieć klasę implementującą CommandExecutor (lub TabCompleter) i być zarejestrowana w onEnable. Każdy listener musi być zarejestrowany przez getServer().getPluginManager().registerEvents.
4. Wiadomości gracza muszą być konfigurowalne, jeśli opis wymaga konfiguracji wiadomości. Używaj kodów kolorów & i ChatColor.translateAlternateColorCodes('&', tekst). Wszystkie pliki YAML muszą być poprawnym YAML z sekcjami i domyślnymi wartościami. Pliki zapisuj przez saveDefaultConfig()/saveResource(..., false) i czytaj przez getConfig() lub YamlConfiguration.
5. Dane trwałe zapisuj w katalogu getDataFolder() (np. YAML lub properties) i twórz katalogi. Nie zapisuj danych w katalogu pluginu ani w ścieżkach absolutnych.
6. Twórz TYLKO pliki potrzebne dla opisanych funkcji. Nie dodawaj commands.yml, permissions.yml, gui.yml, menus.yml, lang/pl_PL.yml ani innych plików, jeśli nie wynikają z funkcji. Nie twórz plików pustych ani zaślepek.
7. GUI twórz przez InventoryHolder / Inventory.createInventory z InventoryType lub rozmiarem, z obsługą InventoryClickEvent, anulowaniem kliknięć i akcjami przycisków. Jeśli opis wymaga GUI, dodaj je realnie.
8. Kod musi się kompilować bez błędów na JDK 21 z --release ${javaVersionFor(mcVersion)}. Nie zostawiaj TODO, niezaimplementowanych metod ani odwołań do nieistniejących klas. Nie dodawaj adnotacji zależnych od zewnętrznych bibliotek.
9. NIE twórz plików pom.xml, build.gradle ani plików spoza src/main/java i src/main/resources. Maven pom.xml generuje backend.
10. Ścieżki plików: klasy Java w src/main/java/<pakiet>/<Klasa>.java, zasoby w src/main/resources/. Nazwa pakietu musi odpowiadać deklaracji package w plikach Java.

FORMAT ODPOWIEDZI:
Zwracaj WYŁĄCZNIE czysty JSON (bez bloków markdown, bez komentarza przed ani po). Schemat:
{"name":"NazwaPluginu","artifactName":"NazwaPluginu","mainClass":"pl.example.package.MainPlugin","summary":"Krótki opis po polsku, co powstało.","files":[{"path":"src/main/java/...","content":"PEŁNA treść pliku"}],"deleteFiles":[]}
- name i artifactName: tylko litery i cyfry, bez spacji, max 32 znaki, zaczynaj od litery.
- content to pełna treść pliku jako string JSON (z escapowanymi znakami nowej linii).
- ZAWSZE zacznij listę files od src/main/resources/plugin.yml, a potem klasy Java. Bez plugin.yml projekt zostanie odrzucony.
- W trybie edycji zwracaj w files TYLKO pliki zmienione lub nowe, a w deleteFiles ścieżki usuwane. Nie generuj projektu od nowa i zachowaj istniejące funkcje.
- Limit projektu: max ${limits.maxFiles} plików i ${Math.round(limits.maxBytes / 1024)} KB łącznie.`;
}

function stripThink(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<thinking>[\s\S]*?<\/thinking>/gi, '').trim();
}

export function parseAiJson(content) {
  let text = stripThink(content);
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) {
    throw new GeneratorError('Model AI nie zwrócił projektu w formacie JSON. Spróbuj ponownie lub użyj innego modelu.', 'AI_BAD_OUTPUT');
  }
  const candidate = text.slice(first, last + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(candidate.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      throw new GeneratorError('Model AI zwrócił niepoprawny JSON (projekt mógł zostać ucięty). Zwiększ limit tokenów w Ustawieniach AI lub uprość opis.', 'AI_BAD_OUTPUT');
    }
  }
}

function normalizePath(raw) {
  if (typeof raw !== 'string') throw new GeneratorError('Model AI podał niepoprawną ścieżkę pliku.');
  let p = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p || p.length > 240 || p.includes('\0') || p.startsWith('/') || /^[A-Za-z]:/.test(p)) {
    throw new GeneratorError(`Model AI podał niebezpieczną ścieżkę pliku: ${String(raw).slice(0, 80)}`);
  }
  if (!p.includes('/') && /\.(ya?ml)$/i.test(p)) p = `src/main/resources/${p}`;
  const segments = p.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg.startsWith('.'))) {
    throw new GeneratorError(`Model AI podał niebezpieczną ścieżkę pliku: ${String(raw).slice(0, 80)}`);
  }
  const ext = path.posix.extname(p).toLowerCase();
  if (p.startsWith('src/main/java/')) {
    if (ext !== '.java') throw new GeneratorError(`Niedozwolony plik w kodzie Java: ${p}`);
  } else if (p.startsWith('src/main/resources/')) {
    if (!ALLOWED_RESOURCE_EXT.has(ext)) throw new GeneratorError(`Niedozwolony typ pliku zasobu: ${p}`);
  } else {
    throw new GeneratorError(`Niedozwolona ścieżka pliku: ${p}`);
  }
  return p;
}

export function sanitizePluginName(raw, fallback = 'CytrusPlugin') {
  let s = String(raw || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]/g, '');
  if (!s) s = fallback;
  if (!/^[A-Za-z]/.test(s)) s = `Plugin${s}`;
  s = s.slice(0, 32);
  if (s.length < 2) s = `${s}Plugin`.slice(0, 32);
  return s;
}

function normalizeFilesInput(parsed) {
  const rawFiles = parsed.files;
  const files = [];
  if (Array.isArray(rawFiles)) {
    for (const f of rawFiles) {
      if (!f || typeof f !== 'object') continue;
      let p = String(f.path || '').trim();
      if (p === 'pom.xml' || p.endsWith('/pom.xml')) continue;
      let content = f.content;
      if (content == null) throw new GeneratorError(`Plik ${p || '(bez nazwy)'} nie ma treści.`);
      if (typeof content !== 'string') content = typeof content === 'object' ? JSON.stringify(content, null, 2) : String(content);
      files.push({ path: p, content: content.replace(/\r\n/g, '\n') });
    }
  } else if (rawFiles && typeof rawFiles === 'object') {
    for (const [p, content] of Object.entries(rawFiles)) {
      if (String(p).trim() === 'pom.xml') continue;
      files.push({ path: String(p), content: String(content ?? '').replace(/\r\n/g, '\n') });
    }
  }
  const deleteFiles = Array.isArray(parsed.deleteFiles) ? parsed.deleteFiles.map(String) : [];
  return { files, deleteFiles };
}

/**
 * Scala wynik AI z istniejacym projektem, sprawdza sciezki i naprawia metadane plugin.yml.
 */
export function normalizeProjectOutput(parsed, { existing = null, mcVersion, limits, defaultName = 'CytrusPlugin' }) {
  if (!parsed || typeof parsed !== 'object') throw new GeneratorError('Model AI zwrócił pusty wynik.');
  const { files: incoming, deleteFiles } = normalizeFilesInput(parsed);
  const map = new Map();
  const original = new Map();
  if (existing?.files?.length) {
    for (const f of existing.files) {
      map.set(f.path, f.content);
      original.set(f.path, f.content);
    }
  }

  for (const del of deleteFiles) {
    let p;
    try { p = normalizePath(del); } catch { continue; }
    map.delete(p);
  }

  for (const f of incoming) {
    const p = normalizePath(f.path);
    map.set(p, f.content);
  }

  const pluginYamlPath = 'src/main/resources/plugin.yml';
  // Akceptuj tez wariant .yaml i przenies go na .yml.
  if (!map.has(pluginYamlPath) && map.has('src/main/resources/plugin.yaml')) {
    map.set(pluginYamlPath, map.get('src/main/resources/plugin.yaml'));
    map.delete('src/main/resources/plugin.yaml');
  }
  if (!map.has(pluginYamlPath)) {
    // Awaryjnie wygeneruj plugin.yml, jeśli AI utworzyło klasę główną rozszerzającą JavaPlugin, ale zapomniało o plugin.yml.
    let detectedMain = null;
    for (const [p, content] of map.entries()) {
      if (!p.endsWith('.java') || typeof content !== 'string') continue;
      const cls = content.match(/public\s+class\s+(\w+)\s+extends\s+JavaPlugin/);
      if (cls) {
        const pkg = content.match(/package\s+([\w.]+)\s*;/);
        detectedMain = pkg ? `${pkg[1]}.${cls[1]}` : cls[1];
        break;
      }
    }
    if (detectedMain) {
      const fallbackName = sanitizePluginName(parsed?.name || defaultName, defaultName);
      map.set(pluginYamlPath, `name: ${fallbackName}\nversion: 1.0.0\nmain: ${detectedMain}\napi-version: ${apiVersionFor(mcVersion)}\nauthor: CytrusCode\n`);
    } else {
      throw new GeneratorError('Model AI nie utworzył pliku src/main/resources/plugin.yml.', 'AI_BAD_OUTPUT');
    }
  }
  const doc = YAML.parseDocument(map.get(pluginYamlPath) || '', { prettyErrors: false });
  if (doc.errors?.length) {
    throw new GeneratorError(`plugin.yml wygenerowany przez AI nie jest poprawnym YAML: ${doc.errors[0].message}`, 'AI_BAD_OUTPUT');
  }
  const yml = doc.toJS() || {};
  if (typeof yml !== 'object' || Array.isArray(yml)) throw new GeneratorError('plugin.yml ma niepoprawną strukturę.', 'AI_BAD_OUTPUT');
  if (yml.commands != null && (typeof yml.commands !== 'object' || Array.isArray(yml.commands))) {
    throw new GeneratorError('Sekcja commands w plugin.yml musi być mapą komend.', 'AI_BAD_OUTPUT');
  }
  if (yml.permissions != null && (typeof yml.permissions !== 'object' || Array.isArray(yml.permissions))) {
    throw new GeneratorError('Sekcja permissions w plugin.yml musi być mapą uprawnień.', 'AI_BAD_OUTPUT');
  }

  const name = sanitizePluginName(
    existing?.name && !parsed.name ? existing.name : (parsed.name || yml.name || existing?.name || defaultName),
    defaultName
  );
  const artifactName = sanitizePluginName(
    existing?.artifactName && !parsed.artifactName ? existing.artifactName : (parsed.artifactName || existing?.artifactName || name),
    name
  );

  const mainCandidates = [parsed.mainClass, yml.main].filter((x) => typeof x === 'string' && /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/.test(x));
  let mainClass = mainCandidates.find((mc) => map.has(`src/main/java/${mc.replace(/\./g, '/')}.java`));
  if (!mainClass) {
    // Awaryjnie: znajdź dowolną klasę rozszerzającą JavaPlugin.
    for (const [p, content] of map.entries()) {
      if (!p.endsWith('.java') || typeof content !== 'string') continue;
      const cls = content.match(/public\s+class\s+(\w+)\s+extends\s+JavaPlugin/);
      if (cls) {
        const pkg = content.match(/package\s+([\w.]+)\s*;/);
        const candidate = pkg ? `${pkg[1]}.${cls[1]}` : cls[1];
        if (map.has(`src/main/java/${candidate.replace(/\./g, '/')}.java`)) { mainClass = candidate; break; }
      }
    }
  }
  if (!mainClass) {
    throw new GeneratorError('Model AI nie utworzył klasy głównej pluginu (extends JavaPlugin) wskazanej w plugin.yml.', 'AI_BAD_OUTPUT');
  }

  doc.set('name', name);
  doc.set('version', String(yml.version || '1.0.0'));
  doc.set('main', mainClass);
  doc.set('api-version', apiVersionFor(mcVersion));
  if (!doc.has('author')) doc.set('author', 'CytrusCode');
  map.set(pluginYamlPath, doc.toString({ lineWidth: 0 }));

  const files = [...map.entries()].map(([p, content]) => ({ path: p, content }));
  const changedPaths = files.filter((f) => original.get(f.path) !== f.content).map((f) => f.path);
  const deletedPaths = [...original.keys()].filter((p) => !map.has(p));
  if (files.length > limits.maxFiles) {
    throw new GeneratorError(`Projekt ma ${files.length} plików, a limit to ${limits.maxFiles}. Zwiększ limit w Ustawieniach generatora lub uprość plugin.`, 'AI_LIMIT');
  }
  const totalBytes = files.reduce((n, f) => n + Buffer.byteLength(f.content, 'utf8'), 0);
  if (totalBytes > limits.maxBytes) {
    throw new GeneratorError(`Projekt ma ${Math.round(totalBytes / 1024)} KB kodu, a limit to ${Math.round(limits.maxBytes / 1024)} KB. Zwiększ limit w Ustawieniach generatora lub uprość plugin.`, 'AI_LIMIT');
  }

  return {
    name,
    artifactName,
    mainClass,
    summary: String(parsed.summary || '').slice(0, 2000),
    files,
    changedPaths,
    deletedPaths
  };
}

function filesForPrompt(files) {
  return JSON.stringify(files.map((f) => ({ path: f.path, content: f.content })));
}

async function requestProject({ mode, system, project, files, instruction, compileLog = '', fixAttempt = 0, maxFixAttempts = 0 }) {
  const instructionText = String(instruction || '').trim();
  let user;
  if (mode === 'create') {
    user = `OPIS PLUGINU OD UŻYTKOWNIKA (po polsku):\n${instructionText}\n\nZaprojektuj i wygeneruj kompletny plugin. Zwróć wyłącznie JSON zgodny ze schematem.`;
  } else if (mode === 'fix') {
    user = `TRYB: NAPRAWA BŁĘDÓW KOMPILACJI (próba ${fixAttempt}/${maxFixAttempts}).\nProjekt: ${project.name} (${project.artifactName}), klasa główna: ${project.mainClass}\n\nAKTUALNE PLIKI PROJEKTU (JSON):\n${filesForPrompt(files)}\n\nBŁĘDY KOMPILACJI (Maven):\n${String(compileLog).slice(-12000)}\n\nNapraw błędy kompilacji, zachowując funkcje pluginu. Zwróć w files TYLKO pliki, które zmieniasz lub dodajesz (pełna treść każdego pliku). Możesz usunąć zbędny plik przez deleteFiles. Nie zwracaj pom.xml. Odpowiedz wyłącznie JSON.`;
  } else {
    user = `TRYB: EDYCJA ISTNIEJĄCEGO PROJEKTU. Nie zaczynaj od zera. Zmodyfikuj poniższy projekt zgodnie z poleceniem użytkownika i zachowaj wszystkie istniejące funkcje, których polecenie nie zmienia.\nProjekt: ${project.name} (${project.artifactName}), klasa główna: ${project.mainClass}\n\nAKTUALNE PLIKI PROJEKTU (JSON):\n${filesForPrompt(files)}\n\nPOLECENIE UŻYTKOWNIKA (po polsku):\n${instructionText}\n\nZwracaj w files TYLKO pliki zmienione lub nowe (pełna treść), a w deleteFiles ścieżki usuwane. Pamiętaj o spójności plugin.yml, komend, uprawnień i kodu. Odpowiedz wyłącznie JSON.`;
  }
  const result = await callAi(
    [{ role: 'system', content: system }, { role: 'user', content: user }],
    { maxTokens: Number(getSetting('ai_max_tokens') || 12000) }
  );
  return result;
}

function isInfrastructureFailure(output) {
  return /Could not resolve dependencies|Could not transfer artifact|Non-resolvable parent POM|UnknownHostException|Failed to read artifact descriptor|Could not find artifact .* in|The repository system is offline|PKIX path building failed|ConnectException|NoRouteToHostException/i.test(output || '');
}

function saveProjectOutput(projectId, output) {
  transaction(() => {
    for (const del of output.deletedPaths || []) {
      run('DELETE FROM project_files WHERE project_id = ? AND path = ?', projectId, del);
    }
    for (const f of output.files) {
      run(
        `INSERT INTO project_files (project_id, path, content, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(project_id, path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
        projectId, f.path, f.content, now()
      );
    }
    run(
      'UPDATE projects SET name = ?, artifact_name = ?, main_class = ?, ai_summary = ?, updated_at = ? WHERE id = ?',
      output.name, output.artifactName, output.mainClass, output.summary || null, now(), projectId
    );
  });
}

function loadProjectFiles(projectId) {
  return all('SELECT path, content FROM project_files WHERE project_id = ? ORDER BY path', projectId)
    .map((r) => ({ path: r.path, content: r.content }));
}

/** Wczytuje projekt i dodaje pola camelCase uzywane przez generator oraz prompty AI. */
function loadProjectRow(projectId) {
  const p = get('SELECT * FROM projects WHERE id = ?', projectId);
  if (!p) return null;
  return {
    ...p,
    userId: p.user_id,
    artifactName: p.artifact_name,
    mainClass: p.main_class,
    serverType: p.server_type,
    mcVersion: p.mc_version,
    aiSummary: p.ai_summary,
    lastError: p.last_error,
    createdAt: p.created_at,
    updatedAt: p.updated_at
  };
}

async function attemptBuild({ project, files, buildId, limits, log }) {
  const pom = generatePom({ artifactName: project.artifactName, serverType: project.server_type, mcVersion: project.mc_version });
  if (pom.dep.fallback) log(`[CytrusCode] ${pom.dep.fallback}\n`);
  log(`[CytrusCode] Zależność: ${pom.dep.groupId}:${pom.dep.artifactId}:${pom.dep.version}, Java ${pom.java}, api-version ${apiVersionFor(project.mc_version)}\n`);
  let workspace = null;
  try {
    workspace = writeBuildWorkspace({ buildId, pomXml: pom.xml, files });
    const compile = await compileWorkspace({
      workspaceDir: workspace,
      artifactName: project.artifactName,
      timeoutMs: limits.compileTimeoutMs,
      onLog: (chunk) => log(chunk)
    });
    if (!compile.ok) {
      return { ok: false, timedOut: compile.timedOut, error: compile.error, output: compile.log || compile.output || '' };
    }
    const jarInfo = await validateJar(compile.jarFile);
    const jarName = `build-${buildId}-${project.artifactName}.jar`;
    const zipName = `build-${buildId}-sources.zip`;
    const jarDest = path.join(ARTIFACTS_DIR, jarName);
    const zipDest = path.join(ARTIFACTS_DIR, zipName);
    fs.copyFileSync(compile.jarFile, jarDest);
    const zipBuf = await createSourceZipBuffer({
      files, pomXml: pom.xml, artifactName: project.artifactName,
      serverType: project.server_type, mcVersion: project.mc_version, description: project.description
    });
    fs.writeFileSync(zipDest, zipBuf);
    const jarSize = fs.statSync(jarDest).size;
    return {
      ok: true, jarPath: jarName, zipPath: zipName, jarSize, zipSize: zipBuf.length,
      jarSha256: sha256(fs.readFileSync(jarDest)), classCount: jarInfo.classCount
    };
  } catch (err) {
    if (err instanceof BuildError) return { ok: false, timedOut: false, error: err.message, output: '' };
    return { ok: false, timedOut: false, error: `Błąd budowania: ${err.message}`, output: '' };
  } finally {
    if (workspace) {
      try { fs.rmSync(workspace, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}

function friendlyGenerationError(err) {
  if (err instanceof AiNotConfiguredError) return err.message;
  if (err instanceof GeneratorError) return err.message;
  if (err?.name === 'AiProviderError') return err.message;
  return err?.message ? String(err.message).slice(0, 800) : 'Nieznany błąd generowania.';
}

/** Glowny przebieg zadania: AI -> zapis plikow -> Maven -> (naprawy AI) -> JAR + ZIP. */
export async function processGeneration(generationId) {
  const gen = get('SELECT * FROM generations WHERE id = ?', generationId);
  if (!gen || gen.status !== 'queued') return;
  const startedAt = Date.now();
  const limits = generatorLimits();
  let log = '';
  let build = gen.build_id ? get('SELECT * FROM builds WHERE id = ?', gen.build_id) : null;
  const addLog = (text) => {
    if (!text) return;
    log += text;
    if (log.length > MAX_LOG) log = log.slice(-MAX_LOG);
  };

  run('UPDATE generations SET status = ?, error = NULL WHERE id = ?', 'running', generationId);
  if (build) {
    run('UPDATE builds SET status = ?, error = NULL WHERE id = ?', 'running', build.id);
  }
  run('UPDATE projects SET status = ?, last_error = NULL, updated_at = ? WHERE id = ?', 'generating', now(), gen.project_id);
  addLog(`[CytrusCode] Start zadania: ${gen.mode === 'create' ? 'generowanie nowego pluginu' : gen.mode === 'fix' ? 'naprawa błędów' : 'edycja przez rozmowę'}.\n`);
  addLog(`[CytrusCode] Cel: ${gen.server_type} ${gen.mc_version}.\n`);

  let project = loadProjectRow(gen.project_id);
  let currentFiles = loadProjectFiles(project.id);
  let lastSummary = null;

  try {
    if (!isAiConfigured()) throw new AiNotConfiguredError();
    const system = systemPrompt(project.server_type, project.mc_version, limits);
    const existing = { ...project, files: currentFiles };

    if (gen.mode === 'edit' || gen.mode === 'fix') {
      const contextSize = filesForPrompt(currentFiles).length;
      if (contextSize > 900000) {
        throw new GeneratorError('Projekt jest zbyt duży, aby przesłać cały kod do modelu AI w jednym zapytaniu. Uprość plugin lub zwiększ możliwości modelu.');
      }
    }

    addLog(gen.mode === 'create' ? '[CytrusCode] Wysyłam opis do modelu AI...\n' : gen.mode === 'fix' ? '[CytrusCode] Wysyłam pliki i błędy do modelu AI...\n' : '[CytrusCode] Wysyłam istniejący projekt i polecenie do modelu AI...\n');
    let aiResult;
    let output;
    if (gen.mode === 'create') {
      let createAttempts = 0;
      while (true) {
        createAttempts += 1;
        aiResult = await requestProject({ mode: 'create', system, project, files: [], instruction: gen.prompt });
        const parsed = parseAiJson(aiResult.content);
        try {
          output = normalizeProjectOutput(parsed, { existing: { files: [] }, mcVersion: project.mc_version, limits, defaultName: 'CytrusPlugin' });
          break;
        } catch (e) {
          if (createAttempts < 2 && e?.code === 'AI_BAD_OUTPUT') {
            addLog(`[CytrusCode] Model AI pominął wymagany plik — ponawiam (próba ${createAttempts + 1}/2)...\n`);
            continue;
          }
          throw e;
        }
      }
      saveProjectOutput(project.id, output);
    } else if (gen.mode === 'fix') {
      const failed = get("SELECT log, error FROM builds WHERE project_id = ? AND status = 'failed' ORDER BY id DESC LIMIT 1", project.id);
      if (!failed) {
        throw new GeneratorError('Brak nieudanej kompilacji do naprawy. Użyj zwykłego polecenia edycji, aby zmienić plugin.', 'NO_FAILED_BUILD');
      }
      aiResult = await requestProject({
        mode: 'fix', system, project, files: currentFiles, instruction: gen.prompt,
        compileLog: failed.log || failed.error || '',
        fixAttempt: 1, maxFixAttempts: Math.max(1, limits.maxFixAttempts + 1)
      });
      const parsed = parseAiJson(aiResult.content);
      output = normalizeProjectOutput(parsed, { existing, mcVersion: project.mc_version, limits, defaultName: project.name });
      if (output.changedPaths.length === 0 && output.deletedPaths.length === 0) {
        throw new GeneratorError('Model AI nie zwrócił poprawek. Spróbuj opisać błąd własnymi słowami w polu edycji.', 'AI_NO_CHANGES');
      }
      saveProjectOutput(project.id, output);
    } else {
      aiResult = await requestProject({ mode: 'edit', system, project, files: currentFiles, instruction: gen.prompt });
      const parsed = parseAiJson(aiResult.content);
      output = normalizeProjectOutput(parsed, { existing, mcVersion: project.mc_version, limits, defaultName: project.name });
      if (output.changedPaths.length === 0 && output.deletedPaths.length === 0) {
        throw new GeneratorError('Model AI nie zwrócił żadnych zmian. Spróbuj sformułować polecenie inaczej.', 'AI_NO_CHANGES');
      }
      saveProjectOutput(project.id, output);
    }
    project = loadProjectRow(project.id);
    currentFiles = loadProjectFiles(project.id);
    lastSummary = output.summary;
    if (build) run('UPDATE builds SET artifact_name = ?, instruction = COALESCE(instruction, ?) WHERE id = ?', project.artifactName, gen.prompt, build.id);
    addLog(`[CytrusCode] AI zwróciło ${output.files.length} plików (zmienione: ${output.changedPaths.length}). ${output.summary || ''}\n`.trimEnd() + '\n');
    run('UPDATE generations SET summary = ? WHERE id = ?', output.summary || null, generationId);

    // Kompilacja + automatyczne naprawy przez AI
    let finalResult = null;
    let fixAttempt = 0;
    let lastCompileError = null;
    while (true) {
      addLog(`\n[CytrusCode] Kompilacja Maven — próba ${fixAttempt + 1}...\n`);
      const buildResult = await attemptBuild({ project, files: currentFiles, buildId: build.id, limits, log: addLog });
      if (buildResult.ok) {
        finalResult = buildResult;
        break;
      }
      lastCompileError = buildResult.error || 'Kompilacja nie powiodła się.';
      addLog(`\n[CytrusCode] ${lastCompileError}\n`);
      const infra = isInfrastructureFailure(buildResult.output);
      if (infra) {
        throw new BuildError(`Nie udało się pobrać zależności lub narzędzi Maven. Sprawdź połączenie z internetem, JAVA_HOME i Maven. ${lastCompileError}`, '');
      }
      if (buildResult.timedOut) {
        throw new BuildError(`${lastCompileError} Spróbuj ponownie lub zwiększ limit czasu kompilacji w Ustawieniach generatora.`, '');
      }
      if (fixAttempt >= limits.maxFixAttempts) {
        throw new Error(`${lastCompileError} AI wykorzystało limit prób naprawy (${limits.maxFixAttempts}). Możesz wysłać polecenie „Napraw błędy pluginu” w edycji przez rozmowę.`);
      }
      fixAttempt += 1;
      addLog(`[CytrusCode] Automatyczna naprawa przez AI: próba ${fixAttempt}/${limits.maxFixAttempts}...\n`);
      const fixAi = await requestProject({
        mode: 'fix', system, project, files: currentFiles,
        instruction: gen.prompt, compileLog: buildResult.output || buildResult.error,
        fixAttempt, maxFixAttempts: limits.maxFixAttempts
      });
      const fixedParsed = parseAiJson(fixAi.content);
      const fixedOutput = normalizeProjectOutput(fixedParsed, { existing: { ...project, files: currentFiles }, mcVersion: project.mc_version, limits, defaultName: project.name });
      if (fixedOutput.changedPaths.length === 0 && fixedOutput.deletedPaths.length === 0) {
        throw new Error(`${lastCompileError} Model AI nie zwrócił poprawek. Spróbuj wysłać polecenie „Napraw błędy pluginu”.`);
      }
      saveProjectOutput(project.id, fixedOutput);
      project = loadProjectRow(project.id);
      currentFiles = loadProjectFiles(project.id);
      lastSummary = fixedOutput.summary || lastSummary;
      if (fixedOutput.summary) run('UPDATE generations SET summary = ? WHERE id = ?', fixedOutput.summary, generationId);
      addLog(`[CytrusCode] AI naniosło poprawki (${fixedOutput.changedPaths.length} plików).\n`);
    }

    const duration = Date.now() - startedAt;
    const finished = now();
    run(
      `UPDATE builds SET status = 'success', log = ?, jar_path = ?, zip_path = ?, jar_size = ?, zip_size = ?, jar_sha256 = ?,
       artifact_name = ?, duration_ms = ?, error = NULL, finished_at = ? WHERE id = ?`,
      log, finalResult.jarPath, finalResult.zipPath, finalResult.jarSize, finalResult.zipSize, finalResult.jarSha256,
      project.artifactName, duration, finished, build.id
    );
    run(
      'UPDATE generations SET status = ?, error = NULL, summary = ?, duration_ms = ?, finished_at = ? WHERE id = ?',
      'success', lastSummary, duration, finished, generationId
    );
    run('UPDATE projects SET status = ?, last_error = NULL, updated_at = ? WHERE id = ?', 'ready', finished, project.id);
    const user = get('SELECT username FROM users WHERE id = ?', gen.user_id);
    logActivity({
      userId: gen.user_id, username: user?.username, action: 'plugin.build_success',
      details: `Projekt #${project.id} ${project.name}: ${project.artifactName}.jar (${Math.round(finalResult.jarSize / 1024)} KB, ${finalResult.classCount} klas), tryb: ${gen.mode}.`
    });
  } catch (err) {
    const duration = Date.now() - startedAt;
    const finished = now();
    const message = friendlyGenerationError(err);
    addLog(`\n[BŁĄD] ${message}\n`);
    if (build) {
      run(
        `UPDATE builds SET status = 'failed', log = ?, error = ?, artifact_name = ?, duration_ms = ?, finished_at = ? WHERE id = ?`,
        log, message, project?.artifactName || null, duration, finished, build.id
      );
    }
    run('UPDATE generations SET status = ?, error = ?, duration_ms = ?, finished_at = ? WHERE id = ?', 'failed', message, duration, finished, generationId);
    const hasSuccess = build ? get("SELECT id FROM builds WHERE project_id = ? AND status = 'success' LIMIT 1", project.id) : null;
    run('UPDATE projects SET status = ?, last_error = ?, updated_at = ? WHERE id = ?', hasSuccess ? 'ready' : 'failed', message, finished, project.id);
    const user = get('SELECT username FROM users WHERE id = ?', gen.user_id);
    logActivity({
      userId: gen.user_id, username: user?.username, action: 'plugin.generation_failed',
      details: `Projekt #${project.id} ${project.name}: ${message}`.slice(0, 1500)
    });
  }
}

// --- Kolejka zadan (jedna kompilacja naraz, aby ograniczyc zuzycie pamieci) ---
const queue = [];
let pumping = false;

async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const id = queue.shift();
    try {
      await processGeneration(id);
    } catch (err) {
      console.error('[queue] Nieoczekiwany błąd zadania:', err);
    }
  }
  pumping = false;
}

export function enqueueGeneration(generationId) {
  queue.push(generationId);
  setImmediate(() => { pump().catch((err) => console.error('[queue]', err)); });
}

export function queueSize() {
  return queue.length + (pumping ? 1 : 0);
}

export function recoverInterruptedJobs() {
  const ts = now();
  const interruptedGens = all("SELECT id, project_id FROM generations WHERE status IN ('queued','running')");
  const interruptedBuilds = all("SELECT id, project_id FROM builds WHERE status IN ('queued','running')");
  for (const g of interruptedGens) {
    run("UPDATE generations SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", 'Zadanie przerwane przez restart serwera. Spróbuj ponownie.', ts, g.id);
  }
  for (const b of interruptedBuilds) {
    run("UPDATE builds SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", 'Kompilacja przerwana przez restart serwera. Spróbuj ponownie.', ts, b.id);
  }
  for (const p of all("SELECT id FROM projects WHERE status = 'generating'")) {
    const ok = get("SELECT id FROM builds WHERE project_id = ? AND status = 'success' LIMIT 1", p.id);
    run('UPDATE projects SET status = ?, last_error = ?, updated_at = ? WHERE id = ?', ok ? 'ready' : 'failed', ok ? null : 'Zadanie przerwane przez restart serwera. Spróbuj ponownie.', ts, p.id);
  }
  if (interruptedGens.length) console.log(`[recover] Oznaczono ${interruptedGens.length} przerwanych zadań jako nieudane.`);
}
