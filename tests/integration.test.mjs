import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const JDK = process.env.JAVA_HOME || '/tmp/cytrus-tools/jdk';
const MVN = process.env.MAVEN_BIN || '/tmp/cytrus-tools/maven/bin/mvn';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cytruscode-test-'));

process.env.DATA_DIR = TMP;
process.env.JAVA_HOME = JDK;
process.env.MAVEN_BIN = MVN;
process.env.APP_SECRET = 'test-secret-for-integration-tests-0123456789';
process.env.NODE_ENV = 'test';
delete process.env.ADMIN_USERNAME;
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;

const { createApp } = await import('../server/app.js');
const { seedAdminFromEnv, cleanupSessions } = await import('../server/auth.js');
const { recoverInterruptedJobs } = await import('../server/services/generator.js');
const { getSetting, db } = await import('../server/db.js');
const { getAiConfig } = await import('../server/services/ai.js');

seedAdminFromEnv();
recoverInterruptedJobs();
cleanupSessions();

function readDirFixtures(rel) {
  const base = path.join(__dirname, 'fixtures', rel);
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push({ path: path.relative(base, full).split(path.sep).join('/'), content: fs.readFileSync(full, 'utf8') });
    }
  };
  walk(base);
  return files;
}

const LOGIN_FILES = readDirFixtures('login');
const EDIT_FILES = readDirFixtures('login-edit');
const LOGIN_DESCRIPTION = 'Zrób plugin na logowanie i rejestrację z komendami /register i /login, zapisywaniem kont oraz konfiguracją wiadomości';

const AUTOFIX_BROKEN = {
  name: 'AutoFixPlugin', artifactName: 'AutoFixPlugin', mainClass: 'pl.cytruscode.autofix.AutoFixPlugin',
  summary: 'Plugin testowy z celowym błędem składni.',
  files: [
    {
      path: 'src/main/resources/plugin.yml',
      content: "name: AutoFixPlugin\nversion: 1.0.0\nmain: pl.cytruscode.autofix.AutoFixPlugin\napi-version: '1.21'\nauthor: CytrusCode\ndescription: Test automatycznej naprawy\n"
    },
    {
      path: 'src/main/java/pl/cytruscode/autofix/AutoFixPlugin.java',
      content: 'package pl.cytruscode.autofix;\n\nimport org.bukkit.plugin.java.JavaPlugin;\n\npublic final class AutoFixPlugin extends JavaPlugin {\n    @Override\n    public void onEnable() {\n        getLogger().info("AutoFix start");\n        int broken = ;\n    }\n}\n'
    }
  ],
  deleteFiles: []
};

const AUTOFIX_FIXED = {
  name: 'AutoFixPlugin', artifactName: 'AutoFixPlugin', mainClass: 'pl.cytruscode.autofix.AutoFixPlugin',
  summary: 'Naprawiono błąd składni w klasie głównej.',
  files: [
    {
      path: 'src/main/java/pl/cytruscode/autofix/AutoFixPlugin.java',
      content: 'package pl.cytruscode.autofix;\n\nimport org.bukkit.plugin.java.JavaPlugin;\n\npublic final class AutoFixPlugin extends JavaPlugin {\n    @Override\n    public void onEnable() {\n        getLogger().info("AutoFix start");\n        int working = 1;\n    }\n}\n'
    }
  ],
  deleteFiles: []
};

const aiRequests = [];
let lastCreateKind = null;

function aiReplyFor(messages) {
  const system = messages.find((m) => m.role === 'system')?.content || '';
  const user = messages.find((m) => m.role === 'user')?.content || '';
  if (system.includes('testerem połączenia') || user.includes('Test połączenia.')) return 'OK';
  if (user.includes('TRYB: NAPRAWA BŁĘDÓW KOMPILACJI')) {
    return JSON.stringify(lastCreateKind === 'autofix' ? AUTOFIX_FIXED : EDIT_FILES);
  }
  if (user.includes('TRYB: EDYCJA ISTNIEJĄCEGO PROJEKTU')) return JSON.stringify({
    name: 'CytrusLogin', artifactName: 'CytrusLogin', mainClass: 'pl.cytruscode.login.CytrusLoginPlugin',
    summary: 'Dodano komendę /spawn z konfiguracją lokalizacji, wiadomościami i uprawnieniem cytruslogin.spawn.',
    files: EDIT_FILES, deleteFiles: []
  });
  if (user.includes('OPIS PLUGINU')) {
    if (user.includes('AUTOFIX')) {
      lastCreateKind = 'autofix';
      return JSON.stringify(AUTOFIX_BROKEN);
    }
    lastCreateKind = 'login';
    return '```json\n' + JSON.stringify({
      name: 'CytrusLogin', artifactName: 'CytrusLogin', mainClass: 'pl.cytruscode.login.CytrusLoginPlugin',
      summary: 'Powstał kompletny system rejestracji i logowania: /register i /login, konta w accounts.yml z hashowaniem PBKDF2, messages.yml, config.yml, blokada ruchu i komend do czasu logowania oraz tytuły i dźwięki.',
      files: LOGIN_FILES, deleteFiles: []
    }) + '\n```';
  }
  return 'OK';
}

const mockAi = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Not found' } }));
      return;
    }
    let body = {};
    try { body = JSON.parse(raw); } catch { /* ignore */ }
    aiRequests.push({ auth: req.headers.authorization || '', body });
    const content = aiReplyFor(body.messages || []);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'mock-' + aiRequests.length, model: body.model || 'mock-model', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { total_tokens: 100 } }));
  });
});

let baseUrl = '';
let appServer;
let adminCookie = '';
let aliceCookie = '';
let bobCookie = '';
let charlieCookie = '';
let loginProjectId = null;
let loginBuildV1Id = null;
let loginBuildV2Id = null;
let autoFixProjectId = null;
let alicePassword = 'AlicePass123';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(method, urlPath, { body, cookie, binary = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const res = await fetch(baseUrl + urlPath, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  let nextCookie = cookie;
  for (const c of setCookies) {
    const m = c.match(/^cytrus_session=([^;]*)/);
    if (m) nextCookie = m[1] ? `cytrus_session=${m[1]}` : '';
  }
  if (binary) return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()), cookie: nextCookie };
  const ct = res.headers.get('content-type') || '';
  let data;
  if (ct.includes('application/json')) data = await res.json();
  else data = await res.text();
  return { status: res.status, data, headers: res.headers, cookie: nextCookie };
}

