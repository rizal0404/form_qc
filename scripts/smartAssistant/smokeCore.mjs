import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPortableCore } from './runtimeAssertions.mjs';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const artifactRoot = path.join(repoRoot, '.tmp', 'smart-assistant-core');
const options = new Set(process.argv.slice(2));
const validOptions = new Set(['--node-only', '--artifact-only', '--container', '--require-deno', '--require-container']);
const unknownOption = [...options].find((option) => !validOptions.has(option));
const gates = [];

function run(command, args, timeout = 60_000, environment = process.env) {
  return spawnSync(command, args, { cwd: repoRoot, encoding: 'utf8', timeout, env: environment });
}

function successful(result) {
  return !result.error && result.status === 0;
}

function reportFailure(result) {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

async function smoke() {
  if (unknownOption) throw new Error(`Unknown smoke option: ${unknownOption}`);
  if (options.has('--node-only') && options.has('--require-deno')) {
    throw new Error('--node-only cannot be combined with --require-deno.');
  }
  if (!options.has('--artifact-only')) {
    const manifest = JSON.parse(await readFile(path.join(artifactRoot, 'artifact-manifest.json'), 'utf8'));
    if (!Array.isArray(manifest.sources) || manifest.sources.length === 0) {
      throw new Error('Core build source manifest is missing.');
    }
    for (const source of manifest.sources) {
      const sourcePath = path.resolve(repoRoot, source.path);
      const expectedPrefix = path.join(repoRoot, 'shared', 'smartAssistant') + path.sep;
      if (!sourcePath.startsWith(expectedPrefix)) throw new Error('Invalid core source manifest path.');
      const digest = createHash('sha256').update(await readFile(sourcePath)).digest('hex');
      if (digest !== source.sha256) throw new Error('Core artifact is stale; run the core build again.');
    }
  }
  const artifactPackage = JSON.parse(await readFile(path.join(artifactRoot, 'package.json'), 'utf8'));
  if (artifactPackage.type !== 'commonjs') throw new Error('Artifact CommonJS boundary is missing.');
  const core = require(path.join(artifactRoot, 'index.js'));
  gates.push({ gate: 'nodeArtifactImport', status: 'PASS', ...assertPortableCore(core) });
  if (!options.has('--node-only')) {
    const temporaryDeno = path.join(repoRoot, '.tmp', 'smart-assistant-deno-runtime',
      'node_modules', 'deno', process.platform === 'win32' ? 'deno.exe' : 'deno');
    const denoCommand = process.env.SMART_ASSISTANT_DENO_BIN
      || (existsSync(temporaryDeno) ? temporaryDeno : 'deno');
    const denoProbe = run(denoCommand, ['--version']);
    if (!successful(denoProbe)) {
      gates.push({ gate: 'denoSourceImport', status: 'BLOCKED', reason: 'Deno runtime is unavailable.' });
    } else {
      const denoEnvironment = { ...process.env,
        DENO_DIR: path.join(repoRoot, '.tmp', 'smart-assistant-deno-cache') };
      const denoCheck = run(denoCommand, ['check', '--no-config', '--no-npm', '--no-remote',
        'scripts/smartAssistant/smokeCore.deno.ts'], 60_000, denoEnvironment);
      const denoImport = successful(denoCheck)
        ? run(denoCommand, ['run', '--no-config', '--no-npm', '--no-remote', '--deny-net',
          '--deny-env', '--deny-read', '--deny-write', '--deny-run', 'scripts/smartAssistant/smokeCore.deno.ts'],
        60_000, denoEnvironment)
        : denoCheck;
      gates.push({ gate: 'denoSourceImport', status: successful(denoImport) ? 'PASS' : 'FAIL' });
      if (!successful(denoImport)) reportFailure(denoImport);
    }
  }
  if (options.has('--container') || options.has('--require-container')) {
    const dockerProbe = run('docker', ['info', '--format', '{{.ServerVersion}}']);
    if (!successful(dockerProbe)) {
      gates.push({ gate: 'nodeContainerArtifact', status: 'BLOCKED', reason: 'Docker daemon is unavailable.' });
    } else {
      const dockerBuild = run('docker', ['build', '--file', 'server/Dockerfile.smart-assistant-dev',
        '--tag', 'cemlab-smart-assistant-core:sa101-dev', '.'], 300_000);
      const dockerRun = successful(dockerBuild)
        ? run('docker', ['run', '--rm', '--network', 'none', 'cemlab-smart-assistant-core:sa101-dev'])
        : dockerBuild;
      gates.push({ gate: 'nodeContainerArtifact', status: successful(dockerRun) ? 'PASS' : 'FAIL' });
      if (!successful(dockerRun)) reportFailure(dockerRun);
    }
  }
  for (const gate of gates) console.log(JSON.stringify(gate));
  const failed = gates.some((gate) => gate.status === 'FAIL');
  const denoRequired = options.has('--require-deno')
    && !gates.some((gate) => gate.gate === 'denoSourceImport' && gate.status === 'PASS');
  const containerRequired = options.has('--require-container')
    && !gates.some((gate) => gate.gate === 'nodeContainerArtifact' && gate.status === 'PASS');
  console.log(JSON.stringify({ status: failed ? 'FAIL'
    : gates.some((gate) => gate.status === 'BLOCKED') ? 'IMPLEMENTED_WITH_GAPS' : 'PASS' }));
  if (failed || denoRequired || containerRequired) process.exitCode = 1;
}

try {
  await smoke();
} catch (error) {
  console.error(`Smart Assistant core smoke: ${error.message}`);
  process.exitCode = 1;
}
