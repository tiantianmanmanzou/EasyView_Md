import { expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalWorkspaceGateway } from './local-workspace-gateway';
import { workspaceEntryChildCount } from './workspace-entry-count';

it('counts immediate children and recursive descendants, and can hide dot entries', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'easyview-count-'));
  try {
    await mkdir(path.join(root, 'folder', 'nested'), { recursive: true });
    await writeFile(path.join(root, 'folder', 'a.md'), 'a');
    await writeFile(path.join(root, 'folder', '.hidden'), 'h');
    await writeFile(path.join(root, 'folder', 'nested', 'deep.md'), 'd');
    await symlink(root, path.join(root, 'folder', 'loop'));
    const gateway = new LocalWorkspaceGateway([{ id: 'root', rootPath: root }]);
    await expect(workspaceEntryChildCount(gateway, 'root', 'folder')).resolves.toEqual({ immediate: 4, total: 5 });
    await expect(workspaceEntryChildCount(gateway, 'root', 'folder', { showDotEntries: false })).resolves.toEqual({
      immediate: 3,
      total: 4,
    });
    await expect(workspaceEntryChildCount(gateway, 'root', 'folder/nested')).resolves.toEqual({ immediate: 1, total: 1 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
