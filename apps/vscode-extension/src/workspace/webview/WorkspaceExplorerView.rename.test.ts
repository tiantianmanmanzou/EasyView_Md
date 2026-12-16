/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from 'vitest';
import { IME_NAME_FIELD_SETTLE_MS } from '@easyview/contracts';
import { WorkspaceExplorerView } from './WorkspaceExplorerView';
import { WorkspaceExplorer } from '../../../../desktop/src/renderer/workspace/WorkspaceExplorer';
import type { WorkspaceExplorerEntry } from './workspace-explorer-messages';

const entry: WorkspaceExplorerEntry = {
  id: 'document', rootId: 'workspace', name: '数据安全能力功能设计.md',
  relativePath: '功能设计/数据安全能力运营/数据安全能力功能设计.md', kind: 'file', writable: true,
};

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function createRenameOwner(host: 'extension' | 'desktop', request: ReturnType<typeof vi.fn>) {
  const prototype = (host === 'extension' ? WorkspaceExplorerView.prototype : WorkspaceExplorer.prototype) as unknown as {
    renderRenameInput(entry: WorkspaceExplorerEntry): HTMLInputElement;
    renameEntry(relativePath: string, name: string): Promise<void>;
  };
  const onOpenFile = vi.fn(async () => true);
  const owner = {
    renameEntry: prototype.renameEntry,
    renamePath: entry.relativePath, renameRelativePath: entry.relativePath,
    setEditing: vi.fn(), findEntry: () => entry,
    requestOp: request, options: { api: { workspace: { rename: request } }, onOpenFile },
    selected: new Set([entry.relativePath]), selectedRelativePaths: new Set([entry.relativePath]),
    loadDirectory: vi.fn(async () => undefined), post: vi.fn(), render: vi.fn(), showError: vi.fn(),
    selectionFollowsActive: false, setActiveRelativePath: vi.fn(),
  };
  return { prototype, owner, onOpenFile };
}

it.each(['extension', 'desktop'] as const)('%s submits rename once when Enter is followed by blur', async (host) => {
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  let finish!: (result: unknown) => void;
  const request = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
  const renamed = { ...entry, name: '新名称.md', relativePath: '功能设计/数据安全能力运营/新名称.md' };
  const { prototype, owner, onOpenFile } = createRenameOwner(host, request);
  const input = prototype.renderRenameInput.call(owner as never, entry);
  document.body.append(input);
  input.value = renamed.name;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  input.dispatchEvent(new FocusEvent('blur'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(request).toHaveBeenCalledTimes(1);
  finish(host === 'extension' ? { ok: true, entry: renamed } : { ok: true, value: renamed });
  await vi.waitFor(() => expect(owner.loadDirectory).toHaveBeenCalledTimes(1));
  expect(owner.showError).not.toHaveBeenCalled();
  if (host === 'extension') {
    expect(owner.post).toHaveBeenCalledWith({ type: 'open', relativePath: renamed.relativePath });
  } else {
    await vi.waitFor(() => expect(onOpenFile).toHaveBeenCalledWith(renamed.relativePath));
  }
});

it.each(['extension', 'desktop'] as const)('%s does not commit rename while IME is confirming a candidate', async (host) => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  const request = vi.fn(async () => ({ ok: true, value: entry, entry }));
  const { prototype, owner } = createRenameOwner(host, request);
  const input = prototype.renderRenameInput.call(owner as never, entry);
  document.body.append(input);
  input.value = "API样例文件示例shi'zhi";
  input.dispatchEvent(new Event('compositionstart', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true, keyCode: 229 }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, isComposing: true, keyCode: 229 }));
  input.dispatchEvent(new Event('compositionend', { bubbles: true }));
  // Trailing Enter/blur after Space-confirm (including after a microtask) must not end rename.
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  input.dispatchEvent(new FocusEvent('blur'));
  expect(request).not.toHaveBeenCalled();
  expect(owner.renamePath ?? owner.renameRelativePath).toBe(entry.relativePath);
  await Promise.resolve();
  expect(request).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(IME_NAME_FIELD_SETTLE_MS - 1);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  input.dispatchEvent(new FocusEvent('blur'));
  await Promise.resolve();
  expect(request).not.toHaveBeenCalled();
});

it.each(['extension', 'desktop'] as const)('%s commits rename with Enter after IME settle window', async (host) => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  const renamed = { ...entry, name: 'API 样例文件示例.md', relativePath: '功能设计/数据安全能力运营/API 样例文件示例.md' };
  const request = vi.fn(async () => (host === 'extension' ? { ok: true, entry: renamed } : { ok: true, value: renamed }));
  const { prototype, owner } = createRenameOwner(host, request);
  const input = prototype.renderRenameInput.call(owner as never, entry);
  document.body.append(input);
  input.value = renamed.name;
  input.dispatchEvent(new Event('compositionstart', { bubbles: true }));
  input.dispatchEvent(new Event('compositionend', { bubbles: true }));
  await vi.advanceTimersByTimeAsync(IME_NAME_FIELD_SETTLE_MS);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(request).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(owner.loadDirectory).toHaveBeenCalledTimes(1));
});