async function waitForProject(cookie, projectId, timeoutMs = 240000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    const r = await req('GET', `/api/projects/${projectId}/status`, { cookie });
    assert.equal(r.status, 200, `status endpoint returned ${r.status}: ${JSON.stringify(r.data)}`);
    last = r.data;
    if (!last.active) return last;
    await sleep(600);
  }
  throw new Error(`Projekt #${projectId} nie zakończył się w czasie. Ostatni status: ${JSON.stringify(last)}`);
}

function jarList(buffer, name) {
  const file = path.join(TMP, name);
  fs.writeFileSync(file, buffer);
  return execFileSync(path.join(JDK, 'bin', 'jar'), ['tf', file], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
}

before(async () => {
  await new Promise((resolve) => mockAi.listen(0, '127.0.0.1', resolve));
  const mockPort = mockAi.address().port;
  const app = createApp();
  appServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${appServer.address().port}`;
  globalThis.__MOCK_AI_URL = `http://127.0.0.1:${mockPort}/v1`;
});

after(async () => {
  await new Promise((resolve) => appServer.close(resolve));
  await new Promise((resolve) => mockAi.close(resolve));
  try { db.close(); } catch { /* ignore */ }
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
});

test('Ścieżki, nagłówki i strona logowania', async () => {
  const home = await req('GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.data, /<div id="root">/);
  const login = await req('GET', '/login');
  assert.equal(login.status, 200);
  const adminAnon = await req('GET', '/admin');
  assert.equal(adminAnon.status, 302);
  assert.equal(adminAnon.headers.get('location'), '/login');
  const missing = await req('GET', '/nie-istnieje');
  assert.equal(missing.status, 404);
  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.toolchain.javaFound, true);
  assert.equal(health.data.toolchain.mavenFound, true);
  assert.equal(health.data.versions.min, '1.16.5');
  assert.equal(health.data.versions.max, '1.21.11');
  const cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.firstRun, true);
  assert.equal(cfg.data.ai.configured, false);
  assert.equal(cfg.data.options.serverTypes.length, 3);
  assert.equal(cfg.data.options.mcVersions[0], '1.16.5');
  assert.equal(cfg.data.options.mcVersions.at(-1), '1.21.11');
  assert.equal(cfg.data.options.mcVersions.length, 30);
  assert.ok(!JSON.stringify(cfg.data).includes('apiKey'));
});

test('Rejestracja, logowanie, role i sesje', async () => {
  const bad = await req('POST', '/api/auth/register', { body: { username: 'ab', email: 'zly', password: 'krotkie' } });
  assert.equal(bad.status, 400);

  const regAdmin = await req('POST', '/api/auth/register', { body: { username: 'admin', email: 'Admin@Example.com', password: 'AdminPass123' } });
  assert.equal(regAdmin.status, 201, JSON.stringify(regAdmin.data));
  assert.equal(regAdmin.data.user.role, 'admin');
  assert.equal(regAdmin.data.firstAdmin, true);
  assert.ok(regAdmin.cookie.startsWith('cytrus_session='));
  adminCookie = regAdmin.cookie;

  const dup = await req('POST', '/api/auth/register', { body: { username: 'ADMIN', email: 'other@example.com', password: 'AdminPass123' } });
  assert.equal(dup.status, 409);

  const regAlice = await req('POST', '/api/auth/register', { body: { username: 'alice', email: 'alice@example.com', password: alicePassword } });
  assert.equal(regAlice.status, 201);
  assert.equal(regAlice.data.user.role, 'user');
  aliceCookie = regAlice.cookie;

  const regBob = await req('POST', '/api/auth/register', { body: { username: 'bob', email: 'bob@example.com', password: 'BobPass123' } });
  assert.equal(regBob.status, 201);
  assert.equal(regBob.data.user.role, 'user');
  bobCookie = regBob.cookie;

  const wrong = await req('POST', '/api/auth/login', { body: { identifier: 'alice', password: 'WrongPass123' } });
  assert.equal(wrong.status, 401);
  const wrongEmail = await req('POST', '/api/auth/login', { body: { identifier: 'nie-ma@example.com', password: 'WrongPass123' } });
  assert.equal(wrongEmail.status, 401);

  const me = await req('GET', '/api/auth/me', { cookie: adminCookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.username, 'admin');
  assert.equal(me.data.user.role, 'admin');
  const cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.data.firstRun, false);
  assert.equal(cfg.data.hasAdmin, true);

  const noAuth = await req('GET', '/api/account');
  assert.equal(noAuth.status, 401);
});

test('Ochrona panelu admina i cudzych danych', async () => {
  const aliceAdmin = await req('GET', '/api/admin/stats', { cookie: aliceCookie });
  assert.equal(aliceAdmin.status, 403);
  const aliceUsers = await req('GET', '/api/admin/users', { cookie: aliceCookie });
  assert.equal(aliceUsers.status, 403);
  const alicePutSettings = await req('PUT', '/api/admin/settings/ai', { cookie: aliceCookie, body: { provider: 'openai', baseUrl: 'https://x.test/v1', model: 'x', temperature: 0, maxTokens: 1000 } });
  assert.equal(alicePutSettings.status, 403);
  const alicePage = await req('GET', '/admin', { cookie: aliceCookie });
  assert.equal(alicePage.status, 403);
  assert.match(alicePage.data, /Brak dostępu/);
  const adminPage = await req('GET', '/admin', { cookie: adminCookie });
  assert.equal(adminPage.status, 200);
  const statsAnon = await req('GET', '/api/admin/stats');
  assert.equal(statsAnon.status, 401);
});

