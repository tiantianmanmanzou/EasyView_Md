/** @vitest-environment jsdom */
import { expect, it, vi } from 'vitest';
import { WorkspaceExplorerView } from './WorkspaceExplorerView';
import type { WorkspaceExplorerEntry } from './workspace-explorer-messages';

interface MenuItem { label: string; action: () => void }
const view = WorkspaceExplorerView.prototype as unknown as {
  buildContextMenuItems(entry: WorkspaceExplorerEntry): MenuItem[];
  createFolderZipAt(relativePath: string): Promise<void>;
  runArchiveOpAt(relativePath: string, type: 'extractArchive' | 'createFolderZip'): Promise<void>;
};
const folder = (relativePath: string, writable = true): WorkspaceExplorerEntry => ({
  id: relativePath || 'root',
  rootId: 'root',
  relativePath,
  name: relativePath.split('/').pop() || 'root',
  kind: 'directory',
  writable,
});

it('offers zip creation only for writable non-root folders', () => {
  const owner = {
    createFolderZipAt: vi.fn(async () => undefined),
    newFileTypeMenuItems: () => [],
    post: vi.fn(),
    selected: new Set<string>(),
    findEntry: () => undefined,
  };
  const item = view.buildContextMenuItems.call(owner as never, folder('设计稿合集')).find((candidate) => candidate.label === '创建同名zip压缩包');
  expect(item).toBeDefined();
  item!.action();
  expect(owner.createFolderZipAt).toHaveBeenLastCalledWith('设计稿合集');

  expect(view.buildContextMenuItems.call(owner as never, folder('')).some((candidate) => candidate.label === '创建同名zip压缩包')).toBe(false);
  expect(view.buildContextMenuItems.call(owner as never, folder('设计稿合集', false)).some((candidate) => candidate.label === '创建同名zip压缩包')).toBe(false);
  expect(view.buildContextMenuItems.call(owner as never, {
    id: 'f', rootId: 'root', relativePath: 'a.md', name: 'a.md', kind: 'file', writable: true,
  }).some((candidate) => candidate.label === '创建同名zip压缩包')).toBe(false);
});

it('selects the created zip and reloads the folder parent', async () => {
  const zip: WorkspaceExplorerEntry = {
    id: 'z', rootId: 'root', relativePath: 'downloads/设计稿合集.zip', name: '设计稿合集.zip', kind: 'file', writable: true,
  };
  const owner = {
    selected: new Set(['downloads/设计稿合集']),
    primarySelected: 'downloads/设计稿合集',
    anchor: 'downloads/设计稿合集',
    requestOp: vi.fn(async (build: (requestId: string) => unknown) => {
      expect(build('r1')).toEqual({ type: 'createFolderZip', requestId: 'r1', relativePath: 'downloads/设计稿合集' });
      return { type: 'opResult', requestId: 'r1', ok: true, entry: zip };
    }),
    loadDirectory: vi.fn(async (_relativePath: string) => undefined),
    showError: vi.fn(),
  };
  await view.createFolderZipAt.call(Object.assign(owner, { runArchiveOpAt: view.runArchiveOpAt }) as never, 'downloads/设计稿合集');
  expect([...owner.selected]).toEqual(['downloads/设计稿合集.zip']);
  expect(owner.primarySelected).toBe('downloads/设计稿合集.zip');
  expect(owner.loadDirectory).toHaveBeenCalledWith('downloads');
  expect(owner.showError).not.toHaveBeenCalled();
});
