import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { adoptLocalExtensionSettings } from './adoptLocalExtensionSettings';
import { chromiumUnpackedExtensionId } from './chromiumUnpackedExtensionId';

describe('adoptLocalExtensionSettings', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('copies chrome.storage from the source-path id to the install-path id when target is empty', async () => {
    const userData = await mkdtemp(path.join(tmpdir(), 'easyview-adopt-ext-'));
    dirs.push(userData);
    const fromPath = path.join(userData, 'source-ext');
    const toPath = path.join(userData, 'install-ext');
    const fromId = chromiumUnpackedExtensionId(fromPath);
    const toId = chromiumUnpackedExtensionId(toPath);
    const fromDir = path.join(
      userData,
      'Partitions',
      'easyview-browser',
      'Local Extension Settings',
      fromId,
    );
    await mkdir(fromDir, { recursive: true });
    // Larger than the empty-store threshold so adoption runs.
    await writeFile(path.join(fromDir, 'LOG'), 'x'.repeat(2000));
    await writeFile(path.join(fromDir, 'CURRENT'), 'marker');

    await expect(
      adoptLocalExtensionSettings({
        userDataPath: userData,
        fromExtensionPath: fromPath,
        toExtensionPath: toPath,
      }),
    ).resolves.toBe(true);

    const toDir = path.join(
      userData,
      'Partitions',
      'easyview-browser',
      'Local Extension Settings',
      toId,
    );
    await expect(readFile(path.join(toDir, 'CURRENT'), 'utf8')).resolves.toBe('marker');
  });

  it('does not overwrite a destination that already has meaningful settings', async () => {
    const userData = await mkdtemp(path.join(tmpdir(), 'easyview-adopt-ext-'));
    dirs.push(userData);
    const fromPath = path.join(userData, 'source-ext');
    const toPath = path.join(userData, 'install-ext');
    const root = path.join(userData, 'Partitions', 'easyview-browser', 'Local Extension Settings');
    const fromDir = path.join(root, chromiumUnpackedExtensionId(fromPath));
    const toDir = path.join(root, chromiumUnpackedExtensionId(toPath));
    await mkdir(fromDir, { recursive: true });
    await mkdir(toDir, { recursive: true });
    await writeFile(path.join(fromDir, 'LOG'), 'from'.repeat(500));
    await writeFile(path.join(toDir, 'LOG'), 'kept'.repeat(500));
    await writeFile(path.join(toDir, 'CURRENT'), 'keep-me');

    await expect(
      adoptLocalExtensionSettings({
        userDataPath: userData,
        fromExtensionPath: fromPath,
        toExtensionPath: toPath,
      }),
    ).resolves.toBe(false);

    await expect(readFile(path.join(toDir, 'CURRENT'), 'utf8')).resolves.toBe('keep-me');
  });
});