test('Konfiguracja AI: klucz szyfrowany, test połączenia, brak wycieku', async () => {
  const anon = await req('PUT', '/api/admin/settings/ai', { body: { provider: 'openai', baseUrl: 'https://x.test/v1', model: 'x', temperature: 0, maxTokens: 1000, apiKey: 'test-key-123456' } });
  assert.equal(anon.status, 401);
  const initial = await req('GET', '/api/admin/settings', { cookie: adminCookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.ai.configured, false);
  assert.equal(initial.data.ai.hasKey, false);

  const badUrl = await req('PUT', '/api/admin/settings/ai', { cookie: adminCookie, body: { provider: 'openai', baseUrl: 'ftp://zly', model: 'mock-model', temperature: 0.2, maxTokens: 4000, apiKey: 'test-key-123456' } });
  assert.equal(badUrl.status, 400);

  const put = await req('PUT', '/api/admin/settings/ai', { cookie: adminCookie, body: { provider: 'openai', baseUrl: globalThis.__MOCK_AI_URL, model: 'mock-model', temperature: 0.1, maxTokens: 8000, apiKey: 'test-key-123456' } });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal(put.data.ai.configured, true);
  assert.equal(put.data.ai.hasKey, true);
  assert.equal(put.data.ai.keyMasked, 'tes••••••••3456');
  assert.ok(!JSON.stringify(put.data).includes('test-key-123456'));
  assert.ok(put.data.ai.hasKey && !('apiKey' in put.data.ai));

  const storedEnc = getSetting('ai_api_key');
  assert.ok(storedEnc.startsWith('v1:'));
  assert.ok(!storedEnc.includes('test-key-123456'));
  assert.equal(getAiConfig().apiKey, 'test-key-123456');

  const got = await req('GET', '/api/admin/settings', { cookie: adminCookie });
  assert.equal(got.status, 200);
  assert.ok(!JSON.stringify(got.data).includes('test-key-123456'));
  assert.equal(got.data.ai.configured, true);

  const testConn = await req('POST', '/api/admin/settings/ai/test', { cookie: adminCookie });
  assert.equal(testConn.status, 200, JSON.stringify(testConn.data));
  assert.equal(testConn.data.ok, true);
  assert.equal(testConn.data.reply, 'OK');

  const cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.data.ai.configured, true);
  assert.equal(cfg.data.ai.model, 'mock-model');
});

