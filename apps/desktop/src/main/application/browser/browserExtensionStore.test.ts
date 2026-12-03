import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BrowserExtensionStore } from './browserExtensionStore';

async function writeUnpackedExtension(root: string, name: string): Promise<string> {
  const extensionRoot = path.join(root, name);
  await mkdir(extensionRoot, { recursive: true });
  await writeFile(
    path.join(extensionRoot, 'manifest.json'),
    JSON.stringify({ name, version: '1.0.0', manifest_version: 3 }),
  );
  return extensionRoot;
}

describe('BrowserExtensionStore legacy paths migration', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('migrates { paths } without deadlocking on load()', async () => {
    const userData = await mkdtemp(path.join(tmpdir(), 'easyview-ext-store-'));
    dirs.push(userData);
    const source = await writeUnpackedExtension(userData, 'source-ext');
    await writeFile(
      path.join(userData, 'browser-extensions.json'),
      `${JSON.stringify({ paths: [source] }, null, 2)}\n`,
    );

    const store = new BrowserExtensionStore(userData);
    // The previous materialize→load re-entry hung forever; fail fast if it regresses.
    await expect(
      Promise.race([
        store.load().then(async () => store.list()),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('legacy paths migration timed out (likely load deadlock)')), 3000);
        }),
      ]),
    ).resolves.toEqual([
      expect.stringMatching(/browser-extensions[/\\][a-f0-9]+$/),
    ]);
  });
});
