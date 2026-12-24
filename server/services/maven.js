import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import archiver from 'archiver';
import { WORKSPACES_DIR, javaVersionFor, apiVersionFor } from '../config.js';

export class BuildError extends Error {
  constructor(message, log = '') {
    super(message);
    this.name = 'BuildError';
    this.code = 'BUILD_ERROR';
    this.log = log;
  }
}

const PURPUR_MISSING = new Set(['1.17', '1.20.3', '1.21.2']);

/** Zwraca zaleznosc API dla wybranego serwera i wersji oraz informacje o ewentualnym zamienniku. */
export function resolveApiDependency(serverType, mcVersion) {
  const v = `${mcVersion}-R0.1-SNAPSHOT`;
  if (serverType === 'Spigot') {
    return { groupId: 'org.spigotmc', artifactId: 'spigot-api', version: v, label: 'Spigot API', fallback: null };
  }
  if (serverType === 'Purpur') {
    if (!PURPUR_MISSING.has(mcVersion)) {
      return { groupId: 'org.purpurmc.purpur', artifactId: 'purpur-api', version: v, label: 'Purpur API', fallback: null };
    }
    if (mcVersion === '1.21.2') {
      return { groupId: 'org.spigotmc', artifactId: 'spigot-api', version: v, label: 'Spigot API', fallback: 'Purpur nie publikuje API 1.21.2. Użyto Spigot API 1.21.2 (kompatybilne z Purpur 1.21.2).' };
    }
    return { groupId: 'io.papermc.paper', artifactId: 'paper-api', version: v, label: 'Paper API', fallback: `Purpur nie publikuje API ${mcVersion}. Użyto Paper API ${mcVersion} (kompatybilne z Purpur).` };
  }
  // Paper
  if (mcVersion === '1.16.5') {
    return { groupId: 'com.destroystokyo.paper', artifactId: 'paper-api', version: v, label: 'Paper API (legacy)', fallback: 'Paper 1.16.5 używa starszego artefaktu com.destroystokyo.paper:paper-api.' };
  }
  if (mcVersion === '1.21.2') {
    return { groupId: 'org.spigotmc', artifactId: 'spigot-api', version: v, label: 'Spigot API', fallback: 'Paper nie publikuje API 1.21.2. Użyto Spigot API 1.21.2 (plugin działa na Paper 1.21.2).' };
  }
  return { groupId: 'io.papermc.paper', artifactId: 'paper-api', version: v, label: 'Paper API', fallback: null };
}

export function generatePom({ artifactName, serverType, mcVersion }) {
  const dep = resolveApiDependency(serverType, mcVersion);
  const java = javaVersionFor(mcVersion);
  return {
    dep,
    java,
    xml: `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>pl.cytruscode.generated</groupId>
  <artifactId>${artifactName}</artifactId>
  <version>1.0.0</version>
  <packaging>jar</packaging>
  <name>${artifactName}</name>
  <description>Plugin wygenerowany w CytrusCode Plugin AI (${serverType} ${mcVersion})</description>

  <properties>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
    <maven.compiler.release>${java}</maven.compiler.release>
  </properties>

  <repositories>
    <repository>
      <id>papermc</id>
      <url>https://repo.papermc.io/repository/maven-public/</url>
    </repository>
    <repository>
      <id>purpurmc</id>
      <url>https://repo.purpurmc.org/snapshots/</url>
    </repository>
    <repository>
      <id>spigotmc-repo</id>
      <url>https://hub.spigotmc.org/nexus/content/repositories/snapshots/</url>
    </repository>
  </repositories>

  <dependencies>
    <dependency>
      <groupId>${dep.groupId}</groupId>
      <artifactId>${dep.artifactId}</artifactId>
      <version>${dep.version}</version>
      <scope>provided</scope>
    </dependency>
  </dependencies>

  <build>
    <finalName>${artifactName}</finalName>
    <plugins>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-compiler-plugin</artifactId>
        <version>3.13.0</version>
        <configuration>
          <release>${java}</release>
        </configuration>
      </plugin>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-jar-plugin</artifactId>
        <version>3.4.2</version>
      </plugin>
    </plugins>
  </build>
</project>
`
  };
}

function resolveJavaHome() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  const local = '/tmp/cytrus-tools/jdk';
  if (fs.existsSync(path.join(local, 'bin', 'java'))) return local;
  return null;
}

function toolEnv() {
  const env = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: process.env.HOME || os.homedir(),
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    TMPDIR: os.tmpdir()
  };
  const javaHome = resolveJavaHome();
  if (javaHome) {
    env.JAVA_HOME = javaHome;
    env.PATH = `${path.join(javaHome, 'bin')}:${env.PATH}`;
  }
  return env;
}

function findExecutable(bin) {
  if (!bin) return null;
  if (path.isAbsolute(bin)) return fs.existsSync(bin) ? bin : null;
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, bin);
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* ignore */ }
  }
  return null;
}