test('Generowanie CytrusLogin: AI, prawdziwy Maven, JAR, ZIP i prywatność plików', { timeout: 300000 }, async () => {
  const bobGen = await req('POST', '/api/projects/generate', { cookie: bobCookie, body: { description: 'Plugin Boba na wiadomości powitalne', serverType: 'Paper', mcVersion: '1.21.4' } });
  assert.equal(bobGen.status, 202);
  const bobStatus = await waitForProject(bobCookie, bobGen.data.projectId);
  assert.equal(bobStatus.project.status, 'ready', JSON.stringify(bobStatus));

  const create = await req('POST', '/api/projects/generate', { cookie: aliceCookie, body: { description: LOGIN_DESCRIPTION, serverType: 'Paper', mcVersion: '1.21.4' } });
  assert.equal(create.status, 202, JSON.stringify(create.data));
  assert.ok(create.data.projectId);
  loginProjectId = create.data.projectId;

  const duplicate = await req('POST', '/api/projects/generate', { cookie: aliceCookie, body: { description: LOGIN_DESCRIPTION, serverType: 'Paper', mcVersion: '1.21.4' } });
  assert.equal(duplicate.status, 409);

  const status = await waitForProject(aliceCookie, loginProjectId);
  assert.equal(status.project.status, 'ready', JSON.stringify(status));
  assert.equal(status.latestGeneration.status, 'success', JSON.stringify(status));
  assert.equal(status.latestBuild.status, 'success');
  assert.equal(status.hasSuccessfulBuild, true);

  const detailRes = await req('GET', `/api/projects/${loginProjectId}`, { cookie: aliceCookie });
  assert.equal(detailRes.status, 200);
  const detail = detailRes.data;
  assert.equal(detail.project.name, 'CytrusLogin');
  assert.equal(detail.project.artifactName, 'CytrusLogin');
  assert.equal(detail.project.mainClass, 'pl.cytruscode.login.CytrusLoginPlugin');
  assert.equal(detail.project.status, 'ready');
  assert.equal(detail.project.active, false);
  assert.equal(detail.project.lastError, null);
  assert.equal(detail.builds.length, 1);
  assert.equal(detail.generations.length, 1);
  const build = detail.builds[0];
  loginBuildV1Id = build.id;
  assert.equal(build.status, 'success');
  assert.equal(build.versionNo, 1);
  assert.ok(build.jarSize > 5000, 'JAR should be a real archive');
  assert.equal(build.jarUrl, `/api/builds/${build.id}/download/jar`);
  assert.ok(build.log.includes('BUILD SUCCESS'));
  assert.ok(build.log.includes('mvn'));
  assert.equal(detail.latestSuccess.id, build.id);

  const paths = detail.files.map((f) => f.path);
  for (const required of [
    'src/main/resources/plugin.yml', 'src/main/resources/config.yml', 'src/main/resources/messages.yml',
    'src/main/java/pl/cytruscode/login/CytrusLoginPlugin.java',
    'src/main/java/pl/cytruscode/login/AccountManager.java',
    'src/main/java/pl/cytruscode/login/Messages.java',
    'src/main/java/pl/cytruscode/login/RegisterCommand.java',
    'src/main/java/pl/cytruscode/login/LoginCommand.java',
    'src/main/java/pl/cytruscode/login/PlayerListener.java'
  ]) assert.ok(paths.includes(required), `Brak pliku ${required}`);
  assert.ok(!paths.some((p) => p === 'pom.xml' || p.endsWith('/pom.xml')));
  const pluginYml = detail.files.find((f) => f.path === 'src/main/resources/plugin.yml').content;
  assert.match(pluginYml, /main: pl\.cytruscode\.login\.CytrusLoginPlugin/);
  assert.match(pluginYml, /register:/);
  assert.match(pluginYml, /login:/);
  assert.match(pluginYml, /api-version: ['"]?1\.21/);
  assert.match(detail.files.find((f) => f.path.endsWith('AccountManager.java')).content, /PBKDF2WithHmacSHA256/);
  assert.match(detail.files.find((f) => f.path.endsWith('config.yml')).content, /session-timeout-seconds/);
  assert.match(detail.files.find((f) => f.path.endsWith('messages.yml')).content, /register:/);

  const createReq = aiRequests.find((r) => r.body.messages?.some((m) => m.content?.includes(LOGIN_DESCRIPTION)));
  assert.ok(createReq, 'AI should receive the user description');
  assert.equal(createReq.auth, 'Bearer test-key-123456');
  assert.ok(createReq.body.messages[0].content.includes('Paper'));
  assert.ok(createReq.body.messages[0].content.includes('1.21.4'));

  const jarRes = await req('GET', build.jarUrl, { cookie: aliceCookie, binary: true });
  assert.equal(jarRes.status, 200);
  assert.equal(jarRes.buffer.subarray(0, 2).toString(), 'PK');
  assert.ok(jarRes.buffer.length > 5000);
  assert.match(jarRes.headers.get('content-disposition') || '', /CytrusLogin\.jar/);
  const jarEntries = jarList(jarRes.buffer, 'CytrusLogin.jar');
  assert.ok(jarEntries.includes('plugin.yml'));
  for (const cls of ['CytrusLoginPlugin.class', 'AccountManager.class', 'Messages.class', 'RegisterCommand.class', 'LoginCommand.class', 'PlayerListener.class']) {
    assert.ok(jarEntries.some((e) => e.endsWith('/' + cls)), `Brak klasy ${cls} w JAR`);
  }
  assert.ok(jarEntries.filter((e) => e.endsWith('.class')).length >= 10);

  const zipRes = await req('GET', build.sourceUrl, { cookie: aliceCookie, binary: true });
  assert.equal(zipRes.status, 200);
  assert.equal(zipRes.buffer.subarray(0, 2).toString(), 'PK');
  const zipEntries = jarList(zipRes.buffer, 'CytrusLogin-sources.zip');
  assert.ok(zipEntries.includes('pom.xml'));
  assert.ok(zipEntries.includes('src/main/java/pl/cytruscode/login/CytrusLoginPlugin.java'));
  assert.ok(zipEntries.includes('src/main/resources/plugin.yml'));
  assert.ok(!zipEntries.some((e) => e.endsWith('.class')));

  // Prywatność plików i projektów
  const anonJar = await req('GET', build.jarUrl, { binary: true });
  assert.equal(anonJar.status, 401);
  const bobJar = await req('GET', build.jarUrl, { cookie: bobCookie, binary: true });
  assert.equal(bobJar.status, 404);
  const bobZip = await req('GET', build.sourceUrl, { cookie: bobCookie, binary: true });
  assert.equal(bobZip.status, 404);
  const bobDetail = await req('GET', `/api/projects/${loginProjectId}`, { cookie: bobCookie });
  assert.equal(bobDetail.status, 404);
  const bobEdit = await req('POST', `/api/projects/${loginProjectId}/edit`, { cookie: bobCookie, body: { instruction: 'Dodaj komendę /spawn' } });
  assert.equal(bobEdit.status, 404);
  const bobDelete = await req('DELETE', `/api/projects/${loginProjectId}`, { cookie: bobCookie });
  assert.equal(bobDelete.status, 404);
  const bobStatusCheck = await req('GET', `/api/projects/${loginProjectId}/status`, { cookie: bobCookie });
  assert.equal(bobStatusCheck.status, 404);

  const aliceProjects = await req('GET', '/api/projects', { cookie: aliceCookie });
  assert.ok(aliceProjects.data.projects.some((p) => p.id === loginProjectId && p.name === 'CytrusLogin' && p.latestSuccess));
  const bobProjects = await req('GET', '/api/projects', { cookie: bobCookie });
  assert.ok(!bobProjects.data.projects.some((p) => p.id === loginProjectId));

  const buildList = await req('GET', '/api/builds', { cookie: aliceCookie });
  assert.ok(buildList.data.builds.some((b) => b.id === build.id && b.status === 'success'));
  const history = await req('GET', '/api/generations', { cookie: aliceCookie });
  assert.ok(history.data.generations.some((g) => g.projectId === loginProjectId && g.status === 'success'));
});

test('Edycja przez rozmowę: /spawn dodany do istniejącego projektu i nowy JAR', { timeout: 300000 }, async () => {
  const beforeCount = aiRequests.length;
  const edit = await req('POST', `/api/projects/${loginProjectId}/edit`, { cookie: aliceCookie, body: { instruction: 'Dodaj komendę /spawn' } });
  assert.equal(edit.status, 202, JSON.stringify(edit.data));
  assert.equal(edit.data.mode, 'edit');
  const status = await waitForProject(aliceCookie, loginProjectId);
  assert.equal(status.project.status, 'ready', JSON.stringify(status));
  assert.equal(status.latestBuild.status, 'success');
  assert.equal(status.latestBuild.versionNo, 2);
  assert.equal(status.latestGeneration.mode, 'edit');

  const detail = (await req('GET', `/api/projects/${loginProjectId}`, { cookie: aliceCookie })).data;
  assert.equal(detail.builds.length, 2);
  const v2 = detail.builds[0];
  loginBuildV2Id = v2.id;
  assert.equal(v2.versionNo, 2);
  assert.equal(v2.status, 'success');
  assert.equal(detail.builds[1].id, loginBuildV1Id);

  const paths = detail.files.map((f) => f.path);
  assert.ok(paths.includes('src/main/java/pl/cytruscode/login/SpawnCommand.java'));
  // Pliki z pierwotnego projektu muszą nadal istnieć (edycja, nie generowanie od zera).
  for (const old of ['LoginCommand.java', 'RegisterCommand.java', 'PlayerListener.java', 'AccountManager.java', 'Messages.java', 'config.yml', 'messages.yml']) {
    assert.ok(paths.some((p) => p.endsWith(old)), `Edycja usunęła plik ${old}`);
  }
  assert.equal(detail.files.length, 10);
  const main = detail.files.find((f) => f.path.endsWith('CytrusLoginPlugin.java')).content;
  assert.match(main, /register\("spawn", new SpawnCommand\(this\)\)/);
  const pluginYml = detail.files.find((f) => f.path === 'src/main/resources/plugin.yml').content;
  assert.match(pluginYml, /spawn:/);
  assert.match(pluginYml, /cytruslogin\.spawn/);
  assert.match(pluginYml, /version: 1\.1\.0/);
  assert.match(detail.files.find((f) => f.path.endsWith('messages.yml')).content, /spawn:/);
  assert.ok(detail.files.find((f) => f.path.endsWith('config.yml')).content.includes('spawn:'));

  const editReq = aiRequests.slice(beforeCount).find((r) => r.body.messages?.some((m) => m.content?.includes('TRYB: EDYCJA ISTNIEJĄCEGO PROJEKTU')));
  assert.ok(editReq, 'AI should receive edit mode prompt');
  const editUserMsg = editReq.body.messages.find((m) => m.role === 'user').content;
  assert.ok(editUserMsg.includes('Dodaj komendę /spawn'));
  assert.ok(editUserMsg.includes('LoginCommand.java'), 'AI prompt should include existing files');
  assert.ok(editUserMsg.includes('messages.yml'));
  assert.ok(editUserMsg.includes('Nie zaczynaj od zera'));

  const jarRes = await req('GET', v2.jarUrl, { cookie: aliceCookie, binary: true });
  assert.equal(jarRes.status, 200);
  assert.match(jarRes.headers.get('content-disposition') || '', /CytrusLogin-v2\.jar/);
  const entries = jarList(jarRes.buffer, 'CytrusLogin-v2.jar');
  assert.ok(entries.some((e) => e.endsWith('/SpawnCommand.class')));
  assert.ok(entries.some((e) => e.endsWith('/LoginCommand.class')));
  assert.ok(entries.some((e) => e.endsWith('/CytrusLoginPlugin.class')));
  assert.ok(jarRes.buffer.length > 5000);

  const oldJar = await req('GET', detail.builds[1].jarUrl, { cookie: aliceCookie, binary: true });
  assert.equal(oldJar.status, 200);
  assert.match(oldJar.headers.get('content-disposition') || '', /CytrusLogin\.jar/);
  assert.ok(!jarList(oldJar.buffer, 'old-CytrusLogin.jar').some((e) => e.endsWith('/SpawnCommand.class')));
});

test('Automatyczna naprawa błędów kompilacji przez AI', { timeout: 300000 }, async () => {
  const beforeCount = aiRequests.length;
  const create = await req('POST', '/api/projects/generate', { cookie: aliceCookie, body: { description: 'AUTOFIX plugin testowy z celowym bledem kompilacji', serverType: 'Paper', mcVersion: '1.21.4' } });
  assert.equal(create.status, 202, JSON.stringify(create.data));
  autoFixProjectId = create.data.projectId;
  const status = await waitForProject(aliceCookie, autoFixProjectId);
  assert.equal(status.project.status, 'ready', JSON.stringify(status));
  assert.equal(status.latestBuild.status, 'success');

  const detail = (await req('GET', `/api/projects/${autoFixProjectId}`, { cookie: aliceCookie })).data;
  const build = detail.builds[0];
  assert.equal(build.status, 'success');
  assert.ok(build.log.includes('Automatyczna naprawa przez AI: próba 1/2'), 'Log powinien zawierać informację o automatycznej naprawie');
  assert.ok(build.log.includes('BUILD SUCCESS'));
  assert.match(detail.files.find((f) => f.path.endsWith('AutoFixPlugin.java')).content, /int working = 1;/);
  assert.ok(!detail.files.find((f) => f.path.endsWith('AutoFixPlugin.java')).content.includes('int broken = ;'));

  const reqs = aiRequests.slice(beforeCount);
  const fixReq = reqs.find((r) => r.body.messages?.some((m) => m.content?.includes('TRYB: NAPRAWA BŁĘDÓW KOMPILACJI')));
  assert.ok(fixReq, 'AI should receive compile errors for automatic repair');
  const fixMsg = fixReq.body.messages.find((m) => m.role === 'user').content;
  assert.ok(fixMsg.includes('BŁĘDY KOMPILACJI'));
  assert.ok(fixMsg.includes('AutoFixPlugin.java'));
  const jarRes = await req('GET', build.jarUrl, { cookie: aliceCookie, binary: true });
  assert.equal(jarRes.status, 200);
  assert.ok(jarList(jarRes.buffer, 'AutoFixPlugin.jar').some((e) => e.endsWith('/AutoFixPlugin.class')));
});

test('Panel admina: rangi, blokady, administratorzy, reset hasła, logi', { timeout: 60000 }, async () => {
  const list = await req('GET', '/api/admin/users', { cookie: adminCookie });
  assert.equal(list.status, 200);
  const byName = Object.fromEntries(list.data.users.map((u) => [u.username, u]));
  assert.equal(byName.alice.role, 'user');
  assert.equal(byName.bob.role, 'user');
  assert.ok(byName.alice.projectsCount >= 2);

  const search = await req('GET', '/api/admin/users?search=ali&role=user&rank=Brak', { cookie: adminCookie });
  assert.equal(search.data.users.length, 1);
  assert.equal(search.data.users[0].username, 'alice');

  // Rangi
  const rankUp = await req('PATCH', `/api/admin/users/${byName.alice.id}`, { cookie: adminCookie, body: { rank: 'VIP' } });
  assert.equal(rankUp.status, 200, JSON.stringify(rankUp.data));
  assert.equal(rankUp.data.user.rank, 'VIP');
  assert.equal((await req('GET', '/api/auth/me', { cookie: aliceCookie })).data.user.rank, 'VIP');
  const badRank = await req('PATCH', `/api/admin/users/${byName.alice.id}`, { cookie: adminCookie, body: { rank: 'SUPER' } });
  assert.equal(badRank.status, 400);
  const rankDown = await req('PATCH', `/api/admin/users/${byName.alice.id}`, { cookie: adminCookie, body: { rank: 'Brak' } });
  assert.equal(rankDown.status, 200);
  assert.equal(rankDown.data.user.rank, 'Brak');

  // Zabezpieczenia: własne konto i ostatni admin
  const selfBlock = await req('PATCH', `/api/admin/users/${byName.admin.id}`, { cookie: adminCookie, body: { status: 'blocked' } });
  assert.equal(selfBlock.status, 400);
  const selfDemote = await req('PATCH', `/api/admin/users/${byName.admin.id}`, { cookie: adminCookie, body: { role: 'user' } });
  assert.equal(selfDemote.status, 400);

  // Blokowanie i odblokowanie
  const block = await req('PATCH', `/api/admin/users/${byName.bob.id}`, { cookie: adminCookie, body: { status: 'blocked' } });
  assert.equal(block.status, 200, JSON.stringify(block.data));
  assert.equal(block.data.user.status, 'blocked');
  const bobMeBlocked = await req('GET', '/api/auth/me', { cookie: bobCookie });
  assert.equal(bobMeBlocked.status, 401);
  const bobLoginBlocked = await req('POST', '/api/auth/login', { body: { identifier: 'bob', password: 'BobPass123' } });
  assert.equal(bobLoginBlocked.status, 403);
  const bobDataBlocked = await req('GET', '/api/projects', { cookie: bobCookie });
  assert.equal(bobDataBlocked.status, 401);
  const blockedList = await req('GET', '/api/admin/users?status=blocked', { cookie: adminCookie });
  assert.ok(blockedList.data.users.some((u) => u.username === 'bob'));

  const unblock = await req('PATCH', `/api/admin/users/${byName.bob.id}`, { cookie: adminCookie, body: { status: 'active' } });
  assert.equal(unblock.status, 200);
  const bobLogin = await req('POST', '/api/auth/login', { body: { identifier: 'bob@example.com', password: 'BobPass123' } });
  assert.equal(bobLogin.status, 200, JSON.stringify(bobLogin.data));
  bobCookie = bobLogin.cookie;

  // Administratorzy
  const promote = await req('PATCH', `/api/admin/users/${byName.bob.id}`, { cookie: adminCookie, body: { role: 'admin' } });
  assert.equal(promote.status, 200);
  assert.equal(promote.data.user.role, 'admin');
  const bobAdmin = await req('GET', '/api/admin/stats', { cookie: bobCookie });
  assert.equal(bobAdmin.status, 200);
  const demote = await req('PATCH', `/api/admin/users/${byName.bob.id}`, { cookie: adminCookie, body: { role: 'user' } });
  assert.equal(demote.status, 200);
  const bobAfterDemote = await req('GET', '/api/admin/stats', { cookie: bobCookie });
  assert.equal(bobAfterDemote.status, 403);

  // Zarządzanie użytkownikami: e-mail + reset hasła
  const updateProfile = await req('PATCH', `/api/admin/users/${byName.alice.id}`, { cookie: adminCookie, body: { email: 'alice.nowa@example.com' } });
  assert.equal(updateProfile.status, 200);
  assert.equal(updateProfile.data.user.email, 'alice.nowa@example.com');
  const reset = await req('PATCH', `/api/admin/users/${byName.alice.id}`, { cookie: adminCookie, body: { newPassword: 'NewAlicePass9' } });
  assert.equal(reset.status, 200);
  alicePassword = 'NewAlicePass9';
  assert.equal((await req('GET', '/api/auth/me', { cookie: aliceCookie })).status, 401);
  assert.equal((await req('POST', '/api/auth/login', { body: { identifier: 'alice', password: 'AlicePass123' } })).status, 401);
  const aliceLoginNew = await req('POST', '/api/auth/login', { body: { identifier: 'alice.nowa@example.com', password: alicePassword } });
  assert.equal(aliceLoginNew.status, 200);
  aliceCookie = aliceLoginNew.cookie;
  const aliceProjectsStill = await req('GET', '/api/projects', { cookie: aliceCookie });
  assert.ok(aliceProjectsStill.data.projects.some((p) => p.id === loginProjectId));

  // Historia generowania i logi
  const gens = await req('GET', '/api/admin/generations?search=CytrusLogin', { cookie: adminCookie });
  assert.equal(gens.status, 200);
  assert.ok(gens.data.generations.length >= 2);
  assert.ok(gens.data.generations.some((g) => g.username === 'alice'));
  assert.ok(gens.data.generations.some((g) => g.mode === 'edit' && g.versionNo === 2));
  const failedFilter = await req('GET', '/api/admin/generations?status=failed', { cookie: adminCookie });
  assert.equal(failedFilter.status, 200);
  assert.ok(failedFilter.data.generations.every((g) => g.status === 'failed'));
  const logs = await req('GET', '/api/admin/logs?action=admin.user_update&limit=100', { cookie: adminCookie });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.logs.some((l) => l.details.includes('reset hasła')));
  assert.ok(logs.data.logs.some((l) => l.details.includes('ranga')));
  assert.ok(logs.data.logs.every((l) => l.action === 'admin.user_update'));
  const loginLogs = await req('GET', '/api/admin/logs?search=login_failed', { cookie: adminCookie });
  assert.ok(loginLogs.data.logs.some((l) => l.action === 'auth.login_failed'));
  const aliceLogs = await req('GET', '/api/admin/logs', { cookie: aliceCookie });
  assert.equal(aliceLogs.status, 403);
});

test('Ustawienia generatora i całej aplikacji działają w praktyce', { timeout: 60000 }, async () => {
  const badGen = await req('PUT', '/api/admin/settings/generator', { cookie: adminCookie, body: { defaultServer: 'Paper', defaultVersion: '1.21.4', maxFixAttempts: 9, compileTimeout: 240, maxFiles: 80, maxTotalKb: 512 } });
  assert.equal(badGen.status, 400);
  const genPut = await req('PUT', '/api/admin/settings/generator', { cookie: adminCookie, body: { defaultServer: 'Spigot', defaultVersion: '1.20.4', maxFixAttempts: 1, compileTimeout: 180, maxFiles: 60, maxTotalKb: 400 } });
  assert.equal(genPut.status, 200, JSON.stringify(genPut.data));
  assert.equal(genPut.data.generator.defaultServer, 'Spigot');
  assert.equal(genPut.data.generator.defaultVersion, '1.20.4');
  assert.equal(genPut.data.generator.maxFixAttempts, 1);
  assert.equal(genPut.data.generator.compileTimeout, 180);
  assert.equal(genPut.data.generator.maxFiles, 60);
  assert.equal(genPut.data.generator.maxTotalKb, 400);
  let cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.data.defaults.serverType, 'Spigot');
  assert.equal(cfg.data.defaults.mcVersion, '1.20.4');
  assert.equal(cfg.data.defaults.maxFixAttempts, 1);
  assert.equal(getSetting('gen_default_server'), 'Spigot');

  const badApp = await req('PUT', '/api/admin/settings/app', { cookie: adminCookie, body: { name: 'A', tagline: '', registrationEnabled: true, supportEmail: 'zly', footerText: '' } });
  assert.equal(badApp.status, 400);
  const appPut = await req('PUT', '/api/admin/settings/app', { cookie: adminCookie, body: { name: 'CytrusCode Test Lab', tagline: 'Nowe hasło testowe', registrationEnabled: false, supportEmail: 'pomoc@example.com', footerText: 'Stopka testowa 2026' } });
  assert.equal(appPut.status, 200, JSON.stringify(appPut.data));
  cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.data.app.name, 'CytrusCode Test Lab');
  assert.equal(cfg.data.app.tagline, 'Nowe hasło testowe');
  assert.equal(cfg.data.app.registrationEnabled, false);
  assert.equal(cfg.data.app.supportEmail, 'pomoc@example.com');
  assert.equal(cfg.data.app.footerText, 'Stopka testowa 2026');
  const regDisabled = await req('POST', '/api/auth/register', { body: { username: 'charlie', email: 'charlie@example.com', password: 'CharliePass123' } });
  assert.equal(regDisabled.status, 403);
  assert.equal(regDisabled.data.code, 'REGISTRATION_DISABLED');

  const appOn = await req('PUT', '/api/admin/settings/app', { cookie: adminCookie, body: { name: 'CytrusCode Plugin AI', tagline: 'Opisz plugin po polsku. Odbierz gotowy plik .JAR.', registrationEnabled: true, supportEmail: '', footerText: 'CytrusCode Plugin AI © 2026' } });
  assert.equal(appOn.status, 200);
  const regCharlie = await req('POST', '/api/auth/register', { body: { username: 'charlie', email: 'charlie@example.com', password: 'CharliePass123' } });
  assert.equal(regCharlie.status, 201);
  assert.equal(regCharlie.data.user.role, 'user');
  charlieCookie = regCharlie.cookie;
});

