import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(appDir, '../..');
const rootModules = path.join(repositoryRoot, 'node_modules');
const appModules = path.join(appDir, 'node_modules');

async function stagePackage(name, { filter } = {}) {
  const source = path.join(rootModules, name);
  const target = path.join(appModules, name);
  await rm(target, { recursive: true, force: true });
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target, {
    recursive: true,
    filter: filter
      ? (entry) => filter(entry)
      : (entry) => !entry.endsWith('.map') && !entry.includes(`${path.sep}test${path.sep}`),
  });
}

await stagePackage('node-pty', {
  filter(entry) {
    return !entry.endsWith('.map')
      && !entry.endsWith('.test.js')
      && !entry.endsWith('.pdb');
  },
});

// Required at runtime for chrome.tabs / action / popup (must not be esbuild-bundled).
await stagePackage('electron-chrome-extensions');
await stagePackage('debug');
await stagePackage('ms');
