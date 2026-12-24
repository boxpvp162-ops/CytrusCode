#!/usr/bin/env node
/**
 * Test kompilacji minimalnego pluginu dla wybranych celow (Paper / Purpur / Spigot, 1.16.5 - 1.21.11).
 * Uruchom: JAVA_HOME=... MAVEN_BIN=... node scripts/compile-fixture.mjs
 * Opcjonalnie wlasne cele: node scripts/compile-fixture.mjs Paper:1.21.11 Spigot:1.16.5
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { apiVersionFor, javaVersionFor } from '../server/config.js';
import { generatePom, writeBuildWorkspace, compileWorkspace, validateJar, BuildError } from '../server/services/maven.js';

const DEFAULT_TARGETS = [
  'Paper:1.16.5',
  'Paper:1.21.11',
  'Purpur:1.17',
  'Purpur:1.20.3',
  'Purpur:1.21.2',
  'Spigot:1.16.5',
  'Spigot:1.20.4',
  'Spigot:1.21.11'
];

const targets = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_TARGETS;
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cytruscode-matrix-'));
let failed = 0;

for (const target of targets) {
  const [serverType, mcVersion] = target.split(':');
  if (!serverType || !mcVersion) { console.error(`Zly cel: ${target}`); failed += 1; continue; }
  const artifactName = `Matrix${serverType}${mcVersion.replace(/\./g, '')}`;
  const pom = generatePom({ artifactName, serverType, mcVersion });
  const files = [
    {
      path: 'src/main/resources/plugin.yml',
      content: `name: ${artifactName}\nversion: 1.0.0\nmain: pl.cytruscode.matrix.MatrixPlugin\napi-version: '${apiVersionFor(mcVersion)}'\nauthor: CytrusCode\ndescription: Test kompilacji\n`
    },
    {
      path: 'src/main/java/pl/cytruscode/matrix/MatrixPlugin.java',
      content: `package pl.cytruscode.matrix;

import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.plugin.java.JavaPlugin;

public final class MatrixPlugin extends JavaPlugin {
    @Override
    public void onEnable() {
        getLogger().info("Matrix plugin wystartowal dla ${serverType} ${mcVersion}");
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        sender.sendMessage("OK");
        return true;
    }
}
`
    }
  ];
  const buildId = `${serverType}-${mcVersion}`.replace(/[^A-Za-z0-9]/g, '');
  const ws = writeBuildWorkspace({ buildId, pomXml: pom.xml, files });
  const started = Date.now();
  try {
    const res = await compileWorkspace({ workspaceDir: ws, artifactName, timeoutMs: 300000 });
    if (!res.ok) {
      console.log(`FAIL ${serverType} ${mcVersion} (${pom.dep.groupId}:${pom.dep.artifactId}:${pom.dep.version}, Java ${pom.java}) — ${res.error}`);
      console.log(res.log.slice(-2500));
      failed += 1;
    } else {
      const info = await validateJar(res.jarFile);
      console.log(`OK   ${serverType.padEnd(6)} ${mcVersion.padEnd(7)} Java ${String(pom.java).padEnd(2)} ${pom.dep.groupId}:${pom.dep.artifactId}:${pom.dep.version} -> ${Math.round(info.size / 1024)} KB, ${info.classCount} klas, ${((Date.now() - started) / 1000).toFixed(1)} s${pom.dep.fallback ? ' [fallback]' : ''}`);
    }
  } catch (err) {
    console.log(`FAIL ${serverType} ${mcVersion} — ${err instanceof BuildError ? err.message : err.message}`);
    failed += 1;
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(failed === 0 ? `\nWszystkie cele (${targets.length}) skompilowane poprawnie.` : `\nNieudane cele: ${failed}/${targets.length}.`);
process.exit(failed === 0 ? 0 : 1);