test('Konto: profil, hasło, wylogowanie innych sesji, usunięcie konta', async () => {
  const p = await req('PATCH', '/api/account/profile', { cookie: charlieCookie, body: { username: 'charlie2', email: 'charlie2@example.com' } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.user.username, 'charlie2');
  assert.equal((await req('GET', '/api/auth/me', { cookie: charlieCookie })).data.user.email, 'charlie2@example.com');

  const wrong = await req('POST', '/api/account/password', { cookie: charlieCookie, body: { currentPassword: 'ZleHaslo123', newPassword: 'CharlieNew123' } });
  assert.equal(wrong.status, 400);
  const weak = await req('POST', '/api/account/password', { cookie: charlieCookie, body: { currentPassword: 'CharliePass123', newPassword: 'krotkie' } });
  assert.equal(weak.status, 400);
  const second = await req('POST', '/api/auth/login', { body: { identifier: 'charlie2', password: 'CharliePass123' } });
  assert.equal(second.status, 200);
  const changed = await req('POST', '/api/account/password', { cookie: charlieCookie, body: { currentPassword: 'CharliePass123', newPassword: 'CharlieNew123' } });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  assert.equal(changed.data.revokedSessions, 1);
  assert.equal((await req('GET', '/api/auth/me', { cookie: charlieCookie })).status, 200);
  assert.equal((await req('GET', '/api/auth/me', { cookie: second.cookie })).status, 401);
  assert.equal((await req('POST', '/api/auth/login', { body: { identifier: 'charlie2', password: 'CharliePass123' } })).status, 401);
  const third = await req('POST', '/api/auth/login', { body: { identifier: 'charlie2', password: 'CharlieNew123' } });
  assert.equal(third.status, 200);
  const logoutOthers = await req('POST', '/api/account/logout-others', { cookie: charlieCookie });
  assert.equal(logoutOthers.status, 200);
  assert.ok(logoutOthers.data.revokedSessions >= 1);
  assert.equal((await req('GET', '/api/auth/me', { cookie: third.cookie })).status, 401);
  assert.equal((await req('GET', '/api/auth/me', { cookie: charlieCookie })).status, 200);

  const overview = await req('GET', '/api/account', { cookie: charlieCookie });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.user.username, 'charlie2');
  assert.ok(Array.isArray(overview.data.activity));

  const delWrong = await req('DELETE', '/api/account', { cookie: charlieCookie, body: { password: 'ZleHaslo123' } });
  assert.equal(delWrong.status, 400);
  const del = await req('DELETE', '/api/account', { cookie: charlieCookie, body: { password: 'CharlieNew123' } });
  assert.equal(del.status, 200);
  assert.equal((await req('GET', '/api/auth/me', { cookie: charlieCookie })).status, 401);
  assert.equal((await req('POST', '/api/auth/login', { body: { identifier: 'charlie2', password: 'CharlieNew123' } })).status, 401);
  const adminUsers = await req('GET', '/api/admin/users', { cookie: adminCookie });
  assert.ok(!adminUsers.data.users.some((u) => u.username === 'charlie2'));
  const adminDeleteSelf = await req('DELETE', '/api/admin/users/1', { cookie: adminCookie });
  assert.equal(adminDeleteSelf.status, 404);
});