export function getToolchainInfo() {
  const javaHome = resolveJavaHome();
  const mavenBin = process.env.MAVEN_BIN || 'mvn';
  const javaBin = javaHome ? path.join(javaHome, 'bin', 'java') : 'java';
  const mavenFound = Boolean(findExecutable(mavenBin));
  const javaFound = javaHome ? fs.existsSync(javaBin) : Boolean(findExecutable('java'));
  return {
    javaHome: javaHome || null,
    javaFound,
    javaBin,
    mavenBin,
    mavenFound,
    mavenConfigured: Boolean(mavenBin),
    ready: javaFound && mavenFound
  };
}

function stripAnsi(text) {
  return String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
}

export function runProcess(command, args, { cwd, timeoutMs = 240000, env = toolEnv(), maxOutput = 80000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    let timedOut = false;
    let child;
    try {
      child = spawn(command, args, { cwd, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      return resolve({ ok: false, timedOut: false, exitCode: -1, output: `Nie można uruchomić procesu: ${err.message}`, durationMs: 0 });
    }
    const append = (chunk) => {
      output += chunk.toString('utf8');
      if (output.length > maxOutput) output = output.slice(-maxOutput);
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch { /* ignore */ }
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, timedOut: false, exitCode: -1, output: `Nie można uruchomić procesu: ${err.message}`, durationMs: Date.now() - started });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: !timedOut && code === 0, timedOut, exitCode: code, output: stripAnsi(output), durationMs: Date.now() - started });
    });
  });
}

export function writeBuildWorkspace({ buildId, pomXml, files }) {
  const dir = path.join(WORKSPACES_DIR, `build-${buildId}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pom.xml'), pomXml, 'utf8');
  for (const file of files) {
    const target = path.resolve(dir, file.path);
    if (!target.startsWith(dir + path.sep)) throw new Error(`Niebezpieczna ścieżka pliku: ${file.path}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');
  }
  return dir;
}

export async function compileWorkspace({ workspaceDir, artifactName, timeoutMs = 240000, onLog = () => {} }) {
  const mavenBin = process.env.MAVEN_BIN || 'mvn';
  const args = ['-B', '-ntp', '-Dstyle.color=never', '-DskipTests', 'package'];
  onLog(`$ ${mavenBin} ${args.join(' ')}\n`);
  const result = await runProcess(mavenBin, args, { cwd: workspaceDir, timeoutMs });
  onLog(result.output);
  if (result.timedOut) {
    return { ok: false, error: `Kompilacja przekroczyła limit czasu (${Math.round(timeoutMs / 1000)} s).`, log: result.output, durationMs: result.durationMs };
  }
  if (!result.ok) {
    return { ok: false, error: `Kompilacja Maven zakończyła się błędem (kod ${result.exitCode}).`, log: result.output, durationMs: result.durationMs };
  }
  return { ok: true, jarFile: path.join(workspaceDir, 'target', `${artifactName}.jar`), log: result.output, durationMs: result.durationMs };
}

/** Sprawdza, czy powstaly plik jest prawdziwym JAR-em pluginu (ma plugin.yml i klasy). */
export async function validateJar(jarFile) {
  if (!jarFile || !fs.existsSync(jarFile)) throw new BuildError('Kompilacja zakończyła się, ale nie znaleziono pliku JAR.');
  const size = fs.statSync(jarFile).size;
  if (size < 400) throw new BuildError('Plik JAR jest zbyt mały, aby zawierać plugin.');
  const jarHome = resolveJavaHome();
  const jarBin = jarHome ? path.join(jarHome, 'bin', 'jar') : 'jar';
  const listing = await runProcess(jarBin, ['tf', jarFile], { timeoutMs: 30000 });
  if (!listing.ok) throw new BuildError('Nie można odczytać zawartości pliku JAR.');
  const entries = listing.output.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!entries.includes('plugin.yml')) throw new BuildError('Plik JAR nie zawiera plugin.yml.');
  const classCount = entries.filter((e) => e.endsWith('.class')).length;
  if (classCount === 0) throw new BuildError('Plik JAR nie zawiera skompilowanych klas.');
  return { size, entries, classCount };
}

export function createSourceZipBuffer({ files, pomXml, artifactName, serverType, mcVersion, description }) {
  return new Promise((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const chunks = [];
    archive.on('data', (c) => chunks.push(c));
    archive.on('warning', (err) => { if (err.code !== 'ENOENT') reject(err); });
    archive.on('error', reject);
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.append(pomXml, { name: 'pom.xml' });
    archive.append(
      `# ${artifactName}\n\n${description || ''}\n\n- Serwer: ${serverType}\n- Wersja Minecraft: ${mcVersion}\n- Wygenerowano w: CytrusCode Plugin AI\n\n## Budowanie\n\n\`\`\`bash\nmvn -DskipTests package\n\`\`\`\n\nPlik JAR znajdziesz w katalogu \`target/\`.\n`,
      { name: 'README.md' }
    );
    for (const file of files) {
      archive.append(file.content, { name: file.path });
    }
    archive.finalize();
  });
}

export { toolEnv, resolveJavaHome };
