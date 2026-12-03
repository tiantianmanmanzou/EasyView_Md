import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BrowserExtensionActiveStore,
  installIdFromExtensionPath,
} from './browserExtensionActiveStore';

describe('BrowserExtensionActiveStore', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('persists on/off per install id across reload', async () => {
    const userData = await mkdtemp(path.join(tmpdir(), 'easyview-ext-active-'));
    dirs.push(userData);
    const store = new BrowserExtensionActiveStore(userData);
    await store.set('b129fc0e35ec4df7', true);
    await store.set('06be566aa6488d8d', false);

    const reloaded = new BrowserExtensionActiveStore(userData);
    await expect(reloaded.get('b129fc0e35ec4df7')).resolves.toBe(true);
    await expect(reloaded.get('06be566aa6488d8d')).resolves.toBe(false);
    const raw = JSON.parse(await readFile(path.join(userData, 'browser-extension-active.json'), 'utf8'));
    expect(raw.active.b129fc0e35ec4df7).toBe(true);
  });

  it('derives install id from the stable browser-extensions folder name', () => {
    expect(
      installIdFromExtensionPath('/tmp/userData/browser-extensions/b129fc0e35ec4df7'),
    ).toBe('b129fc0e35ec4df7');
    expect(installIdFromExtensionPath('/tmp/Downloads/darkreader-chrome-mv3')).toBeUndefined();
  });
});