test('Wylogowanie unieważnia sesję, a statystyki i logi są spójne', async () => {
  const bobLogout = await req('POST', '/api/auth/logout', { cookie: bobCookie });
  assert.equal(bobLogout.status, 200);
  assert.equal((await req('GET', '/api/auth/me', { cookie: bobCookie })).status, 401);
  const bobAfter = await req('GET', '/api/projects', { cookie: bobCookie });
  assert.equal(bobAfter.status, 401);

  const stats = await req('GET', '/api/admin/stats', { cookie: adminCookie });
  assert.equal(stats.status, 200);
  const t = stats.data.totals;
  assert.equal(t.users, 3); // admin, alice, bob (charlie usunięty)
  assert.equal(t.admins, 1);
  assert.equal(t.blockedUsers, 0);
  assert.equal(t.projects, 3); // CytrusLogin, AutoFixPlugin, plugin Boba
  assert.equal(t.buildsSuccess, 4); // login v1, login v2, autofix, plugin Boba
  assert.equal(t.generationsSuccess, 4);
  assert.equal(t.buildsFailed, 0);
  assert.ok(t.jarsBytes > 10000);
  assert.equal(stats.data.byDay.length, 7);
  assert.ok(stats.data.byDay.reduce((n, d) => n + d.total, 0) >= 4);
  assert.equal(stats.data.system.aiConfigured, true);
  assert.equal(stats.data.system.toolchain.ready, true);
  assert.ok(stats.data.system.versions.count === 30);
  assert.ok(stats.data.recentGenerations.length >= 4);
  assert.ok(stats.data.recentLogs.length >= 1);
  assert.ok(!JSON.stringify(stats.data).includes('test-key-123456'));

  const accountStats = await req('GET', '/api/account', { cookie: aliceCookie });
  assert.equal(accountStats.data.stats.successfulBuilds, 3);
  assert.equal(accountStats.data.stats.projects, 2);
  assert.ok(accountStats.data.stats.jarBytes > 10000);
});

