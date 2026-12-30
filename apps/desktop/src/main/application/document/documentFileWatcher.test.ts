import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { watchDocumentFile } from './documentFileWatcher';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'easyview-doc-watcher-'));
  tempDirs.push(dir);
  return dir;
}

async function atomicWrite(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  const tmp = path.join(dir, `.${path.basename(filePath)}.${Math.random().toString(36).slice(2)}.tmp`);
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, filePath);
}

async function waitForCount(read: () => number, expectedAtLeast: number, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (read() >= expectedAtLeast) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(read()).toBeGreaterThanOrEqual(expectedAtLeast);
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('watchDocumentFile', () => {
  it('continues firing across repeated atomic temp+rename writes (Claude Code edit pattern)', async () => {
    const dir = await makeTempDir();
    const target = path.join(dir, 'notes.md');
    await fs.writeFile(target, '# v0\n', 'utf8');

    let count = 0;
    const watcher = watchDocumentFile(target, () => { count += 1; });
    try {
      for (let i = 1; i <= 3; i++) {
        const before = count;
        await atomicWrite(target, `# v${i}\n`);
        await waitForCount(() => count, before + 1);
      }
    } finally {
      watcher.close();
    }
  });

  it('fires on in-place writes and unlink+recreate while ignoring sibling files', async () => {
    const dir = await makeTempDir();
    const target = path.join(dir, '设计文档.md');
    const sibling = path.join(dir, 'other.md');
    await fs.writeFile(target, 'v0\n', 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 100));

    let count = 0;
    const watcher = watchDocumentFile(target, () => { count += 1; });
    try {
      await fs.writeFile(sibling, 'ignored\n', 'utf8');
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(count).toBe(0);

      await fs.writeFile(target, 'v1\n', 'utf8');
      await waitForCount(() => count, 1);

      const beforeRecreate = count;
      await fs.unlink(target);
      await fs.writeFile(target, 'v2\n', 'utf8');
      await waitForCount(() => count, beforeRecreate + 1);
    } finally {
      watcher.close();
    }
  });

  it('stops firing after close()', async () => {
    const dir = await makeTempDir();
    const target = path.join(dir, 'closed.md');
    await fs.writeFile(target, 'v0\n', 'utf8');

    let count = 0;
    const watcher = watchDocumentFile(target, () => { count += 1; });
    watcher.close();

    await atomicWrite(target, 'v1\n');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(count).toBe(0);
  });
});
