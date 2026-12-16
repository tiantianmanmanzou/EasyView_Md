import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { createFolderZip } from './create-folder-zip';

const temps: string[] = [];
afterEach(async () => { await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });
async function folder(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'create-folder-zip-test-')));
  temps.push(dir);
  return dir;
}

it('zips a folder into a sibling archive named after it, keeping Chinese names and empty dirs', async () => {
  const dir = await folder();
  const source = path.join(dir, '设计稿合集');
  await mkdir(path.join(source, '报告'), { recursive: true });
  await mkdir(path.join(source, '空目录'), { recursive: true });
  await writeFile(path.join(source, '报告', '摘要.md'), '# 摘要');
  await writeFile(path.join(source, 'run.sh'), '#!/bin/sh', { mode: 0o755 });

  const target = await createFolderZip(source);
  expect(target).toBe(path.join(dir, '设计稿合集.zip'));

  const zip = await JSZip.loadAsync(await readFile(target));
  expect(Object.keys(zip.files).sort()).toEqual([
    '设计稿合集/',
    '设计稿合集/run.sh',
    '设计稿合集/报告/',
    '设计稿合集/报告/摘要.md',
    '设计稿合集/空目录/',
  ].sort());
  expect(await zip.file('设计稿合集/报告/摘要.md')!.async('string')).toBe('# 摘要');
  if (process.platform !== 'win32') {
    const mode = Number(zip.file('设计稿合集/run.sh')!.unixPermissions ?? 0);
    expect(mode & 0o111).not.toBe(0);
  }

  expect(await createFolderZip(source)).toBe(path.join(dir, '设计稿合集 2.zip'));
  expect((await readdir(dir)).sort()).toEqual(['设计稿合集', '设计稿合集 2.zip', '设计稿合集.zip']);
});

it('refuses files and skips symlinks inside the folder', async () => {
  const dir = await folder();
  await writeFile(path.join(dir, 'notes.md'), 'x');
  await expect(createFolderZip(path.join(dir, 'notes.md'))).rejects.toThrow('notes.md');

  const source = path.join(dir, 'bundle');
  await mkdir(source);
  await writeFile(path.join(source, 'keep.txt'), 'keep');
  await symlink(path.join(source, 'keep.txt'), path.join(source, 'link.txt'));
  const zip = await JSZip.loadAsync(await readFile(await createFolderZip(source)));
  expect(Object.keys(zip.files).sort()).toEqual(['bundle/', 'bundle/keep.txt'].sort());
});