test('Brak klucza AI blokuje generowanie z jasnym komunikatem, reszta działa', async () => {
  const clear = await req('PUT', '/api/admin/settings/ai', { cookie: adminCookie, body: { provider: 'openai', baseUrl: globalThis.__MOCK_AI_URL, model: 'mock-model', temperature: 0.1, maxTokens: 8000, clearKey: true } });
  assert.equal(clear.status, 200, JSON.stringify(clear.data));
  assert.equal(clear.data.ai.hasKey, false);
  assert.equal(clear.data.ai.configured, false);
  assert.equal(getSetting('ai_api_key'), '');
  const cfg = await req('GET', '/api/public/config');
  assert.equal(cfg.data.ai.configured, false);
  assert.equal(cfg.data.ai.reason, 'Brak klucza API.');
  const testNoKey = await req('POST', '/api/admin/settings/ai/test', { cookie: adminCookie });
  assert.equal(testNoKey.status, 400);
  const gen = await req('POST', '/api/projects/generate', { cookie: aliceCookie, body: { description: 'Kolejny plugin testowy bez klucza API', serverType: 'Paper', mcVersion: '1.21.4' } });
  assert.equal(gen.status, 503);
  assert.equal(gen.data.code, 'AI_NOT_CONFIGURED');
  assert.match(gen.data.error, /AI nie jest skonfigurowane|klucz API/i);
  const editNoAi = await req('POST', `/api/projects/${loginProjectId}/edit`, { cookie: aliceCookie, body: { instruction: 'Dodaj komendę /dom' } });
  assert.equal(editNoAi.status, 503);
  // Reszta aplikacji działa bez AI
  assert.equal((await req('GET', '/api/projects', { cookie: aliceCookie })).status, 200);
  const jar = await req('GET', `/api/builds/${loginBuildV2Id}/download/jar`, { cookie: aliceCookie, binary: true });
  assert.equal(jar.status, 200);
  assert.equal((await req('GET', '/api/admin/logs', { cookie: adminCookie })).status, 200);
});

