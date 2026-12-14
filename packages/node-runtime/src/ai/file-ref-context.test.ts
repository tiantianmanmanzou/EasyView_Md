import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatAiChatFileRefsForUserMessage, loadAiChatFileRefContents } from './file-ref-context';

describe('ai chat file ref context', () => {
  let tempDir = '';

  afterEach(async () => {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
    tempDir = '';
  });

  it('loads text files and rejects traversal / binary / oversized', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'easyview-file-refs-'));
    await mkdir(path.join(tempDir, 'docs'), { recursive: true });
    await writeFile(path.join(tempDir, 'docs', 'a.md'), '# Hello\n');
    await writeFile(path.join(tempDir, 'bin.dat'), Buffer.from([0, 1, 2, 3, 0, 9]));

    const loaded = await loadAiChatFileRefContents(tempDir, [
      { relativePath: 'docs/a.md', name: 'a.md' },
      { relativePath: '../outside.md', name: 'outside.md' },
      { relativePath: 'bin.dat', name: 'bin.dat' },
      { relativePath: 'missing.md', name: 'missing.md' },
    ]);

    expect(loaded[0]).toMatchObject({ relativePath: 'docs/a.md', content: '# Hello\n' });
    expect(loaded[1]?.skipReason).toBe('outside-workspace');
    expect(loaded[2]?.skipReason).toBe('binary');
    expect(loaded[3]?.skipReason).toBe('missing');

    const formatted = formatAiChatFileRefsForUserMessage(loaded);
    expect(formatted).toContain('docs/a.md');
    expect(formatted).toContain('# Hello');
    expect(formatted).toContain('skipped (binary)');
  });
});
