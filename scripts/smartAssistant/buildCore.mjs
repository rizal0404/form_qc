import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sourceRoot = path.join(repoRoot, 'shared', 'smartAssistant');
const tempRoot = path.join(repoRoot, '.tmp');
const artifactRoot = path.join(tempRoot, 'smart-assistant-core');

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Core source cannot contain symbolic links.');
    if (entry.isDirectory()) files.push(...await sourceFiles(entryPath));
    else if (entry.isFile() && entry.name.endsWith('.ts')) files.push(entryPath);
  }
  return files;
}

async function resetArtifactDirectory() {
  await mkdir(tempRoot, { recursive: true });
  const resolvedRepo = await realpath(repoRoot);
  const resolvedTemp = await realpath(tempRoot);
  if (path.relative(resolvedRepo, resolvedTemp) !== '.tmp') {
    throw new Error('Temporary build directory resolves outside the repository.');
  }
  try {
    const resolvedArtifact = await realpath(artifactRoot);
    if (path.relative(resolvedTemp, resolvedArtifact) !== 'smart-assistant-core') {
      throw new Error('Artifact target resolves outside the intended temporary directory.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // The absolute recursive-delete target is checked above, before removing stale emits.
  await rm(artifactRoot, { recursive: true, force: true });
  await mkdir(artifactRoot, { recursive: true });
}

async function sourceManifest() {
  const files = await sourceFiles(sourceRoot);
  return Promise.all(files.map(async (file) => ({
    path: path.relative(repoRoot, file).split(path.sep).join('/'),
    sha256: createHash('sha256').update(await readFile(file)).digest('hex'),
  })));
}

async function build() {
  await readFile(path.join(sourceRoot, 'index.ts'), 'utf8');
  const compilerPath = process.env.SMART_ASSISTANT_TYPESCRIPT_BIN
    || require.resolve('typescript/bin/tsc');
  const versionResult = spawnSync(process.execPath, [compilerPath, '--version'], {
    cwd: repoRoot, encoding: 'utf8',
  });
  if (versionResult.error || versionResult.status !== 0) {
    throw new Error('The installed TypeScript compiler could not run.');
  }
  const sources = await sourceManifest();
  await resetArtifactDirectory();
  const buildResult = spawnSync(process.execPath, [
    compilerPath, '--project', path.join(repoRoot, 'tsconfig.smart-assistant.json'),
    '--noEmit', 'false', '--outDir', artifactRoot,
  ], { cwd: repoRoot, encoding: 'utf8' });
  if (buildResult.stdout) process.stdout.write(buildResult.stdout);
  if (buildResult.stderr) process.stderr.write(buildResult.stderr);
  if (buildResult.error || buildResult.status !== 0) {
    throw new Error('Smart Assistant core compilation failed.');
  }
  if (JSON.stringify(sources) !== JSON.stringify(await sourceManifest())) {
    throw new Error('Core sources changed during compilation; rebuild before smoke testing.');
  }
  await writeFile(path.join(artifactRoot, 'package.json'), JSON.stringify({
    name: '@cemlab/smart-assistant-core', version: '0.1.0-sa101', private: true,
    type: 'commonjs', main: './index.js', types: './index.d.ts',
  }, null, 2) + '\n');
  await writeFile(path.join(artifactRoot, 'artifact-manifest.json'), JSON.stringify({
    compiler: versionResult.stdout.trim(), sourceRoot: 'shared/smartAssistant',
    moduleFormat: 'commonjs', sources,
  }, null, 2) + '\n');
  console.log(JSON.stringify({ gate: 'coreBuild', status: 'PASS',
    artifact: '.tmp/smart-assistant-core/index.js', sourceFiles: sources.length }));
}

try {
  await build();
} catch (error) {
  console.error(`Smart Assistant core build: ${error.message}`);
  process.exitCode = 1;
}