test('Odrzucenie niebezpiecznych ścieżek i złego JSON od AI', async () => {
  // Przywracamy klucz, aby przejść walidację AI, i sprawdzamy ochronę przed path traversal.
  const cfg = await req('GET', '/api/admin/settings', { cookie: adminCookie });
  assert.equal(cfg.data.ai.hasKey, false);
  const put = await req('PUT', '/api/admin/settings/ai', { cookie: adminCookie, body: { provider: 'openai', baseUrl: globalThis.__MOCK_AI_URL, model: 'mock-model', temperature: 0.1, maxTokens: 8000, apiKey: 'test-key-123456' } });
  assert.equal(put.status, 200);

  const before = aiRequests.length;
  // Opis "BADPATH" powoduje odpowiedź z pominięciem zabezpieczeń: path traversal i brak plugin.yml.
  // Mock nie ma osobnej gałęzi, więc sprawdzamy walidator bezpośrednio.
  const { normalizeProjectOutput, parseAiJson } = await import('../server/services/generator.js');
  assert.throws(() => parseAiJson('To nie jest JSON'), /formacie JSON|niepoprawny JSON/);
  assert.throws(() => parseAiJson('{"files": ['), /formacie JSON|niepoprawny JSON/);
  const limits = { maxFiles: 80, maxBytes: 512 * 1024 };
  assert.throws(() => normalizeProjectOutput({
    name: 'Zly', files: [{ path: '../../etc/passwd', content: 'x' }]
  }, { existing: { files: [] }, mcVersion: '1.21.4', limits }), /niebezpieczną|Niedozwoloną/i);
  assert.throws(() => normalizeProjectOutput({
    name: 'Zly', files: [{ path: 'src/main/resources/plugin.yml', content: 'name: Zly\nmain: a.b.Main\n' }]
  }, { existing: { files: [] }, mcVersion: '1.21.4', limits }), /klasy głównej|Nie utworzył/);
  const normalized = normalizeProjectOutput({
    name: 'My Plugin!', artifactName: 'My Plugin!', mainClass: 'pl.test.Main',
    files: [
      { path: 'plugin.yml', content: 'name: My Plugin!\nversion: 1.0\nmain: pl.test.Main\n' },
      { path: 'src/main/java/pl/test/Main.java', content: 'package pl.test; public class Main extends org.bukkit.plugin.java.JavaPlugin {}' }
    ]
  }, { existing: { files: [] }, mcVersion: '1.16.5', limits });
  assert.equal(normalized.name, 'MyPlugin');
  assert.equal(normalized.artifactName, 'MyPlugin');
  assert.equal(normalized.files.length, 2);
  assert.ok(normalized.files.some((f) => f.path === 'src/main/resources/plugin.yml'));
  assert.match(normalized.files.find((f) => f.path.endsWith('plugin.yml')).content, /api-version: ['"]?1\.16/);
  assert.equal(aiRequests.length, before);
});
